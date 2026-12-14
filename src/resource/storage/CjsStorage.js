import { CjsStorageOwner } from "./CjsStorageOwner.js";
import { storageAddress } from "./storageRecord.js";

/**
 * @typedef {object} CjsStorageCodec
 * @property {string} id Codec identity; stored with each record it encodes.
 * @property {number} version Codec revision; old records keep the revision that wrote them.
 * @property {(value: *) => (*|Promise<*>)} Encode Turns a value into storable data or bytes.
 * @property {(value: *) => (*|Promise<*>)} Decode Reverses `Encode`.
 */

/**
 * @typedef {object} CjsStorageWriteResult
 * @property {boolean} stored True when the value is held somewhere: backend or memory.
 * @property {boolean} persisted True only when a persistent backend committed it.
 * @property {boolean} cached True when the memory layer holds a copy.
 * @property {{name: string, message: string}|null} error The first failure, as portable details.
 */

/**
 * @typedef {object} CjsStorageReadResult
 * @property {boolean} found Whether a current value was found.
 * @property {*} [value] The decoded value, when found.
 * @property {string|number} [version] The record's version, when found.
 * @property {boolean} [persisted] Whether the value came from, or is held by, a persistent backend.
 * @property {number} [updatedAt] Write time in milliseconds, when found.
 * @property {"missing"|"version"|"expired"|"unavailable"} [reason] Why nothing was found.
 * @property {{name: string, message: string}|null} [error] Backend failure details, for `unavailable`.
 */

/**
 * @typedef {object} CjsStorageWriteEntry
 * @property {string|number} key The record key within the collection.
 * @property {*} value Structured-cloneable data; live engine objects must be exported first.
 * @property {string|number} [version] Defaults to 1.
 * @property {"saved"|"cache"} [kind] Defaults to `"saved"`.
 * @property {string} [codec] Defaults to `"native"` (structured clone, no codec).
 * @property {number} [codecVersion] Defaults to 1.
 * @property {number|null} [ttlMs] Cache records only: expiry after this many milliseconds.
 */

/**
 * Our shared storage service: the host makes one, gives it where records are kept (a `CjsStorageBackend` subclass:
 * memory, IndexedDB, localStorage, or a host's own such as a Node file store), and each owner registers its namespace
 * and budget on it. The service holds only what owners share: the backend, the codecs and the clock. Reads, writes,
 * budgets and eviction are each owner's (`CjsStorageOwner`), so one owner never evicts or waits on another.
 *
 * Nothing here touches browser globals, so a Node, Electron or worker host uses exactly this constructor with its own
 * backend.
 */
export class CjsStorage
{
    static className = "CjsStorage";

    /** @type {import("./CjsStorageBackend.js").CjsStorageBackend|null} Where owners' records are kept; null keeps memory only. */
    backend = null;

    /** @type {Map<string, CjsStorageCodec>} Installed codecs by `id:version`. */
    codecs = new Map();

    /** @type {(() => number)|null} The clock, in milliseconds. */
    now = null;

    /** @type {Map<string, CjsStorageOwner>} Registered owners by namespace. */
    owners = new Map();

    /** @type {Promise<void>|null} */
    _closing = null;

    /**
     * Compose the service. Nothing is opened until an owner's first operation.
     *
     * @param {object} [options] Service options.
     * @param {import("./CjsStorageBackend.js").CjsStorageBackend|null} [options.backend] Persistence, or null for memory only.
     * @param {boolean} [options.persistence] False ignores `backend`, for a memory-only session.
     * @param {CjsStorageCodec[]} [options.codecs] Codecs to install; ids must be unique per version.
     * @param {() => number} [options.now] Clock in milliseconds.
     * @throws {TypeError} For an invalid codec declaration.
     */
    constructor({ backend = null, persistence = true, codecs = [], now = Date.now } = {})
    {
        this.backend = persistence ? backend : null;
        this.now = now;

        for (const codec of codecs)
        {
            if (!codec.id || !Number.isSafeInteger(codec.version))
                throw new TypeError("Storage codec requires an id and an integer version");

            const key = `${codec.id}:${codec.version}`;
            if (codec.id === "native" || this.codecs.has(key)) throw new TypeError(`Duplicate storage codec ${key}`);
            this.codecs.set(key, codec);
        }
    }

    /**
     * Register an owner: its namespace, held by no other owner, and its budgets.
     *
     * @param {string} namespace Nonempty namespace.
     * @param {import("./CjsStorageOwner.js").CjsStorageOwnerBudget} [budget] The owner's budgets.
     * @returns {CjsStorageOwner} The owner.
     * @throws {TypeError} For an invalid or already registered namespace.
     */
    RegisterOwner(namespace, budget)
    {
        if (this._closing) throw new Error("Storage is closed");
        storageAddress(namespace, "validation", "validation");
        if (this.owners.has(namespace)) throw new TypeError(`Storage namespace ${namespace} is already registered`);

        const owner = new CjsStorageOwner(this, namespace, budget);
        this.owners.set(namespace, owner);
        return owner;
    }

    /**
     * Find a registered owner.
     *
     * @param {string} namespace The owner's namespace.
     * @returns {CjsStorageOwner|null} The owner, or null.
     */
    GetOwner(namespace)
    {
        return this.owners.get(namespace) ?? null;
    }

    /**
     * A content key: the SHA-256 of the bytes as lowercase hex, so the same bytes always share one record.
     *
     * @param {ArrayBuffer|ArrayBufferView} bytes The content.
     * @returns {Promise<string>} 64 hex digits.
     */
    static async contentKey(bytes)
    {
        const digest = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes));
        let hex = "";
        for (const byte of digest) hex += byte.toString(16).padStart(2, "0");
        return hex;
    }

    /**
     * Resolve the exact stored codec revision. Changing a default never rewrites old records.
     *
     * @param {string} id Codec id.
     * @param {number} version Codec revision.
     * @returns {CjsStorageCodec} The installed codec.
     * @throws {Error} When that revision is not installed.
     */
    _Codec(id, version)
    {
        const codec = this.codecs.get(`${id}:${version}`);
        if (!codec) throw new Error(`Storage codec ${id}:${version} is not installed`);
        return codec;
    }

    /**
     * Close every owner, then the backend once. Repeated calls return the same promise.
     *
     * @returns {Promise<void>} Resolves once all are closed.
     * @throws {AggregateError} When an owner or the backend fails to close.
     */
    Close()
    {
        if (!this._closing)
        {
            this._closing = (async () =>
            {
                const results = await Promise.allSettled([...this.owners.values()].map(owner => owner.Close()));
                if (this.backend) results.push(...await Promise.allSettled([this.backend.Close()]));

                const errors = results.filter(result => result.status === "rejected").map(result => result.reason);
                if (errors.length) throw new AggregateError(errors, "Storage shutdown failed");
            })();
        }
        return this._closing;
    }
}
