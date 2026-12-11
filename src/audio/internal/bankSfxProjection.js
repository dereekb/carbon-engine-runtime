// CarbonEngineJS original. Pure projection of parsed bank facts, without bank
// lookup, acquisition, selection history or construction-session ownership.

/**
 * Selects local and hierarchy-only NodeBases up to the next playable parent.
 * @param {object[]} entries Exact ancestry entries in child-to-root order.
 * @param {Map|Set} playableNodes Playable identities in the execution graph.
 * @returns {object[]} Borrowed NodeBases in child-to-root order.
 */
export function sfxNodeBaseChain(entries, playableNodes)
{
    const chain = [];
    for (const { nodeBase, parentId } of entries)
    {
        chain.push(nodeBase);
        if (!parentId || playableNodes.has(parentId)) break;
    }
    return chain;
}

/**
 * Maps authored playlist order and optional random weights to plain edges.
 * @param {object} source Parsed Random/Sequence node.
 * @returns {object[]} New edges; child lowering and selection remain with callers.
 */
export function sfxContainerEdges(source)
{
    const playlist = source.playlist.length
        ? source.playlist
        : source.children.map(playId => ({ playId, weight: 1 }));
    const children = [];
    for (const item of playlist)
    {
        if (source.type === "random" && source.usingWeight && item.weight <= 0) continue;
        children.push({
            nodeId: item.playId,
            ...(source.type === "random" && source.usingWeight ? { weight: item.weight } : {}),
        });
    }
    return children;
}

/**
 * Projects a fully collected bank closure into the existing SFX interpreter.
 * Unknown processing is refused before selection; no encoded data is retained.
 * Nonzero ancestry must agree with traversal. Fully unparented children inherit
 * through their declared container edge; direct roots cannot skip a reachable parent.
 * Continuous Random/Sequence admits reset-on-post completion, fixed-delay, Trigger Rate or one-Sound Crossfade
 * playback with no nested Continuous child or loop/transition modulation.
 * @param {Map<number,object>} entries Typed entry, NodeBase and parsed node facts.
 * @param {Set<number>} playable IDs reachable through the selected Play roots.
 * @param {number[]} roots Ordered Play root IDs.
 * @param {Map<number,object>} [parameters] Authored STMG definitions collected by the post owner.
 * @returns {object} Plain normalized nodes keyed by HIRC identity.
 */
export function createBankSfxNodes(entries, playable, roots, parameters = new Map())
{
    const nodes = {};
    const nearestParents = new Map();
    // All authored alternatives qualify before any selector history is consumed.
    for (const id of playable)
    {
        const source = entries.get(id).node;
        if (!source?.continuous) continue;
        if (source.transitionMode === 1 || source.transitionMode === 2)
        {
            for (const child of source.children)
            {
                const fact = entries.get(child);
                if (fact.entry.type !== 2 || fact.base.loopCount === 0)
                    throw new Error(`Unsupported loaded bank Crossfade child ${child}`);
            }
        }
        const remaining = [...source.children], seen = new Set();
        while (remaining.length)
        {
            const child = remaining.pop();
            if (seen.has(child)) continue;
            seen.add(child);
            const node = entries.get(child).node;
            if (node?.continuous) throw new Error(`Nested loaded bank Continuous container ${id}`);
            remaining.push(...(node?.children ?? []), ...(node?.assignments?.flatMap(value => value.childIds) ?? []));
        }
    }
    for (const id of playable)
    {
        const { entry, node: source } = entries.get(id);
        const trace = [];
        const seen = new Set();
        let current = id;
        while (current)
        {
            if (seen.has(current)) throw new Error(`Loaded bank ancestry cycle ${current}`);
            seen.add(current);
            const fact = entries.get(current);
            if (!fact?.base) throw new Error(`Missing loaded bank NodeBase ${current}`);
            qualifyBase(current, fact.base, fact.entry.type);
            trace.push({id:current, nodeBase:fact.base, parentId:fact.base.directParentId});
            current = fact.base.directParentId;
        }
        const parent = trace.slice(1).find(value => playable.has(value.id));
        nearestParents.set(id, parent?.id);
        if (roots.includes(id) && parent)
            throw new Error(`Unsupported loaded bank playable ancestry ${id}`);
        let node;
        if (entry.type === 2)
        {
            if ((entry.pluginId & 0x0f) !== 1) throw new Error(`Unsupported loaded bank target ${id}`);
            const base = entries.get(id).base;
            const positioning = trace.find(value=>value.nodeBase.positioning.overrideParent)
                ?.nodeBase.positioning ?? trace[trace.length-1].nodeBase.positioning;
            node = {type:"sound", mediaId:String(entry.sourceId), spatial:positioning.listenerRelative,
                matchIds:trace.map(value=>String(value.id)),
                ...(base.loopCount === null ? {} : base.loopCount === 0 ? {loop:true} : {loop:false,playCount:base.loopCount})};
            const bus = trace.find(value=>value.nodeBase.overrideBusId)?.nodeBase.overrideBusId;
            if (bus) Object.assign(node,{outputBusId:String(bus),busPathIds:[String(bus)]});
        }
        else if (entry.type === 9)
        {
            node = createBankLayerNode(id, source, parameters);
        }
        else if (entry.type === 6)
        {
            node = createBankSwitchNode(id, source, nodes);
        }
        else
        {
            if (!source || source.restartBackward
                || (source.type !== "random" && source.type !== "sequence"))
                throw new Error(`Unsupported loaded bank container ${id}`);
            const children = sfxContainerEdges(source).map(edge=>({...edge,nodeId:String(edge.nodeId)}));
            if (!children.length) throw new Error(`Empty loaded bank container ${id}`);
            if (source.continuous && (!source.resetPlaylistEachPlay || source.loopModMin !== 0
                || source.loopModMax !== 0 || source.loopCount > 32767
                || ![0,1,2,3,5].includes(source.transitionMode)
                || (source.transitionMode !== 0 && (!Number.isFinite(source.transitionTime) || source.transitionTime < 0
                    || source.transitionTimeModMin !== 0 || source.transitionTimeModMax !== 0))))
                throw new Error(`Unsupported loaded bank Continuous container ${id}`);
            node = {type:source.type,scope:source.continuous?"object":source.global?"global":"object",children,
                ...(source.type === "random" ? {mode:source.randomMode===1?"shuffle":"random",avoidRepeat:source.avoidRepeatCount} : {}),
                ...(source.continuous ? {continuous:{loopCount:source.loopCount,
                    transition:source.transitionMode===1?"crossfade-amplitude":source.transitionMode===2?"crossfade-power":source.transitionMode===5?"trigger-rate":source.transitionMode===3?"delay":"disabled",resetPlaylistEachPlay:true,
                    ...(source.transitionMode!==0?{transitionMs:source.transitionTime}:{})}} : {})};
        }
        // Playable parents contribute during traversal; hierarchy-only parents
        // contribute here. Applying the entire ancestry to every leaf doubles it.
        for (const base of sfxNodeBaseChain(trace, playable).reverse())
        {
            for (const property of base.properties)
            {
                const field = {0:"gainDb",1:"pitchCents",2:"lowPass",3:"highPass",34:"initialDelayMs"}[property.id];
                if (field) node[field] = (node[field] ?? 0) + property.floatValue * (property.id===34?1000:1);
            }
        }
        nodes[String(id)] = node;
    }
    for (const id of playable)
    {
        const source = entries.get(id).node;
        const type = entries.get(id).entry.type;
        if (type !== 5 && type !== 6 && type !== 9) continue;
        const children = type === 6
            ? [...source.children, ...source.assignments.flatMap(value => value.childIds)]
            : source.children;
        for (const child of children)
        {
            if (nearestParents.get(child) !== id && entries.get(child).base.directParentId !== 0)
                throw new Error(`Unsupported loaded bank playable ancestry ${child}`);
        }
    }
    return nodes;
}

/**
 * Refuses NodeBase processing not realized by the bounded bank route.
 * @param {number} id HIRC identity for diagnostics.
 * @param {object} base Parsed NodeBase.
 * @param {number} type HIRC type.
 * @returns {void}
 */
function qualifyBase(id, base, type)
{
    const p = base.positioning;
    if (base.ranges.length || base.rtpcs.length || base.state.groups.length
        || base.fx.slots.length || base.metadata.slots.length || base.aux.hasAux
        || base.aux.reflectionsAuxBusId || base.attenuationId !== null || p.automation
        || p.positionType || p.pannerType || p.spatial?.flags
        || base.advanced.maxInstances || base.advanced.flags || base.advanced.hdrFlags
        || base.advanced.virtualQueueBehavior || base.advanced.belowThresholdBehavior
        || (type !== 2 && base.loopCount !== null)
        || base.properties.some(property=>![0,1,2,3,34,0x54].includes(property.id)
            || (property.id!==0x54&&!Number.isFinite(property.floatValue))))
        throw new Error(`Unsupported loaded bank node properties ${id}`);
}

/**
 * Preserves the original parentless direct-Sound scalar descriptor exactly.
 * Shared bank qualification runs first; these roots bypass selector clamps.
 * @param {object} base Its parsed local NodeBase.
 * @param {object} action Typed Play action.
 * @returns {object} Original static descriptor, including omission behavior.
 */
export function createDirectBankSoundDescriptor(base, action)
{
    const descriptor = {
        delayMs: action.delayTimeMs ?? 0,
        fadeInMs: action.transitionTimeMs ?? 0,
        fadeCurve: action.fadeCurve,
        spatial: base.positioning.listenerRelative,
    };
    if (base.loopCount !== null)
    {
        descriptor.loop = base.loopCount === 0;
        if (base.loopCount > 0) descriptor.playCount = base.loopCount;
    }
    for (const property of base.properties)
    {
        const value = property.floatValue;
        // Existing v150 NodeBase/property and descriptor units.
        if (property.id === 0) descriptor.gain = 10 ** (value / 20);
        else if (property.id === 1) descriptor.playbackRate = 2 ** (value / 1200);
        else if (property.id === 2) descriptor.lowPass = value;
        else if (property.id === 3) descriptor.highPass = value;
        else if (property.id === 34) descriptor.delayMs += value * 1000;
        else if (property.id !== 0x54) throw new Error(`Unsupported loaded bank sound property ${property.id}`);
    }
    return descriptor;
}

/**
 * Projects one step Switch into existing switch/parallel/silence node shapes.
 * Aggregate keys exist only in this post's nodes table and own no history.
 * @param {number} id Authored Switch identity.
 * @param {object} source Parsed Switch facts.
 * @param {object} nodes This projection's working nodes.
 * @returns {object} Normalized Switch or authored empty silence.
 */
function createBankSwitchNode(id, source, nodes)
{
    if (!source) throw new Error(`Invalid loaded bank switch ${id}`);
    if (source.groupType === 0 && source.groupId === 0 && source.defaultValueId === 0
        && !source.continuousValidation && !source.children.length && !source.assignments.length)
    {
        return { type: "silence" };
    }
    if (source.continuousValidation || source.parameters.some(parameter =>
        parameter.firstOnly || parameter.continuePlayback
        || parameter.fadeInMs !== 0 || parameter.fadeOutMs !== 0))
    {
        throw new Error(`Unsupported loaded bank step switch ${id}`);
    }
    if (!source.assignments.length) throw new Error(`Empty loaded bank switch ${id}`);

    const aggregate = (children, key) =>
    {
        if (children.length === 1) return { nodeId: String(children[0]) };
        nodes[key] = children.length
            ? { type: "parallel", children: children.map(child => ({ nodeId: String(child) })) }
            : { type: "silence" };
        return { nodeId: key };
    };
    const cases = {};
    let defaultChild;
    for (const [index, assignment] of source.assignments.entries())
    {
        const edge = aggregate(assignment.childIds, `switch:${id}:case:${index}`);
        cases[String(assignment.valueId)] = edge;
        if (assignment.valueId === source.defaultValueId) defaultChild = edge;
    }
    return {
        type: "switch",
        scope: source.groupType === 1 ? "state" : "switch",
        group: String(source.groupId),
        cases,
        default: defaultChild ?? aggregate([], `switch:${id}:default`),
    };
}

/**
 * Projects step Layer associations onto child edges, retaining authored defaults as data.
 * @param {number} id Authored Layer identity.
 * @param {object} source Plain parsed Layer facts.
 * @param {Map<number,object>} parameters Required authored STMG definitions.
 * @returns {object} Existing parallel/blend node with edge-local gain curves.
 */
function createBankLayerNode(id, source, parameters)
{
    if (!source || source.continuousValidation
        || source.layers.some(layer => layer.initialRtpcs.length || layer.controlType !== 0))
        throw new Error(`Unsupported loaded bank Layer ${id}`);
    const children = source.children.map(child => ({ nodeId: String(child) }));
    let curveCount = 0;
    for (const layer of source.layers)
    {
        for (const association of layer.associations)
        {
            const child = children.find(value => value.nodeId === String(association.childId));
            if (!child) throw new Error(`Invalid loaded bank Layer child ${association.childId}`);
            if (!association.points.length) continue;
            const parameter = parameters.get(layer.controlId);
            if (!parameter || !Number.isFinite(parameter.defaultValue)
                || parameter.rampType !== 0 || parameter.rampUp !== 0
                || parameter.rampDown !== 0 || parameter.builtInParameter !== 0)
                throw new Error(`Unsupported or missing loaded bank parameter ${layer.controlId}`);
            const points = association.points.map((point, index, all) =>
            {
                if (!Number.isFinite(point.from) || !Number.isFinite(point.to)
                    || point.to < 0 || point.to > 1
                    || !Number.isInteger(point.interpolation) || point.interpolation < 0 || point.interpolation > 9
                    || (index > 0 && all[index - 1].from > point.from))
                    throw new Error(`Invalid loaded bank Layer curve ${id}`);
                return { x: point.from, gain: point.to, interpolation: point.interpolation };
            });
            (child.gainCurves ??= []).push({rtpc:String(layer.controlId),scope:"object",
                defaultValue:parameter.defaultValue,points});
            curveCount++;
        }
    }
    return { type: curveCount ? "blend" : "parallel", children };
}
