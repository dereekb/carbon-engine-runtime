import test from "node:test";
import assert from "node:assert/strict";
import { CjsSfxEngine } from "../../../npm/dist/audio/CjsSfxEngine.js";
import { SfxControlsWith } from "../../support/audioStub.js";

test("minimal sound leaf keeps exact omissions and authored pitch across public projection", () =>
{
    const node = Object.freeze({ type: "sound", mediaId: 7, playbackRate: 1.5, pitchCents: 1200 });
    const engine = new CjsSfxEngine();
    engine.Initialize({ events: { fire: [ 1 ] }, nodes: { 1: node } });
    const selection = engine.ResolveEvent("fire", SfxControlsWith())[0];
    assert.deepEqual(selection, {
        mediaID: "7", busRouteNodeId: "1", loop: undefined,
        gainDb: 0, gainCurves: [], playbackRate: 3,
    });
    assert.deepEqual(engine.ResolveProgram("fire", SfxControlsWith())[0].selections[0].matchIds, [ "1" ]);
    assert.equal(engine.EvaluatePlaybackRate(selection, SfxControlsWith({ getVoicePitchCents: () => -1200 })), 1.5);
    assert.deepEqual(node, { type: "sound", mediaId: 7, playbackRate: 1.5, pitchCents: 1200 });
});

test("populated leaf preserves zero fields and borrowed descriptors while copying accumulated arrays", () =>
{
    const gainCurve = Object.freeze({ parameter: "unused", points: [] });
    const dry = Object.freeze([]);
    const effects = Object.freeze([]);
    const limit = Object.freeze({ counterId: "limit" });
    const gainCurves = Object.freeze([ gainCurve ]);
    const path = Object.freeze([ 9, "10" ]);
    const node = Object.freeze({
        type: "sound", mediaId: 7, outputBusId: 9, busPathIds: path,
        authoredBusVolumeDb: 0, authoredBusMakeUpGainDb: 0, authoredOutputBusVolumeDb: 0,
        loop: false, playCount: 0, spatial: false, dryVolumeCurve: dry, sourceEffects: effects,
        voiceLimit: limit, gainCurves, lowPass: 0, highPass: 0,
    });
    const engine = new CjsSfxEngine();
    engine.Initialize({ events: { fire: [ 1 ] }, nodes: { 1: node } });
    const selection = engine.ResolveEvent("fire", SfxControlsWith())[0];
    assert.equal(selection.playCount, 0);
    assert.equal(selection.spatial, false);
    assert.equal(selection.lowPass, 0);
    assert.equal(selection.highPass, 0);
    assert.equal(selection.authoredBusVolumeDb, 0);
    assert.equal(selection.authoredBusMakeUpGainDb, 0);
    assert.equal(selection.authoredOutputBusVolumeDb, 0);
    assert.equal(selection.dryVolumeCurve, dry);
    assert.equal(selection.sourceEffects, effects);
    assert.equal(selection.voiceLimit, limit);
    assert.deepEqual(selection.gainCurves, [ gainCurve ]);
    assert.notEqual(selection.gainCurves, gainCurves);
    assert.deepEqual(selection.busPathIds, [ "9", "10" ]);
    assert.notEqual(selection.busPathIds, path);
    for (const key of [ "delayMs", "fadeInMs", "fadeCurve", "rtpcCurves", "stateProperties", "authoredPlaybackRate", "pitchCents", "busVoiceVolumeActionControlled" ])
    {
        assert.equal(Object.hasOwn(selection, key), false, key);
    }
});

test("timed-silence leaf has no media identity and retains finite delay and fade", () =>
{
    const node = Object.freeze({ type: "timed-silence", durationMs: 25, initialDelayMs: 10, loop: true });
    const edge = Object.freeze({ nodeId: 1, delayMs: 20, fadeInMs: 5, fadeCurve: 4 });
    const engine = new CjsSfxEngine();
    engine.Initialize({ events: { wait: [ edge ] }, nodes: { 1: node } });
    const selection = engine.ResolveEvent("wait", SfxControlsWith())[0];
    assert.deepEqual(selection, {
        silenceDurationMs: 25, busRouteNodeId: "1", loop: false,
        gainDb: 0, gainCurves: [], delayMs: 30, fadeInMs: 5, fadeCurve: 4, playbackRate: 1,
    });
    assert.equal(Object.hasOwn(selection, "mediaID"), false);
    assert.deepEqual(engine.ResolveProgram("wait", SfxControlsWith())[0].selections[0].matchIds, [ 1 ]);
});
