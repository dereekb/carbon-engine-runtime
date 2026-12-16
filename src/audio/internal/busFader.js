import { evaluateBusRtpcGainDb } from "./busRtpc.js";
import { evaluateBusStateGainDb } from "./busState.js";
import { CjsAudioParamSchedule } from "./CjsAudioParamSchedule.js";

/** Schedules one physical Audio Bus fader from its static, RTPC, and State gain. */
export function scheduleSharedBusFader({
    param,
    busId,
    staticGainDb = 0,
    context,
    busRtpcs,
    readGlobalRtpc,
    readGlobalRtpcTransitionBoundaries,
    busStates,
    readGlobalStateWeights,
    readGlobalStateTransitionBoundaries,
} = {})
{
    if (!param) return;
    const id = String(busId);
    const now = context.currentTime;
    const evaluate = at => 10 ** ((
        (Number(staticGainDb) || 0)
        + evaluateBusRtpcGainDb(
            busRtpcs,
            [ id ],
            readGlobalRtpc,
            at,
        )
        + evaluateBusStateGainDb(
            busStates,
            [ id ],
            readGlobalStateWeights,
            at,
        )
    ) / 20);
    // A mixer without global readers has none to follow.
    const boundaries = [
        ...(readGlobalRtpcTransitionBoundaries === null
            ? []
            : readGlobalRtpcTransitionBoundaries(now)),
        ...(readGlobalStateTransitionBoundaries === null
            ? []
            : readGlobalStateTransitionBoundaries(now)),
    ].map(Number).filter(value => Number.isFinite(value) && value > now);
    const uniqueBoundaries = [ ...new Set(boundaries) ]
        .sort((left, right) => left - right);

    CjsAudioParamSchedule.scheduleAudioParam(param, context, now, uniqueBoundaries, evaluate);
}
