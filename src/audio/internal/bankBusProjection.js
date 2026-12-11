import { normalizeBusGraphCatalog } from "./busGraph.js";
// CarbonEngineJS original: shared deterministic projection of parsed bank bus records.
// Acquisition, registration, graph lifetime and WebAudio realization remain with their owners.
import { CjsAudioLibraryBuilderUtils, BUS_RTPC_PROPERTIES, BUS_MAX_NUM_INSTANCES_RTPC_PROPERTY,
    SFX_ADDITIVE_ACCUMULATION, SFX_FILTER_ACCUMULATION } from "../library-builder/CjsAudioLibraryBuilderUtils.js";

const BUS_PITCH_STATE_PROPERTY = 1;
const BUS_LOW_PASS_STATE_PROPERTY = 2;
const BUS_HIGH_PASS_STATE_PROPERTY = 3;
const BUS_VOLUME_STATE_PROPERTY = 4;
const BUS_STATE_FIELDS = new Map([
    [ BUS_PITCH_STATE_PROPERTY, "pitchCents" ],
    [ BUS_LOW_PASS_STATE_PROPERTY, "lowPass" ],
    [ BUS_HIGH_PASS_STATE_PROPERTY, "highPass" ],
    [ BUS_VOLUME_STATE_PROPERTY, "gainDb" ],
]);

/**
 * Projects parsed Bus RTPC curves using supplied control names and defaults.
 * @param {Map<number,object>} buses Parsed buses.
 * @param {object} names Existing parameter-name/default tables.
 * @returns {object} Version-2 RTPC catalog.
 */
export function CreateBusRtpcCatalog(buses, names)
{
    const result = {};

    for (const [ rawBusId, bus ] of [ ...buses.entries() ]
        .sort(([ left ], [ right ]) => left - right))
    {
        const curves = (bus.rtpcs ?? [])
            .filter(rtpc => BUS_RTPC_PROPERTIES.has(
                Number(rtpc.parameterId),
            ))
            .map(rtpc => CreateBusRtpcCurve(
                rtpc,
                names,
                BUS_RTPC_PROPERTIES.get(Number(rtpc.parameterId)),
            ))
            .sort((left, right) => left.curveId - right.curveId);

        if (curves.length)
        {
            result[String(Number(rawBusId) >>> 0)] = curves;
        }
    }

    return {
        schemaVersion: 2,
        buses: result,
    };
}

function CreateBusRtpcCurve(rtpc, names, property)
{
    const label = property === "voice-volume"
        ? "Audio Bus Voice Volume"
        : "Audio Bus Volume";
    const curveId = CjsAudioLibraryBuilderUtils.normalizeWwiseUint32(
        rtpc.curveId,
        `${label} RTPC curve id`,
    );
    const controlId = CjsAudioLibraryBuilderUtils.normalizeWwiseUint32(
        rtpc.controlId,
        `${label} RTPC ${curveId} control id`,
    );
    const rtpcName = names.parameters.get(controlId);
    const defaultValue = names.parameterDefaults.get(controlId);

    if (Number(rtpc.controlType) !== 0)
    {
        throw new Error(
            `unsupported ${label} RTPC control type ${rtpc.controlType}`,
        );
    }
    if (Number(rtpc.accumulation) !== SFX_ADDITIVE_ACCUMULATION)
    {
        throw new Error(
            `unsupported ${label} RTPC accumulation ${rtpc.accumulation}`,
        );
    }
    if (Number(rtpc.scaling) !== 2)
    {
        throw new Error(
            `unsupported ${label} RTPC scaling ${rtpc.scaling}`,
        );
    }
    if (!rtpcName)
    {
        throw new Error(`unnamed ${label} game parameter ${controlId}`);
    }
    if (!Number.isFinite(defaultValue))
    {
        throw new Error(
            `missing ${label} game parameter default ${controlId}`,
        );
    }
    if (!rtpc.points?.length)
    {
        throw new Error(`empty ${label} RTPC curve ${curveId}`);
    }

    let previous = -Infinity;
    const points = rtpc.points.map((point, index) =>
    {
        const x = Number(point.from);
        const value = Number(point.to);
        const interpolation = Number(point.interpolation);

        if (!Number.isFinite(x) || !Number.isFinite(value))
        {
            throw new Error(`non-finite ${label} RTPC curve ${curveId}`);
        }
        if (value < -1 || value > 1)
        {
            throw new Error(
                `out-of-range ${label} RTPC curve ${curveId} point ${index}`,
            );
        }
        if (!Number.isSafeInteger(interpolation)
            || interpolation < 0
            || interpolation > 9)
        {
            throw new Error(
                `invalid ${label} RTPC interpolation ${curveId}`,
            );
        }
        if (x < previous)
        {
            throw new Error(`unsorted ${label} RTPC curve ${curveId}`);
        }
        previous = x;

        return { x, value, interpolation };
    });

    return {
        curveId,
        property,
        rtpc: String(rtpcName),
        defaultValue,
        scaling: 2,
        points,
    };
}

/**
 * Projects parsed Bus State properties with their authored transition timing.
 * @param {Map<number,object>} buses Parsed buses.
 * @param {object} names Existing State-name/timing tables.
 * @param {Set<string>} musicBusIds Buses with music synchronization requirements.
 * @returns {object} Version-2 State catalog.
 */
export function CreateBusStateCatalog(buses, names, musicBusIds)
{
    const result = {};
    const usedGroupIds = new Set();
    let usesFilters = false;

    for (const [ rawBusId, bus ] of [ ...buses.entries() ]
        .sort(([ left ], [ right ]) => left - right))
    {
        const definitions = new Map();

        for (const definition of bus.state?.properties ?? [])
        {
            const propertyId = Number(definition.propertyId);

            if (definitions.has(propertyId))
            {
                throw new Error(
                    `duplicate Audio Bus state property ${propertyId}`,
                );
            }
            definitions.set(propertyId, definition);
        }

        const groups = (bus.state?.groups ?? [])
            .map(group => CreateBusStateGroup(
                group,
                definitions,
                names,
                musicBusIds.has(String(Number(rawBusId) >>> 0)),
            ))
            .filter(Boolean)
            .sort((left, right) => Number(left.groupId) - Number(right.groupId));

        if (groups.length)
        {
            result[String(Number(rawBusId) >>> 0)] = groups;
            for (const group of groups)
            {
                usedGroupIds.add(group.groupId);
                usesFilters ||= group.states.some(state =>
                    state.lowPass !== undefined
                    || state.highPass !== undefined);
            }
        }
    }

    const stateTransitions = names.stateTransitions.filter(group =>
        usedGroupIds.has(String(group.groupId)));

    if (stateTransitions.length !== usedGroupIds.size)
    {
        throw new Error("Audio Bus State group is missing STMG transition data");
    }

    if (usesFilters && names.stateFilterBehavior !== 0)
    {
        throw new Error(
            `unsupported Audio Bus State filter behavior ${names.stateFilterBehavior}`,
        );
    }

    return {
        schemaVersion: 2,
        ...(usesFilters ? { filterBehavior: "additive" } : {}),
        stateTransitions,
        buses: result,
    };
}

function CreateBusStateGroup(group, definitions, names, musicRouted)
{
    const groupId = CjsAudioLibraryBuilderUtils.normalizeWwiseUint32(
        group.groupId,
        "Audio Bus state group id",
    );
    const syncType = Number(group.syncType);
    const namedGroup = names.groups.get(`state:${groupId}`);
    const states = [];
    const unsupportedValue = (group.states ?? [])
        .flatMap(state => state.values ?? [])
        .find(value => !BUS_STATE_FIELDS.has(Number(value.propertyId)));

    if (unsupportedValue)
    {
        throw new Error(
            `unsupported Audio Bus state property ${unsupportedValue.propertyId}`
            + ` in group ${groupId}`,
        );
    }
    const authoredStates = (group.states ?? []).filter(state =>
        (state.values ?? []).some(value =>
            BUS_STATE_FIELDS.has(Number(value.propertyId))));

    if (!authoredStates.length) return null;

    if (!Number.isSafeInteger(syncType) || syncType < 0 || syncType > 9)
    {
        throw new Error(`invalid Audio Bus state sync type ${syncType}`);
    }
    if (!namedGroup?.name)
    {
        throw new Error(`unnamed Audio Bus state group ${groupId}`);
    }
    const affectsMusic = authoredStates.some(state =>
        (state.values ?? []).some(value =>
            Number(value.propertyId) !== BUS_PITCH_STATE_PROPERTY));

    if (syncType !== 0 && musicRouted && affectsMusic)
    {
        throw new Error(
            `unsupported music-synchronized Audio Bus state group ${groupId}`,
        );
    }

    for (const state of authoredStates)
    {
        const values = (state.values ?? []).filter(value =>
            BUS_STATE_FIELDS.has(Number(value.propertyId)));

        if (!values.length) continue;

        const stateId = CjsAudioLibraryBuilderUtils.normalizeWwiseUint32(
            state.stateId,
            `Audio Bus state group ${groupId} state id`,
        );
        const stateName = namedGroup.values.get(stateId);

        if (!stateName)
        {
            throw new Error(
                `unnamed Audio Bus state ${stateId} in group ${groupId}`,
            );
        }
        const normalized = {
            stateId: String(stateId),
            state: stateName,
        };
        const seenProperties = new Set();

        for (const value of values)
        {
            const propertyId = Number(value.propertyId);
            const field = BUS_STATE_FIELDS.get(propertyId);
            const definition = definitions.get(propertyId);
            const filter = propertyId === BUS_LOW_PASS_STATE_PROPERTY
                || propertyId === BUS_HIGH_PASS_STATE_PROPERTY;
            const expectedAccumulation = filter
                ? SFX_FILTER_ACCUMULATION
                : SFX_ADDITIVE_ACCUMULATION;
            const expectedInDb = propertyId === BUS_VOLUME_STATE_PROPERTY;

            if (seenProperties.has(propertyId))
            {
                throw new Error(
                    `duplicate Audio Bus ${field} state value in group ${groupId}`,
                );
            }
            seenProperties.add(propertyId);
            if (!definition
                || Number(definition.accumulation) !== expectedAccumulation
                || definition.inDb !== expectedInDb)
            {
                throw new Error(
                    `unsupported Audio Bus ${field} state definition in group ${groupId}`,
                );
            }
            const number = Number(value.value);

            if (!Number.isFinite(number))
            {
                throw new Error(
                    `non-finite Audio Bus ${field} state ${stateId} in group ${groupId}`,
                );
            }
            normalized[field] = number;
        }
        states.push(normalized);
    }

    if (!states.length) return null;
    states.sort((left, right) => Number(left.stateId) - Number(right.stateId));

    return {
        groupId: String(groupId),
        group: namedGroup.name,
        syncType,
        effectiveSyncType: 0,
        states,
    };
}


/**
 * Projects one parsed bus with already projected auxiliary routing and effects.
 * @param {object} bus Parsed bus.
 * @param {object} aux Projected auxiliary routing.
 * @param {object[]} slots Projected effect slots.
 * @returns {object} Portable bus record.
 */
export function CreateBusRecord(bus, aux, slots)
{
    return {
    type: bus.type,
    ...(Number(bus.overrideBusId) >>> 0
        ? {
            parentBusId: String(
                Number(bus.overrideBusId) >>> 0,
            ),
        }
        : {}),
    channelConfig: { ...bus.channelConfig },
    properties: [ ...(bus.properties ?? []) ]
        .map(property => ({
            id: Number(property.id),
            rawValue: Number(property.rawValue) >>> 0,
        }))
        .sort((left, right) => left.id - right.id),
    positioning: {
        flags: Number(bus.positioning?.flags) || 0,
        overrideParent: Boolean(
            bus.positioning?.overrideParent,
        ),
        listenerRelative: Boolean(
            bus.positioning?.listenerRelative,
        ),
        pannerType: Number(bus.positioning?.pannerType) || 0,
        positionType: Number(bus.positioning?.positionType) || 0,
    },
    hdr: {
        flags: Number(bus.hdr?.flags) || 0,
        enabled: Boolean(bus.hdr?.enabled),
        exponentialRelease: Boolean(
            bus.hdr?.exponentialRelease,
        ),
    },
    auxFlags: Number(bus.aux?.flags) || 0,
    bypassAllEffects: Boolean(bus.fx?.bypassAll),
    ...(bus.busVolume === null || bus.busVolume === undefined
        ? {}
        : { busVolumeDb: Number(bus.busVolume) }),
    ...(bus.makeUpGain === null || bus.makeUpGain === undefined
        ? {}
        : { makeUpGainDb: Number(bus.makeUpGain) }),
    ...(bus.outputBusVolume === null
        || bus.outputBusVolume === undefined
        ? {}
        : { outputBusVolumeDb: Number(bus.outputBusVolume) }),
    ...aux,
    effects: slots,
    requiresProcessing: CreateBusProcessingReasons(
        bus,
        aux,
        slots,
    ),
};
}

/** Classifies the authored processing required by one bus. */
function CreateBusProcessingReasons(bus, aux, slots)
{
    const reasons = [];

    if (bus.type === "auxiliary-bus") reasons.push("auxiliary-bus");
    if (aux.userAuxSends?.length || aux.reflectionsAuxSend)
    {
        reasons.push("aux-sends");
    }
    if (aux.userAuxSends?.some(send => send.dynamic)
        || aux.reflectionsAuxSend?.dynamic)
    {
        reasons.push("dynamic-aux");
    }
    if (!bus.fx?.bypassAll && slots.some(slot => !slot.bypass))
    {
        reasons.push("effects");
    }
    if (bus.positioning?.listenerRelative) reasons.push("positioning");
    if (bus.hdr?.enabled) reasons.push("hdr");
    if (bus.rtpcs?.length)
    {
        const parameterIds = bus.rtpcs.map(rtpc =>
            Number(rtpc.parameterId));

        if (parameterIds.some(id => BUS_RTPC_PROPERTIES.has(id)))
        {
            reasons.push("rtpc");
        }
        if (parameterIds.includes(BUS_MAX_NUM_INSTANCES_RTPC_PROPERTY))
        {
            reasons.push("voice-limits");
        }
        if (parameterIds.some(id =>
            !BUS_RTPC_PROPERTIES.has(id)
                && id !== BUS_MAX_NUM_INSTANCES_RTPC_PROPERTY))
        {
            reasons.push("unsupported-rtpc");
        }
    }
    if (bus.state?.properties?.length || bus.state?.groups?.length)
    {
        reasons.push("state");
    }
    if (bus.ducks?.length) reasons.push("ducking");

    return reasons.sort();
}

/**
 * Projects only authored auxiliary routing fields.
 * @param {object} value Parsed bus or node.
 * @param {string} label Diagnostic label.
 * @returns {object} Authored auxiliary routing.
 */
export function CreateAuthoredAuxRouting(value, label)
{
    const root = (Number(value.overrideBusId) >>> 0) === 0;
    const result = {
        ...(value.aux?.overrideUserAux || root
            ? { userAuxSends: CjsAudioLibraryBuilderUtils.createAuxSends(value, label) }
            : {}),
        ...(value.aux?.overrideReflectionsAux || root
            ? {
                reflectionsAuxSend: CjsAudioLibraryBuilderUtils.createReflectionsAuxSend(value, label),
            }
            : {}),
    };

    return result;
}

/**
 * Projects the supported root buses without acquiring or retaining resources.
 * @param {Map<number,object>} buses Referenced parsed root buses.
 * @param {object} settings Required plain STMG control definitions.
 * @param {Array<[string,string]>} soundRoutes Initial Sound IDs and output bus IDs.
 * @param {Array<[string,string]>} [musicRoutes] Initial Track IDs and output bus IDs.
 * @returns {object} Validated topology and global-control catalogs.
 */
export function createBankBusProjection(buses, settings, soundRoutes, musicRoutes = [])
{
    const names = {
        parameters: new Map(),
        parameterDefaults: new Map(),
        groups: new Map(),
        stateTransitions: [],
        stateFilterBehavior: 0,
    };
    for (const parameter of settings.rtpcParameters)
    {
        names.parameters.set(parameter.id,String(parameter.id));
        names.parameterDefaults.set(parameter.id,parameter.defaultValue);
    }
    for (const group of settings.stateGroups)
    {
        names.stateTransitions.push({groupId:String(group.id),group:String(group.id),
            defaultTransitionMs:group.defaultTransitionTimeMs,
            transitions:group.transitions.map(row=>({fromId:String(row.fromId),toId:String(row.toId),transitionMs:row.transitionTimeMs}))});
    }
    const graph = {
        schemaVersion: 1,
        buses: {},
        effects: {},
        routes: [],
        sfxRoutes: {},
        musicRoutes: {},
    };
    for (const [ id, bus ] of [ ...buses ].sort(([a], [b]) => a - b))
    {
        // This first loaded-bank route deliberately rejects processing it cannot realize.
        const position = bus.positioning;
        if (bus.type!=="audio-bus" || bus.overrideBusId!==0 || bus.fx.slots.length
            || bus.metadata.slots.length || bus.ducks.length || bus.policy.flags || bus.policy.maxInstances
            || bus.channelConfig.raw!==0 || bus.hdr.enabled
            || bus.hdr.flags!==(bus.hdr.exponentialRelease?2:0)
            || position.flags!==(position.overrideParent?1:0) || position.listenerRelative
            || position.pannerType!==0 || position.positionType!==0 || position.automation
            || bus.aux.auxIds.some(value=>value!==0) || bus.aux.reflectionsAuxBusId!==0
            || bus.rtpcs.some(curve=>curve.parameterId!==4)
            || bus.state.groups.some(group=>group.syncType!==0
                || group.states.some(state=>state.values.some(value=>value.propertyId!==4))))
        {
            throw new Error(`Unsupported loaded bank bus ${id}`);
        }
        for (const curve of bus.rtpcs)
        {
            const parameter = settings.rtpcParameters.find(value => value.id === curve.controlId);
            if (!parameter || parameter.rampType!==0 || parameter.rampUp!==0
                || parameter.rampDown!==0 || parameter.builtInParameter!==0)
            {
                throw new Error(`Unsupported or missing loaded bank parameter ${curve.controlId}`);
            }
        }
        for (const group of bus.state.groups)
        {
            names.groups.set(`state:${group.groupId}`,{name:String(group.groupId),
                values:new Map(group.states.map(state=>[state.stateId,String(state.stateId)]))});
        }
        graph.buses[id] = CreateBusRecord(
            bus,
            CreateAuthoredAuxRouting(bus, `Audio Bus ${id}`),
            [],
        );
        graph.routes.push({outputBusId:String(id),busPathIds:[String(id)],
            ...(bus.busVolume===null?{}:{authoredBusVolumeDb:bus.busVolume}),
            ...(bus.makeUpGain===null?{}:{authoredBusMakeUpGainDb:bus.makeUpGain}),
            ...(bus.outputBusVolume===null?{}:{authoredOutputBusVolumeDb:bus.outputBusVolume})});
    }
    for (const [ soundID, busID ] of soundRoutes)
    {
        graph.sfxRoutes[soundID] = graph.routes.findIndex(route => route.outputBusId === busID);
    }
    for (const [ trackID, busID ] of musicRoutes)
    {
        graph.musicRoutes[trackID] = graph.routes.findIndex(route => route.outputBusId === busID);
    }
    const normalized = normalizeBusGraphCatalog(graph);
    const rtpcs = CreateBusRtpcCatalog(buses, names);
    const states = CreateBusStateCatalog(buses, names, new Set(musicRoutes.map(([, busID]) => String(busID))));
    for (const [ id, bus ] of Object.entries(normalized.buses))
    {
        if ((bus.requiresProcessing.includes("rtpc") && !rtpcs.buses[id])
            || (bus.requiresProcessing.includes("state") && !states.buses[id]))
        {
            throw new Error(`Audio Bus ${id} distributed control catalog is incomplete`);
        }
    }
    return { graph: normalized, rtpcs, states };
}

/**
 * Converts parsed STMG timing without inventing an initial State value.
 * @param {object} settings Parsed STMG settings.
 * @returns {object[]} Default and directed transition durations.
 */
export function bankStateTransitions(settings)
{
    return settings.stateGroups.map(group=>({groupId:String(group.id),
        defaultTransitionMs:group.defaultTransitionTimeMs,
        transitions:group.transitions.map(row=>({fromId:String(row.fromId),toId:String(row.toId),transitionMs:row.transitionTimeMs}))}));
}
