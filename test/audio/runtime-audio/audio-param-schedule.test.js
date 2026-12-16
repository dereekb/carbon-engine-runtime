import assert from "node:assert/strict";
import test from "node:test";
import { CjsAudioParamSchedule } from "../../../npm/dist/audio/internal/CjsAudioParamSchedule.js";
import { CjsMusicEngineScheduledSegment } from "../../../npm/dist/audio/internal/CjsMusicEngineScheduledSegment.js";
import { FakeAudioParam } from "../../support/fakeAudioParam.js";

const BLOCK = 128 / 48000;

/** A context whose clock moves one audio block each time anything reads it. */
function MovingContext()
{
    let blocks = 0;

    return { get currentTime() { return blocks++ * BLOCK; } };
}

function Accepts(schedule)
{
    const param = FakeAudioParam(0.5);

    try
    {
        schedule(param);
        return true;
    }
    catch (error)
    {
        assert.equal(error.name, "NotSupportedError");
        return false;
    }
}

test("the fake AudioParam refuses what Chrome refuses round a value curve", () =>
{
    const curve = param => param.setValueCurveAtTime([ 0.2, 0.8 ], 1, 2);
    const events = {
        set: (param, time) => param.setValueAtTime(0.4, time),
        ramp: (param, time) => param.linearRampToValueAtTime(0.4, time),
        target: (param, time) => param.setTargetAtTime(0.4, time, 0.1),
    };
    const times = [ 0, 0.5, 1 - 1e-9, 1, 1 + 1e-9, 2, 3 - 1e-9, 3, 4 ];

    for (const [ name, event ] of Object.entries(events))
    {
        assert.deepEqual(
            times.filter(time => Accepts(param => { curve(param); event(param, time); })),
            [ 0, 0.5, 1 - 1e-9, 3, 4 ],
            `${name} after the curve`,
        );
        assert.deepEqual(
            times.filter(time => Accepts(param => { event(param, time); curve(param); })),
            [ 0, 0.5, 1 - 1e-9, 1, 3, 4 ],
            `${name} before the curve`,
        );
    }

    const short = (param, time) => param.setValueCurveAtTime([ 0.2, 0.8 ], time, 0.25);

    assert.deepEqual(
        times.filter(time => Accepts(param => { curve(param); short(param, time); })),
        [ 0, 0.5, 3, 4 ],
    );
    assert.equal(Accepts(param => { param.setValueCurveAtTime([ 0, 1 ], 0, 2); param.value = 1; }), false);
    assert.equal(Accepts(param => { curve(param); param.value = 1; }), true);
});

test("the fake AudioParam moves a late curve up to the clock and keeps its duration", () =>
{
    const param = FakeAudioParam(0, () => 1.5);

    param.setValueCurveAtTime([ 0, 1 ], 1, 2);
    assert.equal(param.ValueAt(1.5), 0);
    assert.equal(param.ValueAt(3.5), 1);
    assert.throws(() => param.setValueCurveAtTime([ 1, 0 ], 3, 2), { name: "NotSupportedError" });
    param.setValueCurveAtTime([ 1, 0 ], 3.5, 2);
});

test("back-to-back curves are accepted while the clock moves, and follow the function", () =>
{
    const context = MovingContext();
    const param = FakeAudioParam(0, () => context.currentTime);
    const evaluate = at => at < 1 ? at / 2 : at < 1.5 ? 1 - at / 2 : 0.25;
    const now = context.currentTime;

    CjsAudioParamSchedule.scheduleAudioParam(param, context, now, [ 1, 1.5, 2 ], evaluate);

    assert.equal(param.curves.length, 3);
    // Every curve is late by the few blocks the calls took.
    for (let at = 0.1; at < 2.1; at += 0.01)
    {
        assert.ok(Math.abs(param.ValueAt(at) - evaluate(at)) < 0.02, `level at ${at}`);
    }
});

test("curves scheduled again and again while one runs are accepted and do not jump", () =>
{
    let time = 0;
    const context = { get currentTime() { return time += BLOCK / 4; } };
    const param = FakeAudioParam(0, () => context.currentTime);
    const evaluate = at => at < 1 ? at / 2 : at < 2 ? 1 - at / 2 : 0;

    for (let pass = 0; pass < 100; pass++)
    {
        const now = context.currentTime;

        CjsAudioParamSchedule.scheduleAudioParam(
            param, context, now, [ 1, 2 ].filter(boundary => boundary > now), evaluate,
        );
        assert.ok(Math.abs(param.ValueAt(time) - evaluate(time)) < 0.01, `pass ${pass} at ${time}`);
    }
});

test("a hold keeps the level of a running curve and lets the next event in", () =>
{
    let time = 0;
    const param = FakeAudioParam(0, () => time);

    param.setValueCurveAtTime([ 0, 1 ], 0, 2);
    time = 0.5;

    const playing = param.ValueAt(time);

    CjsAudioParamSchedule.holdAudioParam(param, time, playing);
    assert.equal(param.ValueAt(0.5), playing);
    assert.equal(param.ValueAt(5), playing);
    assert.equal(param.value, playing, "the level reads back before the next audio block");

    param.linearRampToValueAtTime(0, 1.5);
    assert.equal(param.ValueAt(1), playing / 2);
});

/** One music segment fading in over two seconds along a curve. */
function FadingSegment(curve = 8)
{
    const context = { currentTime: 0 };
    const gain = { gain: FakeAudioParam(1, () => context.currentTime) };
    const segment = new CjsMusicEngineScheduledSegment({ context, gain, startCtx: 0, endCtx: 10 });

    segment.FadeIn({ when: 0, duration: 2, curve });
    return { context, gain: gain.gain, segment };
}

test("a fade-out scheduled for later leaves a running fade-in alone", () =>
{
    for (const curve of [ 4, 8 ])
    {
        const { context, gain, segment } = FadingSegment(curve);

        context.currentTime = 1;

        const playing = gain.ValueAt(1.2);

        segment.FadeOut({ when: 5, duration: 1 });
        assert.equal(gain.ValueAt(1.2), playing, `curve ${curve}`);
        assert.equal(gain.ValueAt(5), 1);
        assert.equal(gain.ValueAt(5.5), 0.5);
        assert.equal(gain.ValueAt(6), 0);
    }
});

test("a music segment stopped while it fades in fades out from the level it had", () =>
{
    const { context, gain, segment } = FadingSegment();

    context.currentTime = 1;

    const playing = gain.ValueAt(1);

    segment.FadeOut({ when: 1, duration: 1 });
    assert.ok(playing > 0 && playing < 1);
    assert.ok(Math.abs(gain.ValueAt(1) - playing) < 1e-6);
    assert.equal(gain.ValueAt(2), 0);
});
