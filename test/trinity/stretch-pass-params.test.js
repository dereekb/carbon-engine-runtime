import assert from "node:assert/strict";
import test from "node:test";
import { EveStretch3, EveChildContainer, EveChildUpdateParams, EveUpdateContext } from "../../npm/dist/trinity/index.js";

// Carbon builds `EveChildUpdateParams params;` on the stack in each pass (EveStretch3.cpp:426, :478); ours resets a
// per-instance scratch per pass to that fresh construction, so nothing is allocated per frame and nothing one frame
// writes reaches the next.

/** Every member of Carbon's EveChildUpdateParams (IEveSpaceObjectChild.h:19-48). */
const FIELDS = [
  "spaceObjectParent",
  "childParent",
  "boneCount",
  "bones",
  "ownerMaxSpeed",
  "activationStrength",
  "controllerUpdateFrequency",
  "isVisible",
  "localToWorldTransform",
  "worldVelocity",
  "ballPosition"
];

/** The params' fields as they stood when the child received them. */
function Snapshot(params)
{
  const out = {};
  for (const field of FIELDS)
  {
    const value = params[field];
    out[field] = field === "localToWorldTransform" || field === "worldVelocity" ? Array.from(value) : value;
  }
  return out;
}

/** A child that records the params object and its fields on each pass. */
function RecordingChild(calls)
{
  const child = new EveChildContainer();
  child.UpdateSyncronous = (_context, params) => calls.push({ pass: "sync", params, fields: Snapshot(params) });
  child.UpdateAsyncronous = (_context, params) => calls.push({ pass: "async", params, fields: Snapshot(params) });
  return child;
}

/** Writes a value unlike the fresh construction's into every field the passes leave alone. */
function Dirty(params)
{
  params.spaceObjectParent = {};
  params.childParent = {};
  params.boneCount = 3;
  params.bones = {};
  params.ownerMaxSpeed = 5;
  params.activationStrength = 0.25;
  params.controllerUpdateFrequency = 2;
  params.worldVelocity.set([ 1, 2, 3 ]);
  params.ballPosition = {};
}

/** Asserts every field but the ones the pass sets equals a fresh construction's. */
function AssertFresh(fields, setByPass, label)
{
  const fresh = Snapshot(new EveChildUpdateParams());
  for (const field of FIELDS)
  {
    if (!setByPass.includes(field)) assert.deepEqual(fields[field], fresh[field], `${label}: ${field}`);
  }
}

test("EveStretch3 passes reuse a per-instance scratch, reset to a fresh construction each pass", () =>
{
  const sourceCalls = [], destCalls = [];
  const stretch = new EveStretch3();
  stretch.sourceObject = RecordingChild(sourceCalls);
  stretch.destObject = RecordingChild(destCalls);
  stretch.display = false;
  const source = [ 1, 2, 3 ], destination = [ 4, 6, 3 ];
  stretch.SetFiringTransform(source, destination);
  const context = new EveUpdateContext();
  context.SetTime(10 * 10_000_000);

  // Frame 1: the destination branch leaves its translation in the params.
  stretch.UpdateSynchronous(context);
  const params = sourceCalls[0].params;
  assert.equal(destCalls[0].params, params, "one params object across the pass's children");
  assert.deepEqual(destCalls[0].fields.localToWorldTransform, [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...destination, 1 ]);
  assert.deepEqual(Array.from(params.localToWorldTransform), destCalls[0].fields.localToWorldTransform, "frame 1 leaves the translation");
  Dirty(params);

  // Frame 2: the same object, reset; the source child sees identity again.
  stretch.UpdateSynchronous(context);
  assert.equal(sourceCalls.length, 2);
  assert.equal(sourceCalls[1].params, params, "no allocation: frame 2 hands out frame 1's params object");
  AssertFresh(sourceCalls[1].fields, [ "spaceObjectParent", "isVisible" ], "synchronous frame 2");
  assert.equal(sourceCalls[1].fields.spaceObjectParent, stretch, "no source space object: the stretch stands in");
  assert.equal(sourceCalls[1].fields.isVisible, false, "the stretch's display");

  // The asynchronous pass has its own scratch and starts with no space-object parent.
  Dirty(stretch._asyncParams);
  stretch.UpdateAsynchronous(context);
  const asyncCall = sourceCalls[2];
  assert.equal(asyncCall.pass, "async");
  assert.notEqual(asyncCall.params, params, "one scratch per pass");
  AssertFresh(asyncCall.fields, [ "localToWorldTransform", "isVisible" ], "asynchronous");
  assert.equal(asyncCall.fields.spaceObjectParent, null);
  assert.equal(asyncCall.fields.isVisible, false, "the stretch's display");
});
