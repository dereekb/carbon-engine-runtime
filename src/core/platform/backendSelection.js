// Browser selection is ours: native d3dinfo probes linked platforms, while the
// browser library must rank supplied APIs and keep probe and device lifetimes apart.
import { Backend } from "../../global/blueexposure/meta.js";
import { CopyConfiguration, ValidateConfiguration } from "../configurationValues.js";
import { CjsBackendPreference } from "./backendOptions.js";
import { Tr2PlatformInfo } from "./Tr2PlatformInfo.js";
export { CjsBackendPreference } from "./backendOptions.js";
export { Backend } from "../../global/blueexposure/meta.js";

/** Why a graphics candidate could not be selected. */
export const CjsBackendRejection = Object.freeze({
    UNSUPPORTED: "unsupported", UNPROVEN: "unproven", REQUIREMENTS: "requirements", NOT_REACHED: "not-reached"
});

/**
 * Selects a built-in backend without acquiring a live renderer or publishing settings.
 * Configuration uses backends.given/request, skipEarlyExit, decisionHandler and
 * cacheProbe. The awaited handler receives detached report/configuration containers
 * and returns {backend, configuration?}; named entries replace, never deep-merge.
 * Required native features/extensions and maximum limits are checked separately
 * from probe failure, so a handler may relax requirements using existing evidence.
 * Device/effect/settings patches await startup integration and are rejected here.
 *
 * @param {object} [options] Configuration and host inputs.
 * @param {object} [options.configuration] Standard CjsLibrary configuration.
 * @param {object|null} [options.canvas=null] Presence allows graphics selection; never probed itself.
 * @param {Function} [options.probe] Per-backend detached evidence producer; defaults to disposable probes.
 * @param {Map|null} [options.cache=null] Caller-owned session cache; clear at shutdown or device loss.
 * @returns {Promise<{report: object, configuration: object}>} Selection and unpublished configuration.
 * @throws {Error} Selection failures carry report and per-candidate reasons. Handler errors propagate unchanged.
 */
export async function SelectBackend({ configuration = {}, canvas = null, probe = ProbeBackend, cache = null } = {})
{
    ValidateConfiguration(configuration);
    let staged = CopyConfiguration(configuration);
    const options = staged.backends ?? {};
    if ((options.webgpu?.device ?? null) !== null || (options.webgl2?.textureUnits ?? null) !== null)
        throw new Error("Device overrides require startup integration before backend selection.");
    const given = options.given ?? CjsBackendPreference;
    const request = options.request ?? null;
    const handler = options.decisionHandler ?? null;
    const gpuFree = canvas === null || request === Backend.GPU_FREE;
    if (!gpuFree && request !== null && !given.includes(request))
        throw new TypeError("Requested backend is not in backends.given.");
    const order = request === null || request === Backend.GPU_FREE ? CjsBackendPreference
        : [request, ...CjsBackendPreference.filter(name => name !== request)];
    const ranked = order.filter(name => given.includes(name));
    const report = { requested: request, suggested: gpuFree ? Backend.GPU_FREE : null,
        effective: null, committed: false, candidates: [] };
    if (gpuFree) report.candidates.push({ name: Backend.GPU_FREE, probeStatus: "available", rejected: null, error: null, evidence: null });
    for (const name of ranked)
    {
        const entry = { name, probeStatus: "not-reached", rejected: CjsBackendRejection.NOT_REACHED, error: null, evidence: null };
        report.candidates.push(entry);
        if (gpuFree || (report.suggested !== null && options.skipEarlyExit !== true)) continue;
        try
        {
            let evidence = null;
            const cached = options.cacheProbe !== false && cache !== null ? cache.get(probe)?.get(name) : null;
            if (cached) evidence = structuredClone(cached);
            else
            {
                evidence = await probe(name);
                if (options.cacheProbe !== false && cache !== null)
                {
                    if (!cache.has(probe)) cache.set(probe, new Map());
                    cache.get(probe).set(name, structuredClone(evidence));
                }
            }
            entry.evidence = structuredClone(evidence);
            entry.probeStatus = "available";
        }
        catch (error)
        {
            entry.probeStatus = error.code === "CJS_BACKEND_UNSUPPORTED" ? "unsupported" : "failed";
            entry.rejected = entry.probeStatus === "unsupported" ? CjsBackendRejection.UNSUPPORTED : CjsBackendRejection.UNPROVEN;
            entry.error = String(error.message ?? error);
            continue;
        }
        CheckRequirements(entry, options.require ?? {});
        if (entry.rejected === null && report.suggested === null) report.suggested = name;
    }

    let selected = report.suggested;
    if (handler !== null)
    {
        const decision = await handler({ report: structuredClone(report), configuration: CopyConfiguration(staged) });
        if (!decision || typeof decision !== "object" || !Object.values(Backend).includes(decision.backend))
            throw DecisionError("Backend handler must return { backend, configuration? }.", report);
        selected = decision.backend;
        if (Object.hasOwn(decision, "configuration"))
        {
            const patch = decision.configuration;
            ValidateConfiguration(patch);
            if (Object.hasOwn(patch, "settings") || Object.hasOwn(patch, "effects")
                || Object.keys(patch.backends ?? {}).some(key => key !== "require"))
                throw DecisionError("Handler device/settings/effect or selection-control changes require startup integration.", report);
            const copy = CopyConfiguration(patch);
            for (const [section, entries] of Object.entries(copy)) staged[section] = { ...staged[section], ...entries };
        }
    }

    // The handler cannot revive a failed/missing probe by relaxing requirements.
    for (const entry of report.candidates)
        if (entry.name !== Backend.GPU_FREE && entry.probeStatus === "available") CheckRequirements(entry, staged.backends?.require ?? {});
    if (selected === Backend.GPU_FREE)
    {
        if (!gpuFree) report.candidates.push({ name: Backend.GPU_FREE, probeStatus: "available", rejected: null, error: null, evidence: null });
    }
    else
    {
        const entry = report.candidates.find(candidate => candidate.name === selected);
        if (gpuFree || !entry || entry.probeStatus !== "available" || entry.rejected !== null)
            throw DecisionError("CjsLibrary found no backend it could select for the requested configuration.", report);
    }
    report.effective = selected;
    return { report, configuration: staged };
}

/** Re-evaluates requirements without changing the retained probe evidence. */
function CheckRequirements(entry, requirement)
{
    const evidence = entry.evidence;
    const enabled = entry.name === Backend.WEBGPU ? evidence.enabledFeatures : evidence.enabledExtensions;
    const unavailableFeatures = (requirement.features ?? []).filter(name => !enabled.includes(name));
    const unsatisfiedLimits = Object.entries(requirement.limits ?? {}).filter(([name, value]) =>
        !Object.hasOwn(evidence.limits, name) || evidence.limits[name] < value).map(([name, requested]) => ({ name, requested, supported: evidence.limits[name] ?? null }));
    entry.requirements = { unavailableFeatures, unsatisfiedLimits };
    entry.rejected = unavailableFeatures.length || unsatisfiedLimits.length ? CjsBackendRejection.REQUIREMENTS : null;
    entry.error = entry.rejected === null ? null : "Required support is absent from the probe evidence.";
}

/** Creates an exhaustion/decision failure without throwing away candidate reasons. */
function DecisionError(message, report)
{
    const error = new Error(message);
    error.code = "CJS_LIBRARY_BACKEND_UNAVAILABLE";
    error.report = structuredClone(report);
    error.candidates = error.report.candidates;
    return error;
}

/** Runs one stage-3 probe on disposable resources and returns no device handles. */
async function ProbeBackend(name)
{
    const report = await Tr2PlatformInfo.Detect(name === Backend.WEBGPU
        ? { webgl: false, prove: true } : { gpu: null, prove: true });
    const source = name === Backend.WEBGPU ? report.adapter : report.webgl;
    if (report.probeError) throw new Error(report.probeError);
    if (source === null || (name === Backend.WEBGL2 && !source.available))
    {
        const error = new Error(`${name} unavailable`);
        error.code = "CJS_BACKEND_UNSUPPORTED";
        throw error;
    }
    return {
        capabilities: structuredClone(report.GetCapabilities()),
        limits: { ...source.limits },
        enabledFeatures: name === Backend.WEBGPU ? [...source.enabledFeatures] : [],
        enabledExtensions: name === Backend.WEBGL2 ? [...source.enabledExtensions] : [],
        formatClaims: structuredClone(source.formatClaims),
        formatProofs: structuredClone(source.formatProofs)
    };
}
