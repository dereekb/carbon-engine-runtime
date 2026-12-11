// CarbonEngineJS original: descriptor projection for resolved SFX selections.
// This module performs no acquisition, program resolution or lifetime management.

/**
 * Forms voice descriptors from aligned selections and loaded buffers.
 * Evaluator closures retain the original engine, selection and control references.
 * @param {object[]} selections Resolved playable selections in authored order.
 * @param {Array<AudioBuffer|null|undefined>} buffers Corresponding media results.
 * @param {CjsSfxEngine} engine Owner of gain, pitch, filter and effect evaluation.
 * @param {ICjsSfxControls} controls Live controls forwarded to the evaluators.
 * @param {boolean} eventSpatial Default spatial flag for this event.
 * @returns {object[]} Descriptors for selections with loaded buffers.
 */
export function buildSfxVoiceDescriptors(selections, buffers, engine, controls, eventSpatial)
{
    return selections.flatMap((selection, index) =>
        buffers[index]
            ? [ {
                buffer: buffers[index],
                ...(selection.silenceDurationMs === undefined
                    ? {}
                    : {
                        silenceDurationSeconds:
                            selection.silenceDurationMs / 1000,
                    }),
                loop: selection.loop,
                ...(selection.playCount === undefined
                    ? {}
                    : { playCount: selection.playCount }),
                playbackRate: selection.playbackRate,
                programSlotId: selection.programSlotId
                    ?? `${selection.actionIndex}:${selection.leafIndex}`,
                ...(selection.programBatchId === undefined
                    ? {}
                    : {
                        programBatchId:
                            selection.programBatchId,
                    }),
                actionIndex: selection.actionIndex,
                leafIndex: selection.leafIndex,
                busRouteNodeId: selection.busRouteNodeId,
                matchIds: selection.matchIds,
                busPathIds: selection.busPathIds,
                busVoiceVolumeActionControlled:
                    selection.busVoiceVolumeActionControlled,
                sourceEffects: selection.sourceEffects,
                ...(selection.sourceEffects?.some(effect =>
                    effect.rtpcCurves?.length
                    || effect.driveRtpcCurve)
                    ? {
                        getSourceEffectRtpc: (
                            curve,
                            at = undefined,
                            readControl = false,
                        ) => engine.EvaluateSourceEffectRTPC(
                            curve,
                            controls,
                            at,
                            readControl,
                        ),
                    }
                    : {}),
                authoredBusVolumeDb:
                    selection.authoredBusVolumeDb,
                authoredBusMakeUpGainDb:
                    selection.authoredBusMakeUpGainDb,
                authoredOutputBusVolumeDb:
                    selection.authoredOutputBusVolumeDb,
                voiceLimitReservationId:
                    selection.voiceLimitReservationId,
                getPlaybackRate: (at = undefined) =>
                    engine.EvaluatePlaybackRate(
                        selection,
                        controls,
                        undefined,
                        at,
                    ),
                getPlaybackRateAtVoicePitchCents: (
                    value,
                    at = undefined,
                ) =>
                    engine.EvaluatePlaybackRate(
                        selection,
                        controls,
                        value,
                        at,
                    ),
                spatial: selection.spatial ?? eventSpatial,
                ...(selection.dryVolumeCurve === undefined
                    ? {}
                    : {
                        dryVolumeCurve:
                            selection.dryVolumeCurve,
                    }),
                ...(selection.delayMs === undefined
                    ? {}
                    : { delayMs: selection.delayMs }),
                ...(selection.fadeInMs === undefined
                    ? {}
                    : {
                        fadeInMs: selection.fadeInMs,
                        fadeCurve: selection.fadeCurve,
                    }),
                ...(selection.switchFadeInMs === undefined
                    ? {}
                    : {
                        switchFadeInMs:
                            selection.switchFadeInMs,
                    }),
                getGain: (at = undefined) => engine.EvaluateGain(
                    selection,
                    controls,
                    undefined,
                    at,
                ),
                getGainAtVoiceVolumeDb: (
                    voiceVolumeDb,
                    at = undefined,
                ) =>
                    engine.EvaluateGain(
                        selection,
                        controls,
                        voiceVolumeDb,
                        at,
                    ),
                ...(selection.lowPass === undefined
                    ? {}
                    : {
                        getLowPass: (at = undefined) =>
                            engine.EvaluateLowPass(
                                selection,
                                controls,
                                at,
                            ),
                        getLowPassAtAdditionalPercent: (
                            additionalPercent = 0,
                            at = undefined,
                        ) =>
                            engine.EvaluateLowPass(
                                selection,
                                controls,
                                at,
                                additionalPercent,
                            ),
                    }),
                ...(selection.highPass === undefined
                    ? {}
                    : {
                        getHighPass: (at = undefined) =>
                            engine.EvaluateHighPass(
                                selection,
                                controls,
                                at,
                            ),
                        getHighPassAtAdditionalPercent: (
                            additionalPercent = 0,
                            at = undefined,
                        ) =>
                            engine.EvaluateHighPass(
                                selection,
                                controls,
                                at,
                                additionalPercent,
                            ),
                    }),
            } ]
            : []);
}
