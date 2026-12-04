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
}
