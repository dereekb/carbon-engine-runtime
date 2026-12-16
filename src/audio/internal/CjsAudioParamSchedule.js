import { meta } from "#schema";

// CarbonEngineJS original (no Carbon counterpart).

const CURVE_SAMPLES = 65;

/**
 * Schedules AudioParam automation that a browser never refuses. A browser
 * refuses every event inside a value curve, and its clock moves while a script
 * runs, so a late curve starts and ends later than it was asked to.
 */
export class CjsAudioParamSchedule
{
    /**
     * Stops a parameter's automation and keeps its level.
     *
     * The whole timeline goes. `cancelAndHoldAtTime` only shortens the running
     * curve, and Chrome then refuses an event at the hold time when the curve's
     * start plus its new length rounds past it.
     * @param {AudioParam} param
     * @param {number} now The context's current time, or earlier.
     * @param {number} [value] The level at that time, when the caller knows it.
     */
    static holdAudioParam(param, now, value = param.value)
    {
        param.cancelScheduledValues(0);
        param.setValueAtTime(value, now);

        // A scheduled value reads back only after the next audio block, and the
        // next hold of the same frame reads it.
        param.value = value;
    }

    /**
     * Sets a parameter and follows one function of time through its boundaries.
     * @param {AudioParam} param
     * @param {BaseAudioContext} context
     * @param {number} now The context time the boundaries were read at.
     * @param {Array<number>} boundaries Later context times, in order.
     * @param {function(number): number} evaluate The level at one context time.
     */
    static scheduleAudioParam(param, context, now, boundaries, evaluate)
    {
        CjsAudioParamSchedule.holdAudioParam(param, now, evaluate(now));

        const values = CjsAudioParamSchedule._values;
        let curveStart = now;
        let segmentStart = now;

        for (const segmentEnd of boundaries)
        {
            const duration = segmentEnd - segmentStart;

            for (let index = 0; index < values.length; index++)
            {
                values[index] = evaluate(segmentStart + duration * index / (values.length - 1));
            }
            param.setValueCurveAtTime(values, curveStart, duration);

            // A late curve starts at the clock and keeps its duration.
            curveStart = Math.max(curveStart, context.currentTime) + duration;
            segmentStart = segmentEnd;
        }
    }

    /** One curve's samples; a browser copies them when the curve is scheduled. */
    static _values = new Float32Array(CURVE_SAMPLES);
}

meta.define("CjsAudioParamSchedule")(CjsAudioParamSchedule);
