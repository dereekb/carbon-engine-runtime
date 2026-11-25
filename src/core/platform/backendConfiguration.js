import { Backend } from "../../global/blueexposure/meta.js";
import { Tr2PlatformInfo } from "./Tr2PlatformInfo.js";
import { ResolveDeviceRequirements } from "./deviceLimits.js";

/** Resolves unpublished device/effect inputs against enabled probe evidence; never acquires a device. */
export function ResolveBackendConfiguration(name, evidence, configuration)
{
    const options = configuration.backends ?? {};
    if (name === Backend.WEBGL2)
    {
        const requested = options.webgl2?.textureUnits;
        const textureUnitBudget = {
            vertex: Math.min(requested ?? Infinity, evidence.limits.MAX_VERTEX_TEXTURE_IMAGE_UNITS),
            pixel: Math.min(requested ?? Infinity, evidence.limits.MAX_TEXTURE_IMAGE_UNITS)
        };
        return { configuration: { textureUnitBudget }, unavailableFeatures: [], unsatisfiedLimits: [] };
    }
    // Feature preferences may use only what the disposable device actually enabled.
    // A format's 2D proof is not a proof of float precision or 3D usage.
    const adapter = { features: evidence.enabledFeatures, limits: evidence.limits };
    const platform = new Tr2PlatformInfo({ adapter, backend: name });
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
    const defaults = explicit === null ? platform.ResolveDeviceRequirements({}, name, configuration.settings ?? {}) : null;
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
