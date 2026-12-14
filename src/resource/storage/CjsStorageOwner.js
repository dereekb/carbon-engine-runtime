import { CjsMemoryStorage } from "./CjsMemoryStorage.js";
import { storageAddress, storageError, storageKey, storageLimit, estimateStorageSize } from "./storageRecord.js";

/**
 * @typedef {object} CjsStorageOwnerBudget
 * @property {number} [maxMemoryBytes] This owner's memory layer byte budget; `Infinity` is unbounded.
 * @property {number} [maxMemoryEntries] This owner's memory layer entry budget; `Infinity` is unbounded.
 * @property {number} [maxPersistentBytes] Budget for this owner's persistent cache records; `Infinity` is unbounded.
 */

/**
 * @typedef {object} CjsStorageUsage
 * @property {number} memoryBytes Data-only estimate of the memory layer.
 * @property {number} memoryEntries Records in the memory layer.
 * @property {number} persistentBytes Persistent saved and cache records together.
 * @property {number} persistentCacheBytes Persistent cache records, which the budget limits.
 * @property {number} persistentEntries Persistent records.
 * @property {number} pinned Pinned identities.
 * @property {number} maxMemoryBytes The memory budget.
 * @property {number} maxPersistentBytes The persistent cache budget.
 */

/**
 * One owner's storage: a namespace with its own budgets, memory layer, queue, pins and eviction, over the backend its
 * `CjsStorage` shares. Owners never see, evict or wait on each other: one owner's write cannot push out another's
 * records, and its queue does not hold up another's reads.
 *
 * Cache records are evicted least recently read first. A read records its time in the owner's index at once; the times
 * reach the backend lazily (`Flush`, before an eviction, and on `Close`). An owner pins the records its live resources
 * use; pinned and saved records are never evicted, and a batch that cannot fit without evicting them is refused.
 *
 * Keys are the owner's own: a content hash (`CjsStorage.contentKey`) where the same bytes must share one record.
 * Bytes (ArrayBuffer, typed arrays, Blob) are stored by structured clone, never encoded.
 */
export class CjsStorageOwner
{
    static className = "CjsStorageOwner";

    /** @type {import("./CjsStorage.js").CjsStorage|null} The service this owner registered on; borrowed. */
    storage = null;

    /** @type {string} This owner's namespace. */
    namespace = "";

    /** @type {CjsMemoryStorage|null} This owner's memory layer. */
    memory = null;

    /** @type {number} Budget for this owner's persistent cache `estimatedSize` totals. */
    maxPersistentBytes = 0;

    /** @type {Promise<void>} The tail of this owner's operation queue. */
    pending = Promise.resolve();

    /** @type {Map<string, number>} Pin counts by `storageKey`. */
    _pins = new Map();

    /** @type {Map<string, import("./CjsStorageBackend.js").CjsStorageEntry>|null} Persistent entries, loaded on first need. */
    _index = null;

    /** @type {Map<string, {address: import("./CjsStorageBackend.js").CjsStorageAddress, accessedAt: number}>} Read times the backend has not stored. */
    _touched = new Map();

    /** @type {boolean} */
    _closed = false;

    /** @type {Promise<void>|null} */
    _closing = null;

    /**
     * Made by `CjsStorage.RegisterOwner`. Nothing is read until the first operation.
     *
     * @param {import("./CjsStorage.js").CjsStorage} storage The service.
     * @param {string} namespace The owner's namespace.
     * @param {CjsStorageOwnerBudget} [budget] The owner's budgets.
     */
    constructor(storage, namespace, { maxMemoryBytes = 64 * 1024 * 1024, maxMemoryEntries = 2048,
        maxPersistentBytes = 256 * 1024 * 1024 } = {})
    {
        this.storage = storage;
        this.namespace = namespace;
        this.memory = new CjsMemoryStorage({ maxBytes: maxMemoryBytes, maxEntries: maxMemoryEntries, isPinned: key => this._pins.has(key) });
        this.maxPersistentBytes = storageLimit(maxPersistentBytes, "persistent cache budget");
    }

    /**
     * Read a versioned record. An unavailable backend is reported apart from an ordinary miss.
     *
     * @param {string} collection Collection name.
     * @param {string|number} key Record key.
     * @param {object} [options] Read options.
     * @param {string|number} [options.version] The version the caller understands; defaults to 1.
     * @returns {Promise<import("./CjsStorage.js").CjsStorageReadResult>} The value, or why there is none.
     */
    async Read(collection, key, { version = 1 } = {})
    {
        return this._Enqueue(() => this._Read(collection, key, version));
    }

    /**
     * Resolve a versioned record from memory or the backend, refresh the memory layer and record the read time.
     *
     * @param {string} collection Collection name.
     * @param {string|number} key Record key.
     * @param {string|number} version Required version.
     * @returns {Promise<import("./CjsStorage.js").CjsStorageReadResult>} The value, or why there is none.
     */
    async _Read(collection, key, version)
    {
        const address = storageAddress(this.namespace, collection, key);
        const backend = this.storage.backend;

        // Memory first, then the backend.
        let entry = await this.memory.Read(address);
        let persisted = entry?.persisted === true;
        if (!entry && backend)
        {
            try
            {
                entry = await backend.Read(address);
                persisted = backend.persistent;
            }
            catch (error)
            {
                return { found: false, reason: "unavailable", error: storageError(error) };
            }
        }
        if (!entry) return { found: false, reason: "missing", error: null };

        // A wrong version or an expired record is a miss, and leaves memory.
        const expired = entry.expiresAt !== null && entry.expiresAt <= this.storage.now();
        if (entry.version !== version || expired)
        {
            await this.memory.Delete(address);
            return { found: false, reason: entry.version !== version ? "version" : "expired", error: null };
        }

        const value = entry.codec === "native"
            ? entry.value
            : await this.storage._Codec(entry.codec, entry.codecVersion).Decode(entry.value);

        this._Touch(address);

        // A memory copy of a durable record is evictable cache.
        try
        {
            await this.memory.WriteBatch([{ ...entry, kind: persisted ? "cache" : entry.kind, persisted }]);
        }
        catch
        {
            // A read larger than the memory budget can still succeed.
        }

        return { found: true, value, version: entry.version, persisted, updatedAt: entry.updatedAt };
    }

    /**
     * Write one entry.
     *
     * @param {string} collection Collection name.
     * @param {string|number} key Record key.
     * @param {*} value Structured-cloneable data, or bytes.
     * @param {Omit<import("./CjsStorage.js").CjsStorageWriteEntry, "key"|"value">} [options] Version, kind, codec and TTL.
     * @returns {Promise<import("./CjsStorage.js").CjsStorageWriteResult>} Where the value now lives.
     */
    async Write(collection, key, value, options = {})
    {
        return this.WriteBatch(collection, [{ ...options, key, value }]);
    }

    /**
     * Write several entries in one backend batch. Inputs are cloned at the call, so later caller mutation cannot
     * change what is written.
     *
     * @param {string} collection Collection name.
     * @param {import("./CjsStorage.js").CjsStorageWriteEntry[]} entries The entries.
     * @returns {Promise<import("./CjsStorage.js").CjsStorageWriteResult>} Where the values now live.
     */
    async WriteBatch(collection, entries)
    {
        const owned = [];
        for (const entry of entries)
        {
            estimateStorageSize(entry.value);
            owned.push(structuredClone(entry));
        }

        return this._Enqueue(() => this._WriteBatch(collection, owned));
    }

    /**
     * Encode every record before touching the backend, make room in the budget, write the backend, then memory. A
     * memory-only copy is never reported as persisted.
     *
     * @param {string} collection Collection name.
     * @param {import("./CjsStorage.js").CjsStorageWriteEntry[]} entries Owned entries.
     * @returns {Promise<import("./CjsStorage.js").CjsStorageWriteResult>} Where the values now live.
     */
    async _WriteBatch(collection, entries)
    {
        const backend = this.storage.backend;

        // Validate and encode the whole batch first. The entries are already owned, so a native value is not cloned again.
        const records = [];
        for (const { key, value, version = 1, kind = "saved", codec = "native", codecVersion = 1, ttlMs = null } of entries)
        {
            if (kind !== "saved" && kind !== "cache") throw new TypeError("Storage kind must be saved or cache");

            const validVersion = (Number.isSafeInteger(version) && version >= 0) || (typeof version === "string" && version.length);
            if (!validVersion) throw new TypeError("Storage version requires a nonempty string or nonnegative integer");

            if (ttlMs !== null && (kind !== "cache" || !Number.isFinite(ttlMs) || ttlMs < 0))
                throw new TypeError("Only cache records may expire, with a nonnegative TTL");

            const encoded = codec === "native" ? value : await this.storage._Codec(codec, codecVersion).Encode(value);
            const updatedAt = this.storage.now();

            records.push({
                address: storageAddress(this.namespace, collection, key),
                version,
                kind,
                codec,
                codecVersion,
                value: encoded,
                estimatedSize: estimateStorageSize(encoded),
                updatedAt,
                accessedAt: updatedAt,
                expiresAt: ttlMs === null ? null : updatedAt + ttlMs
            });
        }

        // Backend: make room in this owner's budget, then commit the batch.
        let error = null;
        let persisted = false;
        let backendStored = false;
        if (backend)
        {
            try
            {
                await this._MakeRoom(records);
                await backend.WriteBatch(records);
                backendStored = true;
                persisted = backend.persistent;
                for (const record of records)
                {
                    const id = storageKey(record.address);
                    const { value, ...entry } = record;
                    this._index.set(id, entry);
                    this._touched.delete(id);
                }
            }
            catch (cause)
            {
                error = storageError(cause);
            }
        }

        // Memory: a copy of a durable record is evictable cache.
        let cached = false;
        try
        {
            await this.memory.WriteBatch(records.map(record => ({ ...record, kind: persisted ? "cache" : record.kind, persisted })));
            cached = true;
        }
        catch (cause)
        {
            if (!backendStored && !error) error = storageError(cause);

            // A committed replacement must not leave the old memory copy visible.
            // If neither layer accepted the batch, the previous saved values remain.
            if (backendStored) for (const record of records) await this.memory.Delete(record.address);
        }

        return { stored: backendStored || cached, persisted, cached, error };
    }

    /**
     * Keep this owner's persistent cache records within budget before a write: expired records go first, then the
     * least recently read. Saved records, pinned records, the batch's own identities and other owners are never
     * touched. The whole plan is made before anything is deleted, so a refused batch evicts nothing.
     *
     * @param {import("./CjsStorageBackend.js").CjsStorageRecord[]} records The batch about to be written.
     * @returns {Promise<number>} How many records were evicted.
     * @throws {Error} `QuotaExceededError` when the batch cannot fit without evicting a pinned or saved record.
     */
    async _MakeRoom(records)
    {
        await this._LoadIndex();

        const replacements = new Set(records.map(record => storageKey(record.address)));
        let estimatedSize = 0;
        for (const record of records) if (record.kind === "cache") estimatedSize += record.estimatedSize;
        if (estimatedSize === 0 && records.length) return 0;

        const now = this.storage.now();
        const expired = [];
        const candidates = [];
        for (const [id, entry] of this._index)
        {
            if (entry.kind !== "cache" || replacements.has(id)) continue;
            if (entry.expiresAt !== null && entry.expiresAt <= now)
            {
                expired.push(id);
                continue;
            }
            estimatedSize += entry.estimatedSize;
            if (!this._pins.has(id)) candidates.push(id);
        }

        // Plan: drop the least recently read until the batch fits.
        const used = id => this._index.get(id).accessedAt ?? this._index.get(id).updatedAt;
        candidates.sort((a, b) => used(a) - used(b));
        const evict = [...expired];
        for (const id of candidates)
        {
            if (estimatedSize <= this.maxPersistentBytes) break;
            evict.push(id);
            estimatedSize -= this._index.get(id).estimatedSize;
        }
        if (estimatedSize > this.maxPersistentBytes)
        {
            const error = new Error("Batch exceeds the owner's persistent cache budget");
            error.name = "QuotaExceededError";
            throw error;
        }

        await this._FlushTouched();
        for (const id of evict)
        {
            const { address } = this._index.get(id);
            await this.storage.backend.Delete(address);
            await this.memory.Delete(address);
            this._index.delete(id);
        }
        return evict.length;
    }

    /**
     * Delete one record from the backend, then from memory. A pin is the owner's statement and survives. A failed
     * delete is reported, never disguised.
     *
     * @param {string} collection Collection name.
     * @param {string|number} key Record key.
     * @returns {Promise<{deleted: boolean, error: {name: string, message: string}|null}>} The outcome.
     */
    async Delete(collection, key)
    {
        return this._Enqueue(async () =>
        {
            const address = storageAddress(this.namespace, collection, key);
            const id = storageKey(address);
            try
            {
                if (this.storage.backend) await this.storage.backend.Delete(address);
                await this.memory.Delete(address);
                this._index?.delete(id);
                this._touched.delete(id);
                return { deleted: true, error: null };
            }
            catch (error)
            {
                return { deleted: false, error: storageError(error) };
            }
        });
    }

    /**
     * List the live identities in one collection, or in the whole namespace, without reading a value. The array is
     * captured before later queued operations run.
     *
     * @param {string} [collection] Collection name; omitted lists the namespace.
     * @returns {Promise<Array<{namespace: string, collection: string, key: string|number, version: string|number, updatedAt: number}>>} Identities.
     */
    async List(collection)
    {
        return this._Enqueue(async () =>
        {
            const result = [];
            const now = this.storage.now();
            const seen = new Set();
            const query = { namespace: this.namespace, collection };

            for (const source of [this.memory, this.storage.backend])
            {
                if (!source) continue;

                for await (const entry of source.ListEntries(query))
                {
                    const id = storageKey(entry.address);
                    if (seen.has(id)) continue;
                    seen.add(id);

                    if (entry.expiresAt !== null && entry.expiresAt <= now) continue;
                    result.push({ ...entry.address, version: entry.version, updatedAt: entry.updatedAt });
                }
            }
            return result;
        });
    }

    /**
     * Purge this namespace. Saved records are protected unless included; pinned records are always kept, since a live
     * resource uses them. Deletions are not a transaction: a failure can leave a partial purge.
     *
     * @param {object} [options] Purge options.
     * @param {boolean} [options.includeSaved] Also delete saved records.
     * @returns {Promise<{deleted: number}>} How many identities were deleted.
     */
    async Purge({ includeSaved = false } = {})
    {
        if (typeof includeSaved !== "boolean") throw new TypeError("includeSaved must be boolean");

        return this._Enqueue(async () =>
        {
            // Either copy of an identity may mark it saved.
            const records = new Map();
            for (const source of [this.storage.backend, this.memory])
            {
                if (!source) continue;

                for await (const entry of source.ListEntries({ namespace: this.namespace }))
                {
                    const id = storageKey(entry.address);
                    const previous = records.get(id);
                    records.set(id, { address: entry.address, saved: entry.kind === "saved" || previous?.saved === true });
                }
            }

            let deleted = 0;
            for (const [id, { address, saved }] of records)
            {
                if ((saved && !includeSaved) || this._pins.has(id)) continue;

                if (this.storage.backend) await this.storage.backend.Delete(address);
                await this.memory.Delete(address);
                this._index?.delete(id);
                this._touched.delete(id);
                deleted++;
            }
            return { deleted };
        });
    }

    /**
     * Mark a record as used by a live resource, so neither layer evicts it. Pins count: each `Pin` needs its `Unpin`.
     * The record need not exist yet. Pins are session state and are not stored.
     *
     * @param {string} collection Collection name.
     * @param {string|number} key Record key.
     */
    Pin(collection, key)
    {
        const id = storageKey(storageAddress(this.namespace, collection, key));
        this._pins.set(id, (this._pins.get(id) ?? 0) + 1);
    }

    /**
     * Release one pin. The last release makes the record evictable again; nothing is evicted until the next write or
     * `Trim`.
     *
     * @param {string} collection Collection name.
     * @param {string|number} key Record key.
     */
    Unpin(collection, key)
    {
        const id = storageKey(storageAddress(this.namespace, collection, key));
        const count = this._pins.get(id) ?? 0;
        if (count <= 1) this._pins.delete(id);
        else this._pins.set(id, count - 1);
    }

    /**
     * Whether a record is pinned.
     *
     * @param {string} collection Collection name.
     * @param {string|number} key Record key.
     * @returns {boolean} True while any pin holds.
     */
    IsPinned(collection, key)
    {
        return this._pins.has(storageKey(storageAddress(this.namespace, collection, key)));
    }

    /**
     * Reload this owner's entries from the backend, so writes from another tab count, and evict down to the budget.
     *
     * @returns {Promise<{evicted: number}>} How many records were evicted.
     * @throws {Error} `QuotaExceededError` when pinned and saved records alone exceed the budget.
     */
    async Trim()
    {
        return this._Enqueue(async () =>
        {
            if (!this.storage.backend) return { evicted: 0 };
            await this._FlushTouched();
            this._index = null;
            return { evicted: await this._MakeRoom([]) };
        });
    }

    /**
     * Store the read times not yet in the backend.
     *
     * @returns {Promise<void>} Resolves once they are stored.
     */
    async Flush()
    {
        return this._Enqueue(() => this._FlushTouched());
    }

    /**
     * Report this owner's usage against its budgets. Loads the persistent index on first use.
     *
     * @returns {Promise<CjsStorageUsage>} The usage.
     */
    async GetUsage()
    {
        return this._Enqueue(async () =>
        {
            await this._LoadIndex();
            let persistentBytes = 0;
            let persistentCacheBytes = 0;
            for (const entry of this._index.values())
            {
                persistentBytes += entry.estimatedSize;
                if (entry.kind === "cache") persistentCacheBytes += entry.estimatedSize;
            }
            return {
                memoryBytes: this.memory.estimatedSize,
                memoryEntries: this.memory.records.size,
                persistentBytes,
                persistentCacheBytes,
                persistentEntries: this._index.size,
                pinned: this._pins.size,
                maxMemoryBytes: this.memory.maxBytes,
                maxPersistentBytes: this.maxPersistentBytes
            };
        });
    }

    /**
     * Record a read time in the index and queue it for the backend.
     *
     * @param {import("./CjsStorageBackend.js").CjsStorageAddress} address The record read.
     */
    _Touch(address)
    {
        if (!this.storage.backend) return;
        const id = storageKey(address);
        const accessedAt = this.storage.now();
        const entry = this._index?.get(id);
        if (entry) entry.accessedAt = accessedAt;
        this._touched.set(id, { address, accessedAt });
    }

    /**
     * Send the queued read times to the backend.
     *
     * @returns {Promise<void>} Resolves once they are stored.
     */
    async _FlushTouched()
    {
        if (!this._touched.size || !this.storage.backend) return;
        const entries = [...this._touched.values()];
        await this.storage.backend.Touch(entries);
        this._touched.clear();
    }

    /**
     * Load this owner's persistent entries once, without reading any value.
     *
     * @returns {Promise<void>} Resolves once the index is loaded.
     */
    async _LoadIndex()
    {
        if (this._index) return;

        const index = new Map();
        if (this.storage.backend)
        {
            for await (const entry of this.storage.backend.ListEntries({ namespace: this.namespace }))
            {
                const id = storageKey(entry.address);
                const touched = this._touched.get(id);
                if (touched) entry.accessedAt = touched.accessedAt;
                index.set(id, entry);
            }
        }
        this._index = index;
    }

    /**
     * Queue a whole operation, including reads and cache fills. A rejection never poisons the tail.
     *
     * @template T
     * @param {() => Promise<T>} run The operation.
     * @returns {Promise<T>} Its result.
     */
    _Enqueue(run)
    {
        if (this._closed) return Promise.reject(new Error("Storage is closed"));

        const operation = this.pending.then(run);
        this.pending = operation.catch(() => {});
        return operation;
    }

    /**
     * Stop accepting work, drain accepted operations, store pending read times and release the memory layer. The
     * service closes the shared backend. Repeated calls return the same promise.
     *
     * @returns {Promise<void>} Resolves once the owner is closed.
     */
    Close()
    {
        if (!this._closing)
        {
            this._closed = true;
            this._closing = this.pending.then(async () =>
            {
                try
                {
                    await this._FlushTouched();
                }
                finally
                {
                    await this.memory.Close();
                }
            });
        }
        return this._closing;
    }
}
