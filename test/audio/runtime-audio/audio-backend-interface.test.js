import test from "node:test";
import assert from "node:assert/strict";
import { CjsWebAudioSoundEngine, CjsWwiseSoundEngineStub, ICjsWwiseSoundEngine } from "../../../npm/dist/audio/index.js";
import { MarkerTag } from "../../support/markerTags.js";

const METHODS = Object.getOwnPropertyNames(ICjsWwiseSoundEngine.prototype).filter(name => name !== "constructor" && name !== "Initialize");

test("both backends implement every abstract ICjsWwiseSoundEngine operation themselves", () =>
{
  // An inherited method would be the interface's throwing default.
  assert.equal(METHODS.length, 30);
  for (const Backend of [ CjsWebAudioSoundEngine, CjsWwiseSoundEngineStub ])
  {
    const missing = METHODS.filter(name => !Object.hasOwn(Backend.prototype, name));
    assert.deepEqual(missing, [], `${Backend.name} lacks ${missing.join(", ")}`);
  }
});

test("initialization state, termination, callback cancellation and authored Stops are required backend contracts", () =>
{
  const backend = new ICjsWwiseSoundEngine();
  for (const method of [ "IsInitialized", "Term", "CancelEventCallbackGameObject", "HandlesEventStops" ])
  {
    assert.ok(METHODS.includes(method));
    assert.equal(MarkerTag("ICjsWwiseSoundEngine", method), "abstract");
    assert.throws(() => backend[method](71), new RegExp(`^Error: ICjsWwiseSoundEngine\\.${method}\\([^)]*\\) must be implemented\\.$`, "u"));
  }
});

test("authored Stop capability requires an explicit true from WebAudio and is false headlessly", () =>
{
  const stub = new CjsWwiseSoundEngineStub();
  assert.equal(stub.HandlesEventStops("stop"), false);
  assert.equal(new CjsWebAudioSoundEngine().HandlesEventStops("stop"), false);
  const received = [];
  const results = new Map([ [ "stop", true ], [ "truthy", 1 ], [ "false", false ] ]);
  const backend = new CjsWebAudioSoundEngine({ hasEventStops: name =>
  {
    received.push(name);
    return results.get(name);
  } });
  for (const [ name, expected ] of [ [ "stop", true ], [ "truthy", false ], [ "false", false ], [ 9, false ] ])
  {
    assert.equal(backend.HandlesEventStops(name), expected);
  }
  assert.deepEqual(received, [ "stop", "truthy", "false", "9" ]);
});

test("the headless backend keeps coherent state and makes no sound", () =>
{
  const backend = new CjsWwiseSoundEngineStub();
  const finished = [];
  const emitter = { EventFinishedCallback: playingID => finished.push(playingID) };

  assert.equal(backend.Init(), true);
  let loaded = null;
  backend.LoadBank("Init.bnk", ok => { loaded = ok; });
  assert.equal(loaded, true);
  assert.equal(backend.IsBankLoaded("Init.bnk"), true);

  assert.equal(backend.PostEvent(1, 7, 0, emitter, "play"), 0, "an unregistered game object posts nothing");
  backend.RegisterGameObj(7);
  const playingID = backend.PostEvent(1, 7, 0, emitter, "play");
  assert.ok(playingID > 0);
  assert.equal(backend.SeekOnEventMs(playingID, 250), true);
  assert.equal(backend.GetSourcePlayPosition(playingID), 250);

  assert.equal(backend.SetRTPCValue("speed", 2, 7), true);
  backend.SetSwitch("surface", "metal", 7);
  assert.equal(backend.GetGameObject(7).rtpcs.get("speed"), 2);
  assert.equal(backend.GetGameObject(7).switches.get("surface"), "metal");
  assert.equal(backend.SetGlobalRTPCValue("volume", 0.5), true);
  assert.equal(backend.GetGlobalRTPCValue("volume"), 0.5);
  backend.SetGlobalState("phase", "combat");
  assert.equal(backend.GetGlobalState("phase"), "combat");

  backend.ExecuteActionOnPlayingID("stop", playingID);
  assert.deepEqual(finished, [ playingID ]);
  assert.equal(backend.GetSourcePlayPosition(playingID), -1);

  const second = backend.PostEvent(2, 7, 0, emitter, "loop");
  backend.UnregisterGameObj(7);
  assert.deepEqual(finished, [ playingID, second ], "unregistering ends the object's events");
  assert.equal(backend.GetGameObject(7), null);

  backend.ClearBanks();
  assert.equal(backend.IsBankLoaded("Init.bnk"), false);
  assert.equal(backend.InitSpatialAudioGeometry({}), false, "spatial geometry is not ported");
});

test("loaded-bank direct Play resolves ordered cross-bank sound IDs without changing inputs", () =>
{
  const backend = new CjsWebAudioSoundEngine();
  const common = [ { type: 4, id: 10, actionIds: [ 12, 11, 12 ] },
    { type: 3, id: 11, actionType: 0x0403, targetId: 20 },
    { type: 3, id: 12, actionType: 0x0403, targetId: 21 } ];
  const media = [ { type: 2, id: 20, pluginId: 0x10001, sourceId: 200 },
    { type: 2, id: 21, pluginId: 0x10001, sourceId: 201 } ];
  const original = JSON.stringify([ common, media ]);
  backend._RegisterBank("common.bnk", common);
  assert.throws(() => backend._ResolveBankEvent(10), /Missing loaded bank object 21/u);
  backend._RegisterBank("media.bnk", media);
  assert.deepEqual(backend._ResolveBankEvent(10), [ 201, 200, 201 ]);
  assert.equal(JSON.stringify([ common, media ]), original);
  let unloaded = 0;
  backend.UnloadBank("MEDIA.BNK", () => unloaded++);
  assert.equal(unloaded, 1);
  assert.throws(() => backend._ResolveBankEvent(10), /Missing loaded bank object 21/u);
  backend._RegisterBank("media.bnk", media);
  assert.deepEqual(backend._ResolveBankEvent(10), [ 201, 200, 201 ]);
});

test("loaded-bank lookup reports unsupported actions and target kinds", () =>
{
  const backend = new CjsWebAudioSoundEngine();
  backend._RegisterBank("common", [ { type: 4, id: 1, actionIds: [ 2 ] },
    { type: 3, id: 2, actionType: 0x0503, targetId: 3 }, { type: 5, id: 3 } ]);
  assert.throws(() => backend._ResolveBankEvent(1), /Unsupported loaded bank action 2/u);
  backend._RegisterBank("common", [ { type: 4, id: 1, actionIds: [ 2 ] },
    { type: 3, id: 2, actionType: 0x0403, targetId: 3 }, { type: 5, id: 3 } ]);
  assert.throws(() => backend._ResolveBankEvent(1), /Unsupported loaded bank target 3/u);
  assert.throws(() => backend._ResolveBankEvent(99), /Missing loaded bank object 99/u);
});

test("loaded-bank duplicate lookup refuses an ambiguous object ID", () =>
{
  const backend = new CjsWebAudioSoundEngine();
  backend._RegisterBank("one", [ { type: 4, id: 1, actionIds: [] } ]);
  backend._RegisterBank("two", [ { type: 4, id: 1, actionIds: [] } ]);
  assert.throws(() => backend._ResolveBankEvent(1), /Ambiguous loaded bank object 1/u);
});

test("loaded-bank clear and termination release the same typed object owner", () =>
{
  const backend = new CjsWebAudioSoundEngine();
  const objects = [ { type: 4, id: 1, actionIds: [] } ];
  backend._RegisterBank("one", objects);
  backend.ClearBanks();
  assert.throws(() => backend._ResolveBankEvent(1), /Missing loaded bank object 1/u);
  backend._RegisterBank("one", objects);
  backend.Term();
  assert.throws(() => backend._ResolveBankEvent(1), /Missing loaded bank object 1/u);
});

test("loaded-bank addition preserves the existing optional virtual catalog acknowledgement", () =>
{
  const backend = new CjsWebAudioSoundEngine();
  const callbacks = [];
  backend.LoadBank("catalog.bnk", value => callbacks.push(value));
  backend.UnloadBank("catalog.bnk", () => callbacks.push("unloaded"));
  assert.deepEqual(callbacks, [ true, "unloaded" ]);
});
