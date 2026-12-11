import test from "node:test";
import assert from "node:assert/strict";
import { blue } from "../../npm/dist/blue/index.js";
import { CjsBlueDesMan } from "../../npm/dist/blue/exposure/CjsBlueDesMan.js";
import { Tr2GrannyVectorTrack } from "../../npm/dist/trinity/curves/track/Tr2GrannyVectorTrack.js";
import { TriGrannyRes } from "../../npm/dist/trinity/resources/geometry/granny/TriGrannyRes.js";
test("native Track final deletion unlinks without running JavaScript cache cleanup", t =>
{
  const track = new Tr2GrannyVectorTrack(),
    resource = new TriGrannyRes();
  track.grannyRes = resource;
  const curve = track._valueCurve = {};
  track.duration = 4;
  resource.AddNotifyTarget(track);
  let removed = 0;
  const original = resource.RemoveNotifyTarget;
  t.mock.method(resource, "RemoveNotifyTarget", function (owner)
  {
    assert.equal(owner, track);
    assert.equal(track.grannyRes, resource, "native unlink precedes pointer clearing");
    removed++;
    return original.call(this, owner);
  });
  new CjsBlueDesMan().FinalDelete(track);
  assert.equal(removed, 1);
  assert.equal(track._destroyed, false, "reload fence belongs to OnDestruct");
  assert.equal(track._valueCurve, curve, "cache reset belongs to OnDestruct");
  assert.equal(track.duration, 4);
  assert.equal(track.grannyRes, null);
  assert.deepEqual(blue.resMan.notify.GetByOwner(track), []);
});
test("whole Track ending clears JS caches before its native resource unlink", t =>
{
  const track = new Tr2GrannyVectorTrack(),
    resource = new TriGrannyRes();
  track.grannyRes = resource;
  track._valueCurve = {};
  track.duration = 4;
  resource.AddNotifyTarget(track);
  const events = [];
  const original = resource.RemoveNotifyTarget;
  t.mock.method(resource, "RemoveNotifyTarget", function (owner)
  {
    events.push([track._destroyed, track._valueCurve, track.duration, track.grannyRes === resource]);
    return original.call(this, owner);
  });
  track.Destruct();
  assert.deepEqual(events, [[true, null, 0, true]]);
  assert.equal(track.grannyRes, null);
  assert.deepEqual(blue.resMan.notify.GetByOwner(track), []);
});