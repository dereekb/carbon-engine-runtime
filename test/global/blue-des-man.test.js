import assert from "node:assert/strict";
import { test } from "node:test";
import { ICjsGraphRoot } from "../../src/global/graph/index.js";
import { meta } from "../../src/global/blueexposure/index.js";
import { CjsBlueDesMan } from "../../src/blue/exposure/CjsBlueDesMan.js";

const { State } = CjsBlueDesMan;

/** Every call the chain makes, in order, across all things. */
const calls = [];

class Thing extends ICjsGraphRoot
{
  name = "";
  wait = 0;
  OnDestruct(options) { calls.push([ "OnDestruct", this.name, options ]); return super.OnDestruct(options); }
}
Thing.prototype._Destructor = function ()
{
  calls.push([ "~Thing", this.name ]);
  const end = performance.now() + this.wait;
  while (performance.now() < end);
};
meta.define({ name: "DesManTestThing", capabilities: [ "destruct" ] })(Thing);

/** A named thing whose destructor takes `wait` milliseconds. */
function make(name, wait = 0)
{
  const thing = new Thing();
  thing.name = name;
  thing.wait = wait;
  return thing;
}

test("a scene's direct child and a file root end at once: DESTRUCTED, OnDestruct, then each _Destructor", () =>
{
  calls.length = 0;
  const desMan = new CjsBlueDesMan(), scene = make("scene"), parent = make("parent");
  const direct = make("direct"), fileRoot = make("fileRoot");
  const sceneHint = { scene }, rootHint = { scene, root: fileRoot };

  desMan.Destruct(scene, direct, sceneHint);
  desMan.Destruct(parent, fileRoot, rootHint);
  assert.equal(direct.__cjs.state, State.DESTRUCTED);
  assert.equal(fileRoot.__cjs.state, State.DESTRUCTED);
  assert.deepEqual(calls, [
    [ "OnDestruct", "direct", sceneHint ], [ "~Thing", "direct" ],
    [ "OnDestruct", "fileRoot", rootHint ], [ "~Thing", "fileRoot" ]
  ]);
  assert.equal(desMan._pending.length, 0, "a root never waits");
});

test("anything else waits PENDING through one whole window, then the pass ends what nobody claimed", () =>
{
  calls.length = 0;
  const desMan = new CjsBlueDesMan(), parent = make("parent");
  const lost = make("lost"), kept = make("kept"), late = make("late");

  desMan.Destruct(parent, lost);
  desMan.Destruct(parent, kept, { scene: make("elsewhere") });
  assert.equal(lost.__cjs.state, State.PENDING);
  assert.equal(kept.__cjs.state, State.PENDING);

  desMan.ProcessPendingDeletes();
  assert.deepEqual(calls, [], "nothing queued before this pass has waited a window yet");

  desMan.Destruct(parent, late);
  desMan.Claim(kept);
  assert.equal(kept.__cjs.state, State.ACTIVE);

  desMan.ProcessPendingDeletes();
  assert.deepEqual(calls, [ [ "OnDestruct", "lost", null ], [ "~Thing", "lost" ] ]);
  assert.equal(lost.__cjs.state, State.DESTRUCTED);
  assert.equal(kept.__cjs.state, State.ACTIVE, "the claimed one comes off the list alive");
  assert.deepEqual(desMan._pending, [ late ], "the late one waits for its own window");

  desMan.ProcessPendingDeletes();
  assert.equal(late.__cjs.state, State.DESTRUCTED);
  assert.equal(desMan._pending.length, 0);
});

test("only an ACTIVE child is taken: INDESTRUCTIBLE never ends, a second hand-over does nothing", () =>
{
  calls.length = 0;
  const desMan = new CjsBlueDesMan(), scene = make("scene");
  const kept = make("kept"), twice = make("twice");

  desMan.SetIndestructible(kept);
  desMan.SetIndestructible(kept);
  desMan.Destruct(scene, kept, { scene });
  desMan.Claim(kept);
  assert.equal(kept.__cjs.state, State.INDESTRUCTIBLE);

  desMan.Destruct(scene, twice, { scene });
  desMan.Destruct(scene, twice, { scene });
  desMan.Claim(twice);
  assert.equal(twice.__cjs.state, State.DESTRUCTED, "a claim never brings an ended object back");
  assert.deepEqual(calls, [ [ "OnDestruct", "twice", { scene } ], [ "~Thing", "twice" ] ]);

  desMan.Claim(make("never asked"));
});

test("the pass stops when its time runs out, ends at least one, and keeps going above maxPendingDeletes", () =>
{
  calls.length = 0;
  const desMan = new CjsBlueDesMan(), parent = make("parent");
  const things = [ make("a", 3), make("b", 3), make("c", 3), make("d", 3) ];
  for (let i = 0; i < things.length; i++) desMan.Destruct(parent, things[i]);
  desMan.ProcessPendingDeletes();

  desMan.maxTimeForPendingDeletes = 1;
  desMan.ProcessPendingDeletes();
  assert.deepEqual(things.map(thing => thing.__cjs.state), [ State.DESTRUCTED, State.PENDING, State.PENDING, State.PENDING ]);

  desMan.maxPendingDeletes = 2;
  desMan.ProcessPendingDeletes();
  assert.deepEqual(things.map(thing => thing.__cjs.state), [ State.DESTRUCTED, State.DESTRUCTED, State.DESTRUCTED, State.PENDING ],
    "above the maximum it ends past its time until under it");

  desMan.maxTimeForPendingDeletes = 0;
  desMan.ProcessPendingDeletes();
  assert.equal(things[3].__cjs.state, State.DESTRUCTED, "zero is no limit");
});

test("ProcessAllPendingDeletes ends every pending object, window or not, and what ending hands over", () =>
{
  calls.length = 0;
  const desMan = new CjsBlueDesMan(), parent = make("parent");
  const child = make("child"), claimed = make("claimed");
  const owner = make("owner");
  owner.OnDestruct = function (options) { desMan.Destruct(this, child); return Thing.prototype.OnDestruct.call(this, options); };

  desMan.Destruct(parent, owner);
  desMan.Destruct(parent, claimed);
  desMan.Claim(claimed);
  desMan.ProcessAllPendingDeletes();

  assert.equal(owner.__cjs.state, State.DESTRUCTED);
  assert.equal(child.__cjs.state, State.DESTRUCTED);
  assert.equal(claimed.__cjs.state, State.ACTIVE);
  assert.deepEqual(desMan._pending, []);
  assert.deepEqual(desMan._pendingOptions, []);
  assert.equal(desMan._waiting, 0);
});
