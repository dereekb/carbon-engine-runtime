import { CjsAudioParamSchedule } from "./CjsAudioParamSchedule.js";

/** Schedules one route leg's complete Bus-Volume duck contribution. */
export function scheduleSharedBusDuckGain({
    param,
    busPathIds,
    context,
    busDuckingController,
} = {})
{
    if (!param) return;
    const path = (busPathIds ?? []).map(String);
    const now = context.currentTime;
    const evaluate = at => 10 ** (
        busDuckingController.EvaluateGainDb(path, at, "bus-volume") / 20
    );
    const boundaries = busDuckingController.TransitionBoundaries(
        path,
        now,
        "bus-volume",
    );

    CjsAudioParamSchedule.scheduleAudioParam(param, context, now, boundaries, evaluate);
}
