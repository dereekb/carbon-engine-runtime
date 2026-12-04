import { SelectBackend } from "./platform/backendSelection.js";

/**
 * Owns the library's backend decision and optional session probe cache.
 * Modelled on: D3D11Info::InitializeD3D (d3dinfo/D3D11Info.cpp:130-217) and the client's platform choice;
 * browser candidate ranking is our extension, separate from device acquisition.
 */
export class CjsLibraryBackend
{
    static className = "CjsLibraryBackend";

    /** The selection report, shared with its caller for realization updates. */
    _decision = null;

    /** Disposable-probe evidence; SelectBackend applies the cache preference. */
    _probeCache = new Map();

    /**
     * Selects from supplied candidates and returns configuration to its caller.
     * @adapted Browser selection retains evidence without owning configuration or a live device.
     * @param {object} [options] Existing selector configuration, canvas, alphaMode and probe inputs.
     * @returns {Promise<{report: object, configuration: object}>} The retained report and unretained configuration.
     */
    async Select(options = {})
    {
        const result = await SelectBackend({ ...options, cache: this._probeCache });
        this._decision = result.report;
        return result;
    }

    /**
     * Returns detached selection and realization evidence.
     * @adapted Browser callers inspect the decision without acquiring its mutable report.
     * @returns {object|null} A report copy, or null before successful selection.
     */
    GetDecision()
    {
        return this._decision === null ? null : structuredClone(this._decision);
    }

    /**
     * Discards probe evidence and marks the retained decision inactive.
     * @adapted Browser device loss and shutdown invalidate session evidence while retaining diagnostics.
     * @returns {void}
     */
    Invalidate()
    {
        this._probeCache.clear();
        if (this._decision !== null) this._decision.committed = false;
    }
}
