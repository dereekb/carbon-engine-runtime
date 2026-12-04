import { CjsBrowserBackend } from "./platform/CjsBrowserBackend.js";
import { Tr2RenderContextALWebgl2 } from "../trinityal/webgl2/Tr2RenderContextALWebgl2.js";
import { CjsWebglFormat } from "../resource/formats/webgl/CjsWebglFormat.js";
import { Backend } from "../global/blueexposure/meta.js";
import { Tr2PlatformInfo } from "./platform/Tr2PlatformInfo.js";

/**
 * Dx11 effects lowered to GLSL with packed lights, within the texture units the
 * device reports for each stage. `LightProfileArray` stays its own sampler
 * array, the packager's default, and is dropped only where a stage would not
 * fit. `packedLightProfiles` stays off: it reads profiles from a region of the
 * packed light texture that the WebGL2 AL does not fill.
 *
 * @adapted Existing browser translation uses the selected WebGL stage budget and packing.
 * @param {{vertex: number, pixel: number}} textureUnitBudget The device's
 *   MAX_VERTEX_TEXTURE_IMAGE_UNITS and MAX_TEXTURE_IMAGE_UNITS.
 * @returns {{buildEffect: Function}} The translator.
 */
function Webgl2Translator(textureUnitBudget)
{
  return {
    /** @adapted Existing browser effect translation applies this device's stage budget. */
    buildEffect(bytes, options)
    {
      return CjsWebglFormat.buildEffect(bytes, { ...options,
        localLights: "packed-texture", textureUnitBudget,
        emitterOptions: { lightPackedTexture: { dataTexelBase: 2097152 }, packedLightProfiles: false, depthRange: "forward", clipYFlip: true } });
    }
  };
}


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

    /**
     * Acquires the selected WebGL context, verifies its evidence and composes its AL.
     * @adapted Browser context acquisition preserves probed attributes and releases failed contexts.
     * @param {object} options Selected acquisition inputs.
     * @param {object} options.canvas Destination canvas.
     * @param {object} options.entry Selected candidate evidence and texture budget.
     * @returns {CjsBrowserBackend} The owned device-facing backend.
     */
    static create({ canvas, entry })
    {
        const gl = canvas.getContext("webgl2", entry.evidence.contextAttributes);
        if (!gl) throw new Error("The selected WebGL2 context is no longer available.");
        try
        {
            for (const extension of entry.evidence.enabledExtensions)
                if (!gl.getExtension(extension)) throw new Error(`WebGL2 lost probed extension ${extension}.`);
            for (const [key, value] of Object.entries(entry.evidence.limits))
                if (gl.getParameter(gl[key]) !== value) throw new Error(`WebGL2 limit ${key} no longer matches the probe.`);
        }
        catch (error)
        {
            gl.getExtension("WEBGL_lose_context")?.loseContext();
            throw error;
        }
        const backend = new CjsBrowserBackend();
        backend.name = Backend.WEBGL2;
        backend.canvas = canvas;
        backend._gl = gl;
        try
        {
            if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("Content HDR targets require EXT_color_buffer_float");
            backend.compressed = gl.getSupportedExtensions().includes("EXT_texture_compression_bptc");
            backend._webgl2Translator = Webgl2Translator(entry.configuration.textureUnitBudget);
            backend.al = new Tr2RenderContextALWebgl2({ gl });
            return CjsBrowserBackend._createRaster(backend);
        }
        catch (error)
        {
            backend.Destroy();
            throw error;
        }
    }
}
