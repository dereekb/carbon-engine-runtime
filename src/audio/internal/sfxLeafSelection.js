// CarbonEngineJS original: stateless construction of one physical SFX leaf.
// Sampling, graph state and live pitch evaluation remain in CjsSfxEngine.

/**
 * Builds one sound or timed-silence record from already resolved selection facts.
 * No input is mutated. Descriptor objects remain borrowed; accumulated arrays
 * keep the interpreter's existing copy behavior.
 * @param {object} node Authored sound or timed-silence node.
 * @param {string|number} nodeID Traversed edge identity.
 * @param {object} terms Accumulated authored terms and sampled timing.
 * @param {object} facts Resolved curves, matching identities and stage flags.
 * @returns {object} Physical selection before authored pitch registration.
 */
export function createSfxLeafSelection(node, nodeID, terms, {
    rtpcCurves,
    stateProperties,
    dynamicPitch,
    matchIds,
    hasLowPass,
    hasHighPass,
    initialDelayMs,
    busVoiceVolumeActionControlled,
})
{
    return {
        ...(node.type === "sound"
            ? { mediaID: String(node.mediaId) }
            : {
                silenceDurationMs: Number(node.durationMs),
            }),
        busRouteNodeId: String(nodeID),
        matchIds,
        ...(node.outputBusId === undefined
            ? {}
            : {
                busPathIds: node.busPathIds.map(String),
                ...(busVoiceVolumeActionControlled
                    ? { busVoiceVolumeActionControlled: true }
                    : {}),
                ...(node.authoredBusVolumeDb === undefined
                    ? {}
                    : {
                        authoredBusVolumeDb: Number(
                            node.authoredBusVolumeDb,
                        ),
                    }),
                ...(node.authoredBusMakeUpGainDb === undefined
                    ? {}
                    : {
                        authoredBusMakeUpGainDb: Number(
                            node.authoredBusMakeUpGainDb,
                        ),
                    }),
                ...(node.authoredOutputBusVolumeDb === undefined
                    ? {}
                    : {
                        authoredOutputBusVolumeDb: Number(
                            node.authoredOutputBusVolumeDb,
                        ),
                    }),
            }),
        loop: node.type === "timed-silence" ? false : node.loop,
        ...(node.playCount === undefined
            ? {}
            : { playCount: node.playCount }),
        ...(node.spatial === undefined
            ? {}
            : { spatial: node.spatial }),
        ...(node.dryVolumeCurve === undefined
            ? {}
            : { dryVolumeCurve: node.dryVolumeCurve }),
        ...(node.sourceEffects === undefined
            ? {}
            : { sourceEffects: node.sourceEffects }),
        ...(node.voiceLimit === undefined
            ? {}
            : { voiceLimit: node.voiceLimit }),
        gainDb: terms.gainDb,
        gainCurves: [ ...terms.gainCurves ],
        ...(rtpcCurves.length ? { rtpcCurves } : {}),
        ...(stateProperties.length ? { stateProperties } : {}),
        ...(dynamicPitch
            ? {
                authoredPlaybackRate: node.playbackRate ?? 1,
                pitchCents: terms.pitchCents,
            }
            : {}),
        ...(hasLowPass ? { lowPass: terms.lowPass } : {}),
        ...(hasHighPass ? { highPass: terms.highPass } : {}),
        ...(terms.delayMs + initialDelayMs > 0
            ? {
                delayMs: terms.delayMs + initialDelayMs,
            }
            : {}),
        ...(terms.fadeInMs > 0
            ? {
                fadeInMs: terms.fadeInMs,
                fadeCurve: terms.fadeCurve,
            }
            : {}),
    };
}
