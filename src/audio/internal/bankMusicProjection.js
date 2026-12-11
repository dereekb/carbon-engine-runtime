// CarbonEngineJS original: plain qualification for the first bank music subset.
// Registration, resource acquisition, scheduling and graph lifetime belong to callers.

/**
 * Projects one same-bank Segment and normal Tracks for the existing music owner.
 * @adapted The browser bank subset rejects processing not represented by its clip scheduler.
 * @param {string} eventName Existing event name.
 * @param {object} segment Parsed Music Segment.
 * @param {Map<number,object>} tracks Same-bank parsed Tracks keyed by HIRC ID.
 * @returns {{graph:object,mediaIDs:Set<number>,trackRoutes:Array<[string,string]>}} Plain graph and qualification inputs.
 */
export function createBankMusicProjection(eventName, segment, tracks)
{
    if (segment.type !== "music-segment" || segment.flags !== 0
        || segment.nodeBase.directParentId !== 0 || segment.stingers.length)
    {
        throw new Error(`Unsupported loaded bank music segment ${segment.id}`);
    }
    QualifyNodeBase(segment.id, segment.nodeBase);
    const nodes = {};
    const mediaIDs = new Set();
    const trackRoutes = [];
    const { nodeBase: segmentBase, bank: segmentBank, ...segmentNode } = segment;
    nodes[segment.id] = segmentNode;
    for (const id of segment.children)
    {
        const track = tracks.get(id);
        if (!track || track.type !== "music-track" || track.trackType !== 0
            || track.flags !== 0 || track.automationCount !== 0 || track.switchParams !== null
            || (track.nodeBase.directParentId !== 0 && track.nodeBase.directParentId !== segment.id))
        {
            throw new Error(`Unsupported loaded bank music track ${id}`);
        }
        QualifyNodeBase(id, track.nodeBase);
        const sourceIDs = new Set();
        for (const source of track.sources)
        {
            if ((source.pluginId & 0x0f) !== 1 || source.sourceBits !== 0
                || sourceIDs.has(source.sourceId))
            {
                throw new Error(`Unsupported loaded bank music source ${source.sourceId}`);
            }
            sourceIDs.add(source.sourceId);
        }
        for (const clip of track.clips)
        {
            if (clip.eventId !== 0 || !sourceIDs.has(clip.sourceId)
                || ![clip.playAt, clip.beginTrimOffset, clip.endTrimOffset, clip.srcDuration].every(Number.isFinite)
                || clip.srcDuration < 0 || clip.trackId !== 0)
            {
                throw new Error(`Unsupported loaded bank music clip ${id}`);
            }
            mediaIDs.add(clip.sourceId);
        }
        const busID = track.nodeBase.overrideBusId || segmentBase.overrideBusId;
        if (!busID) throw new Error(`Missing loaded bank music output bus ${id}`);
        const { nodeBase, bank, ...trackNode } = track;
        nodes[id] = { ...trackNode, busPathIds: [String(busID)] };
        trackRoutes.push([String(id), String(busID)]);
    }
    return {
        graph: { nodes, eventTargets: { [eventName]: [segment.id] } },
        mediaIDs,
        trackRoutes,
    };
}

/**
 * Refuses non-routing NodeBase processing absent from this first music subset.
 * @param {number} id HIRC ID.
 * @param {object} base Parsed NodeBase.
 * @returns {void}
 */
function QualifyNodeBase(id, base)
{
    const p = base.positioning;
    if (base.properties.length || base.ranges.length || base.rtpcs.length || base.state.groups.length
        || base.fx.slots.length || base.metadata.slots.length || base.aux.hasAux
        || base.aux.reflectionsAuxBusId || base.attenuationId !== null || p.automation
        || p.positionType || p.pannerType || p.listenerRelative || p.spatial?.flags
        || base.advanced.maxInstances || base.advanced.flags || base.advanced.hdrFlags
        || base.advanced.virtualQueueBehavior || base.advanced.belowThresholdBehavior
        || base.loopCount !== null)
    {
        throw new Error(`Unsupported loaded bank music NodeBase ${id}`);
    }
}
