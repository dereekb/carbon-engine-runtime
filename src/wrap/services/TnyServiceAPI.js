import { TnyServiceDatabase } from "./TnyServiceDatabase.js";

// Source: tools-core CjsToolHttpProxy.HandleSdeRoute and #HandleDnaRoute wire contract; Tny host extension.

/**
 * A type, and the skin when there is one, with the DNA they are built from: tools-core's `dna/resolve` record.
 * @typedef {object} TnyDnaRecord
 * @property {string} target The data target, such as eve.
 * @property {string} game The game of the SDE source.
 * @property {string} provider The provider of the SDE source.
 * @property {string} build The SDE build the answer comes from.
 * @property {number} typeID Type ID.
 * @property {string|null} typeName The type's name.
 * @property {number} graphicID Graphic ID.
 * @property {number|null} skinID Skin ID, or null for the bare type.
 * @property {string|null} [skinName] The skin's name, with a skin.
 * @property {string|null} [materialSetName] The skin's material set name, with a skin.
 * @property {number|null} skinMaterialID Skin material ID, or null.
 * @property {number|null} materialSetID Material set ID, or null.
 * @property {number|null} graphicMaterialSetID Graphic material set ID, or null.
 * @property {string} dna The SOF DNA they are built from.
 */

/**
 * Remote tools-core SDE provider, and the DNA lookups a fetch resolves through (`FindByDna`, `FindByType`). HTTP
 * transport is injectable for Node and workers.
 */
export class TnyServiceAPI extends TnyServiceDatabase
{

    /**
     * Remote endpoint without a trailing slash.
     * @type {string}
     */
    _url = "";

    /**
     * Remote data target, such as eve.
     * @type {string}
     */
    _target = "";

    /**
     * Injected HTTP transport called without a receiver.
     * @type {Function|null}
     */
    _fetch = null;

    /**
     * Owned table-to-primary-key mapping supplied by the host.
     * @type {object|null}
     */
    _tables = null;

    /**
     * Configure the remote endpoint, injected transport and table identity
     * fields.
     * @param {TnyStore} store Injected scoped query cache.
     * @param {object} options Options for this operation.
     * @param {string} options.url Remote endpoint root.
     * @param {string} [options.target="eve"] Remote data target.
     * @param {Function} [options.fetcher=globalThis.fetch] HTTP transport.
     * @param {object} options.tables Table names mapped to records containing their primary-key field name.
     */
    constructor(store, { url, target = "eve", fetcher = globalThis.fetch, tables })
    {
        super(store, JSON.stringify([url, target, tables]));
        this._url = url.replace(/\/$/, "");
        this._target = target;
        this._fetch = (...args) => fetcher(...args);
        this._tables = structuredClone(tables);
    }

    /**
     * Read and cache one build-verified API record or a confirmed absence.
     * @param {object} identity Explicit identity and provenance for the operation.
     * @param {string|number} id Primary-key identity.
     * @returns {Promise<object|null>}
     */
    async GetByID(identity, id)
    {
        return this._Cached(identity, "get", id, async () =>
        {
            const result = await this._Read(identity, `/${encodeURIComponent(id)}`);
            if (result === null) return null;
            const record = this._Record(identity, result);
            if (record[this._tables[identity.table].key] !== id) throw new Error("API returned the wrong record identity");
            return record;
        });
    }

    /**
     * Read a bounded API page with a cursor bound to the table, build and
     * filters.
     * @param {object} identity Explicit identity and provenance for the operation.
     * @param {object} query Bounded filters, cursor and limit.
     * @returns {Promise<object>}
     */
    async Find(identity, query)
    {
        return this._Cached(identity, "find", query, async () =>
        {
            const binding = JSON.stringify([identity, query.filters]);
            const cursor = query.cursor === null ? { offset: 0, binding } : JSON.parse(query.cursor);
            if (cursor.binding !== binding || !Number.isSafeInteger(cursor.offset) || cursor.offset < 0)
                throw new TypeError("Cursor belongs to a different table, build or query");
            const parameters = new URLSearchParams({ limit: String(query.limit), offset: String(cursor.offset) });
            if (query.filters.length > 1 || query.filters.some(f => f.operator !== "eq" || !["number", "string", "boolean"].includes(typeof f.value)))
                throw new TypeError("This API supports one scalar equality filter");
            if (query.filters.length)
            {
                parameters.set("field", query.filters[0].field);
                parameters.set("value", String(query.filters[0].value));
            }
            const result = await this._Read(identity, `?${parameters}`);
            if (!result || !Array.isArray(result.items) || result.items.length > query.limit)
                throw new TypeError("Invalid SDE page");
            return { entries: result.items.map(row => this._Record(identity, row)),
                nextCursor: result.items.length < query.limit ? null : JSON.stringify({ binding, offset: cursor.offset + result.items.length }) };
        });
    }

    /**
     * The type a DNA belongs to, and the skin when it has one (tools-core `dna/identify`): the record `FindByType`
     * gives for them.
     * @param {string} dna SOF DNA.
     * @returns {Promise<TnyDnaRecord|null>} The record, or null when the type is not known.
     */
    async FindByDna(dna)
    {
        const { response, result } = await this._ReadJSON(this._DnaURL("identify", { dna }));
        // tools-core's not-found answer always carries `selection`; its "DNA route not found" 404 does not.
        if (response.status === 404 && Object.hasOwn(result, "selection")) return null;
        if (!response.ok) throw new Error(`DNA HTTP ${response.status}: ${result.error}`);
        return TnyServiceAPI._DnaRecord(result);
    }

    /**
     * The DNA a type, or a type in one of its skins, is built from, with the names they join (tools-core
     * `dna/resolve`).
     * @param {object} selection The type and skin.
     * @param {number} selection.typeID Type ID.
     * @param {number|null} [selection.skinID=null] Skin ID, or null for the bare type.
     * @returns {Promise<TnyDnaRecord>} The record.
     * @throws {Error} When the selection matches nothing (HTTP 404) or more than one type (409).
     */
    async FindByType({ typeID, skinID = null })
    {
        const { response, result } = await this._ReadJSON(this._DnaURL("resolve", skinID === null ? { typeID } : { typeID, skinID }));
        if (!response.ok) throw new Error(`DNA HTTP ${response.status}: ${result.error}`);
        return TnyServiceAPI._DnaRecord(result);
    }

    /**
     * A DNA route's URL. These lookups belong to no registered table and so carry no table build; they ask for the
     * `latest` build, and are not cached.
     * @param {string} verb The route: `identify` or `resolve`.
     * @param {object} parameters Its query parameters.
     * @returns {string}
     */
    _DnaURL(verb, parameters)
    {
        return `${this._url}/${encodeURIComponent(this._target)}/latest/dna/${verb}?${new URLSearchParams(parameters)}`;
    }

    /**
     * Fetch JSON from the configured table endpoint and reject mismatched
     * builds.
     * @param {object} identity Explicit identity and provenance for the operation.
     * @param {string} suffix Encoded request path or query suffix.
     * @returns {Promise<object|null>}
     */
    async _Read(identity, suffix)
    {
        if (!Object.hasOwn(this._tables, identity.table)) throw new Error(`Unconfigured API table ${identity.table}`);
        const url = `${this._url}/${encodeURIComponent(this._target)}/${encodeURIComponent(identity.build)}/sde/${encodeURIComponent(identity.table)}${suffix}`;
        const { response, result } = await this._ReadJSON(url);
        // A requested build can resolve to a prepared fallback. Never cache it under the requested build.
        if (String(result.build) !== identity.build) throw new Error(`SDE build mismatch: requested ${identity.build}, received ${result.build}`);
        if (response.status === 404 && String(result.error).startsWith("SDE record not found:")) return null;
        if (!response.ok) throw new Error(`SDE HTTP ${response.status}: ${result.error}`);
        return result;
    }

    /**
     * Fetch one URL and read its JSON body.
     * @param {string} url The request URL.
     * @returns {Promise<{response: Response, result: object}>} The response and its body.
     * @throws {Error} When the body is not JSON.
     */
    async _ReadJSON(url)
    {
        const response = await this._fetch(url);
        try
        {
            return { response, result: await response.json() };
        }
        catch (cause)
        {
            throw new Error(`HTTP ${response.status} at ${url}: expected JSON response`, { cause });
        }
    }

    /**
     * A DNA route's answer with its IDs as numbers; tools-core sends them as strings.
     * @param {object} result The route's JSON body.
     * @returns {TnyDnaRecord}
     */
    static _DnaRecord(result)
    {
        const record = { ...result };
        for (const key of [ "typeID", "graphicID", "skinID", "skinMaterialID", "materialSetID", "graphicMaterialSetID" ])
            if (record[key] !== null) record[key] = Number(record[key]);
        return record;
    }

    /**
     * Validate an API row and attach its declared primary-key field.
     * @param {object} identity Explicit identity and provenance for the operation.
     * @param {object} row API row with table, id and payload.
     * @returns {object}
     */
    _Record(identity, row)
    {
        if (row.table !== identity.table || !row.payload || typeof row.payload !== "object") throw new TypeError("Invalid SDE record");
        const key = this._tables[identity.table].key;
        const id = Number(row.id);
        if (!Number.isSafeInteger(id)) throw new TypeError("SDE ID is not a safe integer");
        if (Object.hasOwn(row.payload, key) && row.payload[key] !== id) throw new Error("SDE payload ID disagrees with row ID");
        return { ...row.payload, [key]: id };
    }

    /**
     * Stable identity for diagnostics and registration.
     * @type {string}
     */
    static className = "TnyServiceAPI";

}

