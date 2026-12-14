import { CjsStorageBackend } from "./CjsStorageBackend.js";
import { storageEntry, storageKey, storageRange } from "./storageRecord.js";

/**
 * Our persistent backend over IndexedDB, for windows and workers. The factory is
 * injected, so a test or host can supply its own. The database opens lazily on
 * the first operation, in our own versioned stores, without touching unrelated
 * databases.
 *
 * Two stores share each identity: `records` holds whole records, and `entries`
 * holds them without their values, so listing and eviction never read a value.
 * Bytes are stored as IndexedDB keeps them, by structured clone, unencoded.
 * Version 1 databases gain `entries` from their records on upgrade.
 */
export class CjsIndexedDBStorage extends CjsStorageBackend
{
    static className = "CjsIndexedDBStorage";

    /** @type {boolean} A committed IndexedDB transaction survives the session. */
    persistent = true;

    /** @type {IDBFactory|null} */
    factory = null;

    /** @type {typeof IDBKeyRange|null} */
    ranges = null;

    /** @type {string} Database name. */
    name = "";

    /** @type {IDBDatabase|null} The open connection, if any. */
    database = null;

    /** @type {Promise<IDBDatabase>|null} The open in progress, if any. */
    opening = null;

    /**
     * Bind the factory without opening anything.
     *
     * @param {object} [options] Database selection.
     * @param {string} [options.name] Database name.
     * @param {IDBFactory} [options.indexedDB] The IndexedDB factory; defaults to the host's.
     * @param {typeof IDBKeyRange} [options.keyRange] The key-range constructor; defaults to the host's.
     * @throws {Error} When the host has no IndexedDB.
     */
    constructor({ name = "carbonenginejs-storage", indexedDB = globalThis.indexedDB, keyRange = globalThis.IDBKeyRange } = {})
    {
        super();
        if (!indexedDB || !keyRange) throw new Error("IndexedDB storage is unavailable in this host");

        this.factory = indexedDB;
        this.ranges = keyRange;
        this.name = name;
    }

    /**
     * Open our versioned store once and share the open between concurrent callers.
     *
     * @returns {Promise<IDBDatabase>} The open connection.
     */
    async _Open()
    {
        if (this.database) return this.database;

        if (!this.opening)
        {
            this.opening = new Promise((resolve, reject) =>
            {
                const request = this.factory.open(this.name, 2);
                let failed = false;

                request.onupgradeneeded = event =>
                {
                    const database = request.result;
                    if (event.oldVersion < 1) database.createObjectStore("records", { keyPath: "storageID" });
                    const entries = database.createObjectStore("entries", { keyPath: "storageID" });
                    if (event.oldVersion < 1) return;

                    // A version 1 database lists its records once, to build their entries.
                    const cursor = request.transaction.objectStore("records").openCursor();
                    cursor.onsuccess = () =>
                    {
                        if (!cursor.result) return;
                        entries.put({ storageID: cursor.result.primaryKey, entry: storageEntry(cursor.result.value.record) });
                        cursor.result.continue();
                    };
                };
                request.onerror = () =>
                {
                    failed = true;
                    reject(request.error);
                };
                request.onblocked = () =>
                {
                    failed = true;
                    reject(new Error("IndexedDB open blocked by another connection"));
                };
                request.onsuccess = () =>
                {
                    // A blocked open can still succeed later; close that late connection.
                    if (failed)
                    {
                        request.result.close();
                        return;
                    }

                    this.database = request.result;
                    this.database.onversionchange = () =>
                    {
                        this.database.close();
                        this.database = null;
                    };
                    resolve(this.database);
                };
            }).finally(() => { this.opening = null; });
        }

        return this.opening;
    }

    /**
     * Run one transaction. It resolves when the transaction commits, not when a
     * request succeeds, so a resolved write is durable.
     *
     * @param {string[]} stores The stores the transaction covers.
     * @param {IDBTransactionMode} mode `"readonly"` or `"readwrite"`.
     * @param {(transaction: IDBTransaction, result: (value: *) => void) => void} submit Issues the requests and reports a result.
     * @returns {Promise<*>} The reported result, once the transaction completes.
     */
    async _Run(stores, mode, submit)
    {
        const database = await this._Open();

        return new Promise((resolve, reject) =>
        {
            const transaction = database.transaction(stores, mode);
            let result = null;
            let failure = null;

            transaction.oncomplete = () => resolve(result);
            transaction.onabort = () => reject(failure || transaction.error || new Error("IndexedDB transaction aborted"));
            transaction.onerror = () => { failure = transaction.error; };

            try
            {
                submit(transaction, value => { result = value; });
            }
            catch (error)
            {
                failure = error;
                transaction.abort();
            }
        });
    }

    /**
     * Read one owned structured-clone copy.
     *
     * @param {import("./CjsStorageBackend.js").CjsStorageAddress} address The record's address.
     * @returns {Promise<import("./CjsStorageBackend.js").CjsStorageRecord|null>} A copy, or null when absent.
     */
    Read(address)
    {
        const key = storageKey(address);

        return this._Run(["records"], "readonly", (transaction, result) =>
        {
            const request = transaction.objectStore("records").get(key);
            request.onsuccess = () => result(request.result?.record ?? null);
        });
    }

    /**
     * Commit a batch and its entries in one transaction. Values arrive already
     * encoded, so no asynchronous work happens inside the transaction.
     *
     * @param {import("./CjsStorageBackend.js").CjsStorageRecord[]} records Fully encoded records.
     * @returns {Promise<void>} Resolves once the transaction commits.
     */
    WriteBatch(records)
    {
        const rows = records.map(record => ({ storageID: storageKey(record.address), record }));

        return this._Run(["records", "entries"], "readwrite", transaction =>
        {
            const recordStore = transaction.objectStore("records");
            const entryStore = transaction.objectStore("entries");
            for (const row of rows)
            {
                recordStore.put(row);
                entryStore.put({ storageID: row.storageID, entry: storageEntry(row.record) });
            }
        });
    }

    /**
     * Delete exactly one identity.
     *
     * @param {import("./CjsStorageBackend.js").CjsStorageAddress} address The record's address.
     * @returns {Promise<void>} Resolves once the transaction commits.
     */
    Delete(address)
    {
        const key = storageKey(address);
        return this._Run(["records", "entries"], "readwrite", transaction =>
        {
            transaction.objectStore("records").delete(key);
            transaction.objectStore("entries").delete(key);
        });
    }

    /**
     * Read bounded cursor pages of 128 records from one namespace's identity
     * range. Every page closes its transaction before yielding, so a slow consumer
     * never meets an auto-committed cursor. Concurrent writers can change later
     * pages; this is not a snapshot scan.
     *
     * @param {import("./CjsStorageBackend.js").CjsStorageQuery} query The namespace and optional collection.
     * @returns {AsyncIterable<import("./CjsStorageBackend.js").CjsStorageRecord>} Matching records.
     */
    List(query)
    {
        return this._Scan("records", "record", query);
    }

    /**
     * The same scan over the entries store, so no value is read.
     *
     * @param {import("./CjsStorageBackend.js").CjsStorageQuery} query The namespace and optional collection.
     * @returns {AsyncIterable<import("./CjsStorageBackend.js").CjsStorageEntry>} Matching entries.
     */
    ListEntries(query)
    {
        return this._Scan("entries", "entry", query);
    }

    /**
     * Record read times in the entries store, in one transaction. An absent
     * address is skipped.
     *
     * @param {Array<{address: import("./CjsStorageBackend.js").CjsStorageAddress, accessedAt: number}>} entries Records and times.
     * @returns {Promise<void>} Resolves once the transaction commits.
     */
    Touch(entries)
    {
        const times = entries.map(({ address, accessedAt }) => [storageKey(address), accessedAt]);

        return this._Run(["entries"], "readwrite", transaction =>
        {
            const store = transaction.objectStore("entries");
            for (const [key, accessedAt] of times)
            {
                const request = store.get(key);
                request.onsuccess = () =>
                {
                    if (!request.result) return;
                    request.result.entry.accessedAt = accessedAt;
                    store.put(request.result);
                };
            }
        });
    }

    /**
     * Page through one store's rows inside a namespace's identity range.
     *
     * @param {string} storeName `records` or `entries`.
     * @param {string} field The row field to yield.
     * @param {import("./CjsStorageBackend.js").CjsStorageQuery} query The namespace and optional collection.
     * @returns {AsyncIterable<object>} The rows' fields.
     */
    async *_Scan(storeName, field, query)
    {
        const [lower, upper] = storageRange(query);
        let after = null;

        while (true)
        {
            const page = await this._Run([storeName], "readonly", (transaction, result) =>
            {
                const rows = [];
                const range = after === null
                    ? this.ranges.bound(lower, upper)
                    : this.ranges.bound(after, upper, true, false);
                const request = transaction.objectStore(storeName).openCursor(range);

                request.onsuccess = () =>
                {
                    const cursor = request.result;
                    if (!cursor)
                    {
                        result({ rows, after: null });
                        return;
                    }

                    rows.push(cursor.value[field]);
                    if (rows.length === 128)
                    {
                        result({ rows, after: cursor.primaryKey });
                        return;
                    }
                    cursor.continue();
                };
            });

            for (const row of page.rows) yield row;

            if (page.after === null) return;
            after = page.after;
        }
    }

    /**
     * Release the connection; stored data survives.
     *
     * @returns {Promise<void>} Resolves once the connection is closed.
     */
    async Close()
    {
        if (this.opening) await this.opening;
        if (this.database) this.database.close();
        this.database = null;
    }
}
