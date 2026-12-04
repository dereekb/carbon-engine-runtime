import { CjsBrowserBackend } from "./platform/CjsBrowserBackend.js";
import { Failed } from "../trinityal/ALResult.js";
import { CjsWebgpuDevice } from "../trinityal/webgpu/CjsWebgpuDevice.js";
import { CjsWebgpuRenderContextAL } from "../trinityal/webgpu/CjsWebgpuRenderContextAL.js";
import { CjsWebgpuRenderTarget } from "../trinityal/webgpu/core/CjsWebgpuRenderTarget.js";
import { Tr2VideoAdapter } from "./platform/Tr2VideoAdapter.js";
import { Backend } from "../global/blueexposure/meta.js";
import { Tr2PlatformInfo } from "./platform/Tr2PlatformInfo.js";
import { ResolveDeviceRequirements } from "./platform/deviceLimits.js";

/**
 * Probes WebGPU support and resolves unpublished device configuration from its evidence.
 * Modelled on: D3D11Info::InitializeD3D (d3dinfo/D3D11Info.cpp:130-217);
 * browser feature negotiation uses the existing WebGPU probe and device-limit resolver.
 */
export class CjsLibraryBackendWebgpu
{
    static className = "CjsLibraryBackendWebgpu";

    /**
     * Collects detached WebGPU evidence using the disposable probe.
     * @adapted Browser asynchronous probing returns evidence without retaining device handles.
     * @returns {Promise<object>} Adapter, enabled support and format proof snapshots.
     */
    static async probe()
    {
        const report = await Tr2PlatformInfo.Detect({ webgl: false, prove: true });
        const source = report.adapter;
        if (report.probeError) throw new Error(report.probeError);
        if (source === null)
        {
            const error = new Error(`${Backend.WEBGPU} unavailable`);
            error.code = "CJS_BACKEND_UNSUPPORTED";
            throw error;
        }
        return {
            capabilities: structuredClone(report.GetCapabilities()),
            adapter: {
                deviceIdentifier: source.deviceIdentifier, description: source.description,
                isFallbackAdapter: source.isFallbackAdapter, features: [...source.features], limits: { ...source.limits }
            },
            contextAttributes: null,
            limits: { ...source.limits },
            enabledFeatures: [...source.enabledFeatures],
            enabledExtensions: [],
            formatClaims: structuredClone(source.formatClaims),
            formatProofs: structuredClone(source.formatProofs)
        };
    }

    /**
     * Resolves requested device features and limits against enabled probe support.
     * @adapted WebGPU negotiation derives an unpublished descriptor without acquiring a device.
     * @param {object} evidence Detached WebGPU probe evidence.
     * @param {object} configuration Library configuration.
     * @returns {object} Device inputs and unsatisfied requirements.
     */
    static resolveConfiguration(evidence, configuration)
    {
        const options = configuration.backends ?? {};
        // Feature preferences may use only what the disposable device actually enabled.
        // A format's 2D proof is not a proof of float precision or 3D usage.
        const adapter = { features: evidence.enabledFeatures, limits: evidence.limits };
        const platform = new Tr2PlatformInfo({ adapter, backend: Backend.WEBGPU });
        const explicit = options.webgpu?.device ?? null;
        const demand = options.require ?? {};
        if (explicit !== null && Object.keys(explicit).some(key => !["label", "requiredFeatures", "requiredLimits"].includes(key)))
            throw new TypeError("Unsupported WebGPU device descriptor entry.");
        if (explicit !== null && ((explicit.requiredFeatures !== undefined
            && (!Array.isArray(explicit.requiredFeatures) || explicit.requiredFeatures.some(value => typeof value !== "string")))
            || (explicit.requiredLimits !== undefined && (explicit.requiredLimits === null
                || typeof explicit.requiredLimits !== "object" || Array.isArray(explicit.requiredLimits)))
            || (explicit.label !== undefined && typeof explicit.label !== "string")))
            throw new TypeError("Invalid WebGPU device descriptor.");
        const defaults = explicit === null ? platform.ResolveDeviceRequirements({}, Backend.WEBGPU, configuration.settings ?? {}) : null;
        const features = [...new Set([...(explicit?.requiredFeatures ?? defaults?.descriptor.requiredFeatures ?? []), ...(demand.features ?? [])])];
        const limits = { ...(explicit?.requiredLimits ?? defaults?.descriptor.requiredLimits ?? {}) };
        // Preserve the existing browser renderer's content budget, bounded by the probe.
        if (explicit === null)
        {
            for (const [key, ceiling] of Object.entries({ maxSampledTexturesPerShaderStage: Infinity,
                maxStorageTexturesPerShaderStage: 16, maxTextureDimension2D: 16384 }))
                if (evidence.limits[key] !== undefined) limits[key] = Math.min(ceiling, evidence.limits[key]);
            for (const feature of ["depth-clip-control", "float32-blendable"])
                if (evidence.enabledFeatures.includes(feature)) features.push(feature);
        }
        for (const [key, value] of Object.entries(demand.limits ?? {})) limits[key] = Math.max(limits[key] ?? 0, value);
        const resolved = ResolveDeviceRequirements({ features, limits, label: explicit?.label }, adapter);
        return { configuration: { deviceDescriptor: resolved.descriptor,
            unsupportedPreferences: defaults?.unsupportedPreferences ?? null },
            unavailableFeatures: resolved.unavailableFeatures, unsatisfiedLimits: resolved.unsatisfiedLimits };
    }

    /**
     * Acquires the selected fresh adapter and realizes its already-resolved device request.
     * @adapted Browser adapters are reacquired after disposable probing and checked against its evidence.
     * @param {object} options Selected acquisition inputs.
     * @param {object} options.canvas Destination canvas.
     * @param {object} options.entry Selected candidate evidence and device descriptor.
     * @param {string} options.alphaMode Canvas compositing mode.
     * @returns {Promise<CjsBrowserBackend>} The owned device-facing backend.
     */
    static async create({ canvas, entry, alphaMode })
    {
        const adapter = await globalThis.navigator.gpu.requestAdapter();
        if (!adapter) throw new Error("The selected WebGPU adapter is no longer available.");
        const actual = await Tr2VideoAdapter.FromGPUAdapter(adapter);
        const expected = entry.evidence.adapter;
        // Browsers can hide identity. Compare every exposed field and capability;
        // equality cannot establish a unique physical GPU where identity is withheld.
        if (actual.deviceIdentifier !== expected.deviceIdentifier || actual.description !== expected.description
            || actual.isFallbackAdapter !== expected.isFallbackAdapter
            || actual.features.length !== expected.features.length
            || actual.features.some((feature, index) => feature !== expected.features[index])
            || Object.keys(actual.limits).length !== Object.keys(expected.limits).length
            || Object.entries(expected.limits).some(([key, value]) => actual.limits[key] !== value))
            throw new Error("The fresh WebGPU adapter does not match the probe evidence.");
        const device = await adapter.requestDevice(entry.configuration.deviceDescriptor);
        return CjsLibraryBackendWebgpu._createWebgpu(canvas, device, alphaMode);
    }

    /**
     * Composes the acquired WebGPU device and unwinds partially created resources.
     * @adapted Browser device and canvas configuration require explicit failure cleanup.
     * @param {object} canvas Destination canvas.
     * @param {GPUDevice} device Newly acquired device.
     * @param {string} alphaMode Canvas compositing mode.
     * @returns {CjsBrowserBackend} The owned device-facing backend.
     */
    static _createWebgpu(canvas, device, alphaMode)
    {
        const backend = new CjsBrowserBackend();
        backend.name = Backend.WEBGPU;
        backend.canvas = canvas;
        try
        {
            backend.webgpu = new CjsWebgpuDevice({ device, shaderStage: globalThis.GPUShaderStage });
            const context = canvas.getContext("webgpu");
            if (!context) throw new Error("The canvas has no WebGPU context.");
            backend.compressed = device.features.has("texture-compression-bc");
            backend.renderTarget = new CjsWebgpuRenderTarget(backend.webgpu, {
                canvas, context, format: globalThis.navigator.gpu.getPreferredCanvasFormat(),
                depthFormat: "depth24plus", sampleCount: 1, alphaMode
            });
            backend.renderTarget.Configure({ width: canvas.width, height: canvas.height });
            backend.al = new CjsWebgpuRenderContextAL({ webgpu: backend.webgpu, renderTarget: backend.renderTarget });
            if (Failed(backend.al.CreateDevice())) throw new Error("WebGPU device creation failed");
            return backend;
        }
        catch (error)
        {
            try
            {
                backend.Destroy();
            }
            finally
            {
                if (!backend.webgpu) device.destroy();
            }
            throw error;
        }
    }
}
