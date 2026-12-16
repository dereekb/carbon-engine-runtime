import { evaluateBusStateProperties } from "./busState.js";
import { wwiseFilterPercentToHz } from "./wwiseFilter.js";
import { CjsAudioParamSchedule } from "./CjsAudioParamSchedule.js";

/** Schedules one complete Audio Bus ancestry's additive State LPF or HPF. */
export function scheduleSharedBusFilter({
    node,
    busPathIds,
    property,
    highPass = false,
    context,
    busStates,
    readGlobalStateWeights,
    readGlobalStateTransitionBoundaries,
} = {})
{
    if (!node) return;
    const now = context.currentTime;
    const evaluate = at => wwiseFilterPercentToHz(
        evaluateBusStateProperties(
            busStates,
            busPathIds,
            readGlobalStateWeights,
            at,
        )[property],
        highPass,
    );
    const boundaries = typeof readGlobalStateTransitionBoundaries === "function"
        ? [ ...new Set(readGlobalStateTransitionBoundaries(now)) ]
            .map(Number)
            .filter(value => Number.isFinite(value) && value > now)
            .sort((left, right) => left - right)
        : [];

    CjsAudioParamSchedule.scheduleAudioParam(node.frequency, context, now, boundaries, evaluate);
}
