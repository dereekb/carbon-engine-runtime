import { Backend } from "../global/blueexposure/meta.js";
import { Tr2PlatformInfo } from "./platform/Tr2PlatformInfo.js";

/**
 * Probes WebGL2 support and derives its per-stage texture-unit budget.
 * Modelled on: D3D11Info::InitializeD3D (d3dinfo/D3D11Info.cpp:130-217);
 * browser extension and format evidence comes from the existing disposable WebGL probe.
 */
export class CjsLibraryBackendWebgl
{
    static className = "CjsLibraryBackendWebgl";

    /**
     * Collects detached WebGL2 evidence using the disposable probe.
     * @adapted Browser context attributes are inputs to the probe; no context handle is retained.
     * @param {object} options Probe inputs.
     * @param {string} options.alphaMode Canvas compositing mode.
     * @returns {Promise<object>} Context inputs, enabled support and format proof snapshots.
     */
    static async probe({ alphaMode })
    {
        const report = await Tr2PlatformInfo.Detect({ gpu: null, prove: true,
            contextAttributes: { alpha: alphaMode !== "opaque", antialias: false, depth: false, stencil: false } });
        const source = report.webgl;
        if (report.probeError) throw new Error(report.probeError);
        if (source === null || !source.available)
        {
            const error = new Error(`${Backend.WEBGL2} unavailable`);
            error.code = "CJS_BACKEND_UNSUPPORTED";
            throw error;
        }
        return {
            capabilities: structuredClone(report.GetCapabilities()),
            adapter: null,
            contextAttributes: { alpha: alphaMode !== "opaque", antialias: false, depth: false, stencil: false },
            limits: { ...source.limits },
            enabledFeatures: [],
            enabledExtensions: [...source.enabledExtensions],
            formatClaims: structuredClone(source.formatClaims),
            formatProofs: structuredClone(source.formatProofs)
        };
    }

    /**
     * Resolves the requested texture-unit budget independently for each shader stage.
     * @adapted WebGL2 limits bound the unpublished effect configuration.
     * @param {object} evidence Detached WebGL2 probe evidence.
     * @param {object} configuration Library configuration.
     * @returns {object} Per-stage budget and empty device-request requirements.
     */
    static resolveConfiguration(evidence, configuration)
    {
        const options = configuration.backends ?? {};
        const requested = options.webgl2?.textureUnits;
        const textureUnitBudget = {
            vertex: Math.min(requested ?? Infinity, evidence.limits.MAX_VERTEX_TEXTURE_IMAGE_UNITS),
            pixel: Math.min(requested ?? Infinity, evidence.limits.MAX_TEXTURE_IMAGE_UNITS)
        };
        return { configuration: { textureUnitBudget }, unavailableFeatures: [], unsatisfiedLimits: [] };
    }
}
