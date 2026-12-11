import { meta } from "#schema";

import { assertBusGraphRouteProjection } from "./busGraph.js";

/**
 * Holds stable handles into one Audio Bus graph owned by CjsAudioSystem.
 * Creates no audio nodes. A prepared catalog is installed at construction;
 * bank playback may install the graph once before publishing its first route.
 *
 * Prepared Sounds and music tracks resolve by their exact catalog IDs.
 * Later bank Sounds resolve against an installed route's authored projection.
 * Handles remain valid until this runtime is disposed, including across bank
 * unloads; replacing the graph requires a new System generation.
 */
@meta.define("CjsBusGraphRuntime")
export class CjsBusGraphRuntime
{
    _catalog = null;

    _routes = [];

    _sfxRoutes = new Map();

    _musicRoutes = new Map();

    _disposed = false;

    /** Installs one validated portable Bus graph generation. */
    constructor(catalog)
    {
        if (catalog === null) return;
        this.InstallBankGraph(catalog);
    }

    /**
     * Installs the one complete graph before any bank route is published.
     * @param {object} catalog Validated version-1 topology.
     * @returns {void}
     */
    InstallBankGraph(catalog)
    {
        if (this._catalog !== null || this._disposed)
        {
            throw new Error("Audio Bus graph is already installed or disposed");
        }
        const value = RequireRecord(catalog, "Audio Bus graph runtime catalog");

        if (value.schemaVersion !== 1 || !Array.isArray(value.routes))
        {
            throw new TypeError("Audio Bus graph runtime requires a version-1 route catalog");
        }
        const routes = value.routes.map((route, index) => ({
            index,
            route,
        }));
        const sfxRoutes = IndexRouteReferences(
            value.sfxRoutes,
            routes,
            "Audio Bus graph runtime SFX routes",
        );
        const musicRoutes = IndexRouteReferences(
            value.musicRoutes,
            routes,
            "Audio Bus graph runtime music routes",
        );
        this._catalog = value;
        this._routes = routes;
        this._sfxRoutes = sfxRoutes;
        this._musicRoutes = musicRoutes;
    }

    /** Resolves one SFX Sound's stable route handle, or null when it is unrouted. */
    ResolveSfxRoute(nodeId, projection = undefined)
    {
        return this._Resolve(this._sfxRoutes, nodeId, projection, "SFX Sound");
    }

    /**
     * Resolves a bank route by its topology, including Sounds loaded later.
     * @param {object} projection Authored output bus and ancestry.
     * @returns {object} Stable handle from this System's installed generation.
     */
    ResolveBankRoute(projection)
    {
        const handle = this._routes.find(value => value.route.outputBusId === projection.outputBusId);
        if (!handle || this._disposed)
        {
            throw new Error(`Uninstalled bank bus route ${projection.outputBusId}`);
        }
        assertBusGraphRouteProjection(handle.route, projection, "Loaded bank");
        return handle;
    }

    /** Resolves one music track's stable route handle, or null when it is unrouted. */
    ResolveMusicRoute(trackId, projection = undefined)
    {
        return this._Resolve(this._musicRoutes, trackId, projection, "music track");
    }

    /** Returns the immutable installed catalog while this generation is live. */
    GetCatalog()
    {
        return this._disposed ? null : this._catalog;
    }

    /** Returns whether a route handle belongs to this live generation. */
    OwnsRouteHandle(handle)
    {
        return !this._disposed && this._routes.includes(handle);
    }

    /**
     * Invalidates every handle and releases this System generation's catalog.
     * Safe to call more than once; this runtime owns no audio nodes to disconnect.
     * @returns {void}
     */
    Dispose()
    {
        if (this._disposed) return;
        this._disposed = true;
        this._catalog = null;
        this._routes = [];
        this._sfxRoutes.clear();
        this._musicRoutes.clear();
    }

    /** Resolves and optionally verifies one exact route projection. */
    _Resolve(index, rawId, projection, kind)
    {
        if (this._disposed || rawId === null || rawId === undefined)
        {
            return null;
        }
        const id = CanonicalPositiveId(rawId, `Audio Bus graph runtime ${kind}`);
        const handle = index.get(id) ?? null;

        if (handle && projection !== undefined)
        {
            assertBusGraphRouteProjection(
                handle.route,
                projection,
                `Audio Bus graph runtime ${kind} ${id}`,
            );
        }
        return handle;
    }
}

function IndexRouteReferences(value, handles, label)
{
    const raw = RequireRecord(value, label);
    const result = new Map();

    for (const [ rawId, rawIndex ] of Object.entries(raw))
    {
        const id = CanonicalPositiveId(rawId, `${label} ${rawId}`);
        const index = Number(rawIndex);

        if (!Number.isSafeInteger(index) || index < 0 || index >= handles.length)
        {
            throw new TypeError(`${label} ${id} has an invalid route index`);
        }
        result.set(id, handles[index]);
    }
    return result;
}

function RequireRecord(value, label)
{
    if (!value || typeof value !== "object" || Array.isArray(value))
    {
        throw new TypeError(`${label} must be an object`);
    }
    return value;
}

function CanonicalPositiveId(value, label)
{
    const text = String(value);
    const number = Number(text);

    if (!Number.isSafeInteger(number)
        || number <= 0
        || number > 0xffffffff
        || String(number) !== text)
    {
        throw new TypeError(`${label} must be a canonical positive id`);
    }
    return text;
}
