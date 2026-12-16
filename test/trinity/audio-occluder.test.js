// Upstream trinity d979677f: instanced mesh audio geometry. Carbon sources (trinity a0d47196):
// EveAudioOccluder.{h,cpp}; EveChildInstancedMeshes.cpp:30-53 (destructor), :65-126 (UnRegisterComponents,
// UpdateAudioGeometry, UnregisterAudioGeometry), :279-283 (UpdateSyncronous); TriGeometryRes.h:146-159
// (AudioGeometryResData), TriGeometryRes.cpp:24-29 (settings), :367-379 (GetAudioGeometry).
import test from "node:test";
import assert from "node:assert/strict";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { blue } from "../../npm/dist/blue/index.js";
import { TriSettingNames } from "../../npm/dist/global/consts/trinity.js";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import { AudGeometry } from "../../npm/dist/audio/trinity/audio/AudGeometry.js";
import { EveAudioOccluder } from "../../npm/dist/trinity/eve/EveAudioOccluder.js";
import { EveChildInstancedMeshes } from "../../npm/dist/trinity/eve/child/EveChildInstancedMeshes/EveChildInstancedMeshes.js";
import { EveUpdateContext } from "../../npm/dist/trinity/eve/EveUpdateContext.js";
import { AudioGeometryResData } from "../../npm/dist/trinity/resources/geometry/AudioGeometryResData.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/geometry/TriGeometryRes.js";


/** Records the ITr2AudGeometry calls an occluder makes. */
function MakeAudio()
{
  const calls = [];
  return {
    calls,
    SetGeometry: (setId, instanceId, data, transform) => calls.push([ "set", setId, instanceId, data, Array.from(transform) ]),
    SetGeometryTransform: (setId, instanceId, transform) => calls.push([ "move", setId, instanceId, Array.from(transform) ]),
    RemoveGeometry: (setId, instanceId) => calls.push([ "remove", setId, instanceId ])
  };
}

/** A loaded geometry whose mesh 0 answers the given audio geometry. */
function MakeGeometry(audioGeometry, loading = false)
{
  return {
    IsGood: () => !loading,
    IsLoading: () => loading,
    RemoveNotifyTarget() {},
    GetAudioGeometry: meshIx => meshIx === 0 ? audioGeometry : null
  };
}

function Translation(x, y, z)
{
  return mat4.fromTranslation(mat4.create(), [ x, y, z ]);
}


test("the two audio occlusion settings carry Carbon's names and defaults (TriGeometryRes.cpp:24-29)", () =>
{
  assert.ok(TriSettingNames.includes("eveAudioOcclusionLodFallback"));
  assert.ok(TriSettingNames.includes("eveIsAudioOcclusionGeometryEnabled"));
  assert.equal(TriSettingNames.length, 70);
  assert.equal(TriGeometryRes.eveIsAudioOcclusionGeometryEnabled, false);
  assert.equal(TriGeometryRes.eveAudioOcclusionLodFallback, true);
});

test("AudioGeometryResData has Carbon's shape: an ID per record and the audio data (TriGeometryRes.h:146-159)", () =>
{
  const first = new AudioGeometryResData();
  const second = new AudioGeometryResData();
  assert.equal(first.data, null);
  for (const removed of [ "vertices", "indices", "minBounds", "maxBounds", "s_nextId" ]) assert.equal(removed in first, false, removed);
  assert.equal(second.id, first.id + 1);
});

test("TriGeometryRes.GetAudioGeometry answers only while the setting is on (cpp:367-379)", t =>
{
  const audioGeometry = new AudioGeometryResData();
  const resource = new TriGeometryRes();
  t.mock.method(resource, "GetMeshData", meshIx => meshIx === 0 ? { audioGeometry } : null);
  t.after(() => { TriGeometryRes.eveIsAudioOcclusionGeometryEnabled = false; });

  assert.equal(resource.GetAudioGeometry(0), null);
  TriGeometryRes.eveIsAudioOcclusionGeometryEnabled = true;
  assert.equal(resource.GetAudioGeometry(0), audioGeometry);
  assert.equal(resource.GetAudioGeometry(1), null);
});

test("EveAudioOccluder registers, moves, re-registers on reload and releases (EveAudioOccluder.cpp:54-98)", () =>
{
  const audio = MakeAudio();
  const loaded = new AudioGeometryResData();
  const occluder = new EveAudioOccluder();
  const other = new EveAudioOccluder();
  assert.notEqual(occluder._instanceId, other._instanceId, "each occluder takes its own instance ID (cpp:11-14)");
  const id = occluder._instanceId;

  occluder.Update(audio, MakeGeometry(loaded), 0, Translation(1, 0, 0));
  assert.deepEqual(audio.calls, [ [ "set", loaded.id, id, loaded.data, Array.from(Translation(1, 0, 0)) ] ]);

  // Same geometry and audio: only a changed transform reaches carbon-audio (cpp:68-72, 81-88).
  audio.calls.length = 0;
  occluder.Update(audio, MakeGeometry(loaded), 0, Translation(1, 0, 0));
  assert.deepEqual(audio.calls, []);
  occluder.Update(audio, MakeGeometry(loaded), 0, Translation(2, 0, 0));
  assert.deepEqual(audio.calls, [ [ "move", loaded.id, id, Array.from(Translation(2, 0, 0)) ] ]);

  // A reload has a new ID, so the instance registers again (cpp:74-78).
  audio.calls.length = 0;
  const reloaded = new AudioGeometryResData();
  occluder.Update(audio, MakeGeometry(reloaded), 0, Translation(2, 0, 0));
  assert.deepEqual(audio.calls, [ [ "remove", loaded.id, id ], [ "set", reloaded.id, id, reloaded.data, Array.from(Translation(2, 0, 0)) ] ]);

  // Nothing to register releases (cpp:62-66); a second release does nothing (cpp:92).
  audio.calls.length = 0;
  occluder.Update(audio, null, 0, Translation(2, 0, 0));
  occluder.Release();
  assert.deepEqual(audio.calls, [ [ "remove", reloaded.id, id ] ]);

  // The destructor releases (cpp:16-19).
  occluder.Update(audio, MakeGeometry(loaded), 0, Translation(0, 0, 0));
  audio.calls.length = 0;
  blue.desMan.FinalDelete(occluder);
  assert.deepEqual(audio.calls, [ [ "remove", loaded.id, id ] ]);
});

test("EveAudioOccluder.createAudioGeometry creates carbon-audio's AudGeometry by name (cpp:47-52)", () =>
{
  assert.equal(getRegisteredClassName(AudGeometry), "AudGeometry");
  assert.equal(EveAudioOccluder.createAudioGeometry().constructor, AudGeometry);
});

test("EveChildInstancedMeshes keeps one occluder per instance while allowed and enabled (cpp:71-126, 279-283)", t =>
{
  const audio = MakeAudio();
  t.mock.method(EveAudioOccluder, "createAudioGeometry", () => audio);
  t.after(() => { TriGeometryRes.eveIsAudioOcclusionGeometryEnabled = false; });

  const child = new EveChildInstancedMeshes();
  child.AddMesh("res:/geo", false, 0, 0, [ { effect: null, batchType: 0 } ], [ Translation(10, 0, 0), Translation(20, 0, 0) ]);
  const loaded = new AudioGeometryResData();
  child.meshes[0].SetGeometryResource(MakeGeometry(loaded));
  const context = new EveUpdateContext();

  // The setting is off by default: nothing is created or registered.
  child.UpdateSyncronous(context, { localToWorldTransform: Translation(0, 5, 0) });
  assert.deepEqual(audio.calls, []);
  assert.equal(child._audioInstances.length, 0);

  // On: each instance registers at localTransform * world (gl-matrix: world x local).
  TriGeometryRes.eveIsAudioOcclusionGeometryEnabled = true;
  child.UpdateSyncronous(context, { localToWorldTransform: Translation(0, 5, 0) });
  assert.deepEqual(audio.calls.map(call => [ call[0], call[1], call[4] ]), [
    [ "set", loaded.id, Array.from(Translation(10, 5, 0)) ],
    [ "set", loaded.id, Array.from(Translation(20, 5, 0)) ]
  ]);
  assert.notEqual(audio.calls[0][2], audio.calls[1][2], "each instance has its own instance ID");

  // Unchanged: no work (cpp:83-87). Moved: every instance moves.
  audio.calls.length = 0;
  child.UpdateSyncronous(context, { localToWorldTransform: Translation(0, 5, 0) });
  assert.deepEqual(audio.calls, []);
  child.UpdateSyncronous(context, { localToWorldTransform: Translation(0, 6, 0) });
  assert.deepEqual(audio.calls.map(call => call[0]), [ "move", "move" ]);

  // A parent that is not an audio occluder unregisters every instance (cpp:73-77, 122-126).
  audio.calls.length = 0;
  child.UpdateSyncronous(context, { localToWorldTransform: Translation(0, 6, 0), spaceObjectParent: { IsAudioOccluder: () => false } });
  assert.deepEqual(audio.calls.map(call => call[0]), [ "remove", "remove" ]);
  assert.equal(child._audioInstances.length, 0);
  assert.equal(child._audioGeometryDirty, true);

  // An occluding parent registers again; UnRegisterComponents releases (cpp:65-69).
  audio.calls.length = 0;
  child.UpdateSyncronous(context, { localToWorldTransform: Translation(0, 6, 0), spaceObjectParent: { IsAudioOccluder: () => true } });
  assert.deepEqual(audio.calls.map(call => call[0]), [ "set", "set" ]);
  audio.calls.length = 0;
  child.UnRegisterComponents();
  assert.deepEqual(audio.calls.map(call => call[0]), [ "remove", "remove" ]);
});

test("EveChildInstancedMeshes waits for a loading geometry and releases on destruct (cpp:30-33, 104-118)", t =>
{
  const audio = MakeAudio();
  t.mock.method(EveAudioOccluder, "createAudioGeometry", () => audio);
  TriGeometryRes.eveIsAudioOcclusionGeometryEnabled = true;
  t.after(() => { TriGeometryRes.eveIsAudioOcclusionGeometryEnabled = false; });

  const child = new EveChildInstancedMeshes();
  child.AddMesh("res:/geo", false, 0, 0, [ { effect: null, batchType: 0 } ], [ Translation(1, 0, 0) ]);
  const loaded = new AudioGeometryResData();
  child.meshes[0].SetGeometryResource(MakeGeometry(loaded, true));
  const context = new EveUpdateContext();

  child.UpdateSyncronous(context, { localToWorldTransform: mat4.create() });
  assert.deepEqual(audio.calls, [], "a loading geometry registers nothing");
  assert.equal(child._audioGeometryPending, true);

  // Pending: the next update tries again without a move or a structural change.
  child.meshes[0].SetGeometryResource(MakeGeometry(loaded));
  child.UpdateSyncronous(context, { localToWorldTransform: mat4.create() });
  assert.deepEqual(audio.calls.map(call => call[0]), [ "set" ]);
  assert.equal(child._audioGeometryPending, false);

  // A structural change marks the instances dirty (cpp:668): the kept instance stays registered, the new one registers.
  audio.calls.length = 0;
  child.AddMesh("res:/geo2", false, 0, 0, [ { effect: null, batchType: 0 } ], [ Translation(2, 0, 0) ]);
  child.meshes[1].SetGeometryResource(MakeGeometry(loaded));
  child.UpdateSyncronous(context, { localToWorldTransform: mat4.create() });
  assert.deepEqual(audio.calls.map(call => call[0]), [ "set" ]);

  audio.calls.length = 0;
  child.Destruct();
  assert.deepEqual(audio.calls.map(call => call[0]), [ "remove", "remove" ]);
});
