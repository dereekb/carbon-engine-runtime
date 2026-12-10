import test from "node:test";
import assert from "node:assert/strict";
import { CjsWebAudioSoundEngine } from "../../../npm/dist/audio/CjsWebAudioSoundEngine.js";

function Param(log, hold, curves)
{
    let value = 0;
    const param = {
        get value()
        {
            return value;
        },
        set value(next)
        {
            value = next;
            log.push([ "value", next ]);
        },
        cancelScheduledValues(time)
        {
            log.push([ "cancel", time ]);
        },
        setValueAtTime(next, time)
        {
            log.push([ "set", next, time ]);
        },
        linearRampToValueAtTime(next, time)
        {
            log.push([ "ramp", next, time ]);
        },
    };
    if (hold)
    {
        param.cancelAndHoldAtTime = time => log.push([ "hold", time ]);
    }
    if (curves)
    {
        param.setValueCurveAtTime = (values, start, duration) =>
        {
            assert.ok(values instanceof Float32Array);
            log.push([ "curve", Array.from(values), start, duration ]);
        };
    }
    return param;
}

function Harness(lane, param, reads)
{
    const backend = new CjsWebAudioSoundEngine({ busRtpcs: {
        schemaVersion: 2,
        buses: { bus: [ {
            property: "voice-volume", rtpc: "level", defaultValue: 0,
            points: [ { x: 0, value: 0, interpolation: 4 }, { x: 10, value: -0.5, interpolation: 4 } ],
        } ] },
    } });
    backend._context = { currentTime: 2 };
    backend._ReadRtpcValue = (scope, name, objectID, time) =>
    {
        reads.push([ scope, name, objectID, time ]);
        return time;
    };
    const voice = {
        busPathIds: [ "bus", "second", "bus", "missing" ],
        busVoiceGain: { gain: param },
        busVoiceActionGain: { gain: param },
        controlTransitionBoundaries: [ 5, 3, 4, 3, 2, 1, NaN, Infinity ],
        busVoiceVolumeStates: new Map([
            [ "bus", { startTime: 1, duration: 4, fromDb: 0, toDb: -12, curve: 4 } ],
            [ "second", { startTime: 3, duration: 1, fromDb: 0, toDb: 6, curve: 4 } ],
        ]),
    };
    return {
        backend, voice,
        run: () => lane === "rtpc"
            ? backend._ApplyVoiceBusRtpcGain(voice)
            : backend._ApplyVoiceBusActionGain(voice),
    };
}

function Gain(lane, time)
{
    if (lane === "rtpc") return 1 - time / 20;
    const first = 1 + (10 ** (-12 / 20) - 1) * Math.max(0, Math.min(1, (time - 1) / 4));
    const second = 1 + (10 ** (6 / 20) - 1) * Math.max(0, Math.min(1, time - 3));
    return first * second;
}

function Near(actual, expected)
{
    assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
}

for (const lane of [ "rtpc", "action" ])
{
    for (const hold of [ false, true ])
    {
        for (const curves of [ false, true ])
        {
            test(`${lane} gain preserves ordered cancellation, anchor and segmented ${curves ? "samples" : "ramps"} with hold=${hold}`, () =>
            {
                const log = [];
                const reads = [];
                const h = Harness(lane, Param(log, hold, curves), reads);
                h.run();
                assert.deepEqual(log[0], [ hold ? "hold" : "cancel", hold ? 2 : 0 ]);
                assert.equal(log[1][0], "set");
                assert.equal(log[1][2], 2);
                Near(log[1][1], Gain(lane, 2));
                assert.equal(log[2][0], "value");
                Near(log[2][1], Gain(lane, 2));
                assert.equal(log.length, 6);
                const expectedTimes = [ 2 ];
                for (let segment = 0; segment < 3; segment++)
                {
                    const start = 2 + segment;
                    const event = log[segment + 3];
                    if (curves)
                    {
                        assert.equal(event[0], "curve");
                        assert.equal(event[2], start);
                        assert.equal(event[3], 1);
                        assert.equal(event[1].length, 65);
                        for (let sample = 0; sample < 65; sample++)
                        {
                            const time = start + sample / 64;
                            expectedTimes.push(time);
                            Near(event[1][sample], Math.fround(Gain(lane, time)));
                        }
                    }
                    else
                    {
                        assert.equal(event[0], "ramp");
                        assert.equal(event[2], start + 1);
                        Near(event[1], Gain(lane, start + 1));
                        expectedTimes.push(start + 1);
                    }
                }
                if (lane === "rtpc")
                {
                    assert.deepEqual(reads, expectedTimes.map(time => [ "global", "level", undefined, time ]));
                }
                else
                    assert.deepEqual(reads, []);
            });
        }
    }

    test(`${lane} gain with no future boundaries only anchors the current value`, () =>
    {
        const log = [];
        const h = Harness(lane, Param(log, true, true), []);
        h.voice.controlTransitionBoundaries = [ 0, 2, NaN ];
        h.voice.busVoiceVolumeStates.clear();
        h.run();
        assert.deepEqual(log.map(entry => entry[0]), [ "hold", "set", "value" ]);
        Near(log[1][1], lane === "rtpc" ? 0.9 : 1);
    });

    test(`${lane} gain does not schedule later segments after an AudioParam failure`, () =>
    {
        const log = [];
        const param = Param(log, true, true);
        const failure = new Error("rejected curve");
        param.setValueCurveAtTime = (values, start, duration) =>
        {
            log.push([ "rejected", values.length, start, duration ]);
            throw failure;
        };
        const h = Harness(lane, param, []);
        assert.throws(h.run, error => error === failure);
        assert.deepEqual(log.map(entry => entry[0]), [ "hold", "set", "value", "rejected" ]);
        assert.deepEqual(log[3], [ "rejected", 65, 2, 1 ]);
    });
}
