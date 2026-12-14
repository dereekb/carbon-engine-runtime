import { CjsStorage } from "../../resource/storage/CjsStorage.js";
import { TnyStore } from "./TnyStore.js";

/**
 * Our host-owned storage facade. Carbon's RemoteFileCache caches resource files;
 * db/StringStore interns database values. Neither owns these application stores.
 * It makes a CjsStorage service and registers one owner on it, whose namespace
 * holds every store.
 */
export class TnyStorage
{

    /**
     * Owned storage service.
     * @type {CjsStorage|null}
     */
    _service = null;

    /**
     * This host's owner on the service.
     * @type {import("../../resource/storage/CjsStorageOwner.js").CjsStorageOwner|null}
     */
    _storage = null;

    /**
     * Stable collection handles created by this manager.
     * @type {Map<string, TnyStore>}
     */
    _stores = new Map();

    /**
     * Whether new operations are rejected.
     * @type {boolean}
     */
    _closed = false;

    /**
     * Shared shutdown promise, created by the first Close call.
     * @type {Promise<void>|null}
     */
    _closing = null;

    /**
     * Construct the storage service and register this host's owner on it.
     * @param {object} [options] Service options (`backend`, `persistence`, `codecs`, `now`), and the owner's.
     * @param {string} [options.namespace] The owner's namespace.
     * @param {{maxBytes?: number, maxEntries?: number}} [options.memory] The owner's memory budget.
     * @param {number} [options.maxPersistentCacheBytes] The owner's persistent cache budget.
     */
    constructor({ namespace = "tny", memory = {}, maxPersistentCacheBytes, ...service } = {})
    {
        this._service = new CjsStorage(service);
        this._storage = this._service.RegisterOwner(namespace, {
            maxMemoryBytes: memory.maxBytes,
            maxMemoryEntries: memory.maxEntries,
            maxPersistentBytes: maxPersistentCacheBytes
        });
    }

    /**
     * Stable names survive sessions; obtaining a handle does not open a database.
     * @param {string} name Member or registration name.
     * @returns {TnyStore}
     */
    CreateStore(name)
    {
        this._GetStorage();
        if (typeof name !== "string" || !name.trim() || name !== name.trim())
            throw new TypeError("Store name must be a nonempty, trimmed string");
        if (!this._stores.has(name)) this._stores.set(name, new TnyStore(this, name));
        return this._stores.get(name);
    }

    /**
     * Includes persisted stores that have not been requested in this session.
     * @returns {Promise<Array>}
     */
    async List()
    {
        return this._GetStorage().List();
    }

    /**
     * Existing saved records are protected unless explicitly included.
     * @param {object} [options] Set includeSaved to remove saved records as well as cache records.
     * @returns {Promise<{deleted: number}>} Number of deleted identities.
     */
    async Purge(options)
    {
        return this._GetStorage().Purge(options);
    }

    /**
     * Return this host's storage owner or reject use after closure.
     * @returns {import("../../resource/storage/CjsStorageOwner.js").CjsStorageOwner}
     */
    _GetStorage()
    {
        if (this._closed) throw new Error("Storage is closed");
        return this._storage;
    }

    /**
     * Invalidate store handles and return the shared backend shutdown promise.
     * @returns {Promise<void>} Completion of the operation.
     */
    Close()
    {
        if (!this._closing)
        {
            this._closed = true;
            this._closing = this._service.Close();
        }
        return this._closing;
    }

    /**
     * Stable identity for diagnostics and registration.
     * @type {string}
     */
    static className = "TnyStorage";

}

