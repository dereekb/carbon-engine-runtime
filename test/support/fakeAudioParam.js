// An AudioParam that refuses the events Chrome refuses. Measured in Chrome 159:
// - An event inside a value curve is refused, its start included and its end not.
// - A curve is refused when it overlaps another curve, or when an event lies
//   strictly inside it.
// - A late event moves up to the clock, and a late curve keeps its duration, so
//   it ends later than it was asked to.
// - Assigning `value` is a set at the clock and reads back at once. Scheduled
//   events read back only after the clock has moved, when they have been rendered.

/**
 * Creates one fake parameter. `clock` returns the context's current time. Every
 * call is also recorded as it was made, in `sets`, `ramps`, `targets`, `curves`
 * and `cancellations`.
 */
export function FakeAudioParam(initial = 0, clock = () => 0)
{
    let assigned = initial;
    let assignedAt = 0;
    let events = [];

    const end = curve => curve.time + curve.duration;

    const refuse = (name, time, curve) =>
    {
        throw new DOMException(
            `${name} at ${time} overlaps setValueCurveAtTime(..., ${curve.time}, ${curve.duration})`,
            "NotSupportedError",
        );
    };

    const insert = event =>
    {
        const index = events.findIndex(other => other.time > event.time);

        events.splice(index === -1 ? events.length : index, 0, event);
    };

    const add = (name, time, fields) =>
    {
        const at = Math.max(time, clock());

        for (const other of events)
        {
            if (other.name === "curve" && at >= other.time && at < end(other)) refuse(name, at, other);
        }
        insert({ name, time: at, ...fields });
    };

    const param = {
        sets: [],
        ramps: [],
        targets: [],
        curves: [],
        cancellations: [],

        get value()
        {
            const now = clock();

            return now > assignedAt ? param.ValueAt(now) : assigned;
        },
        set value(next)
        {
            assignedAt = clock();
            add("set", assignedAt, { value: next });
            assigned = next;
        },

        setValueAtTime(next, time)
        {
            add("set", time, { value: next });
            param.sets.push([ next, time ]);
        },

        linearRampToValueAtTime(next, time)
        {
            add("ramp", time, { value: next });
            param.ramps.push([ next, time ]);
        },

        setTargetAtTime(next, time, timeConstant)
        {
            add("target", time, { value: next, timeConstant });
            param.targets.push([ next, time, timeConstant ]);
        },

        setValueCurveAtTime(values, time, duration)
        {
            const at = Math.max(time, clock());

            for (const other of events)
            {
                const overlaps = other.name === "curve"
                    ? at < end(other) && at + duration > other.time
                    : other.time > at && other.time < at + duration;

                if (overlaps) refuse("curve", at, other);
            }
            insert({ name: "curve", time: at, duration, values: Array.from(values) });
            param.curves.push([ Array.from(values), time, duration ]);
        },

        cancelScheduledValues(time)
        {
            events = events.filter(event => event.time < time
                && !(event.name === "curve" && time <= end(event)));
            param.cancellations.push(time);
        },

        /** Returns the level the scheduled events give at one time. */
        ValueAt(time)
        {
            let level = initial;
            let from = 0;

            for (let index = 0; index < events.length; index++)
            {
                const event = events[index];

                if (event.name === "ramp" && event.time > time)
                {
                    return level + (event.value - level) * (time - from) / (event.time - from);
                }
                if (event.time > time) break;
                if (event.name === "curve")
                {
                    const at = Math.min(time, end(event));
                    const position = (at - event.time) / event.duration * (event.values.length - 1);
                    const left = Math.min(Math.floor(position), event.values.length - 2);

                    level = event.values[left]
                        + (event.values[left + 1] - event.values[left]) * (position - left);
                }
                else if (event.name === "target")
                {
                    const next = index + 1 < events.length ? events[index + 1].time : Infinity;
                    const at = Math.min(time, next);

                    level = event.value
                        + (level - event.value) * Math.exp((event.time - at) / event.timeConstant);
                }
                else
                {
                    level = event.value;
                }
                from = event.name === "curve" ? Math.min(time, end(event)) : event.time;
            }
            return level;
        },
    };

    return param;
}
