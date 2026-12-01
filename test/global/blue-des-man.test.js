import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraphState, ICjsGraphRoot } from "../../src/global/graph/index.js";
import { meta } from "../../src/global/blueexposure/index.js";
import { CjsBlueDesMan } from "../../src/blue/exposure/CjsBlueDesMan.js";

const { State } = CjsGraphState;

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

test("a scene's direct child and a file root end at once, through the graph's Destruct", () =>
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

test("bug 2a: an object ends only after a whole claims walk has run since it was marked", () =>
{
  calls.length = 0;
  const desMan = new CjsBlueDesMan(), parent = make("parent");
  const lost = make("lost"), kept = make("kept"), late = make("late");

  desMan.Destruct(parent, lost);
  desMan.Destruct(parent, kept, { scene: make("elsewhere") });
  assert.equal(lost.__cjs.state, State.PENDING);
  assert.equal(lost.IsDestructed(), false, "a pending object has not ended (bug 4)");

  desMan.ProcessPendingDeletes();
  desMan.ProcessPendingDeletes();
  assert.deepEqual(calls, [], "no claims walk ran, so nothing ends");

  desMan.Claim(kept);
  assert.equal(kept.__cjs.state, State.ACTIVE);
  desMan.BeginClaimsWalk();
  desMan.EndClaimsWalk();
  desMan.Destruct(parent, late);

  desMan.ProcessPendingDeletes();
  assert.deepEqual(calls, [ [ "OnDestruct", "lost", null ], [ "~Thing", "lost" ] ]);
  assert.equal(lost.__cjs.state, State.DESTRUCTED);
  assert.deepEqual(desMan._pending.map(entry => entry.object), [ late ], "the late one waits for its own walk");

  desMan.BeginClaimsWalk();
  desMan.EndClaimsWalk();
  desMan.ProcessPendingDeletes();
  assert.equal(late.__cjs.state, State.DESTRUCTED);
  assert.equal(desMan._pending.length, 0);
});

test("bug 2b: a claimed object handed over again keeps one entry and waits its own walk", () =>
{
  const desMan = new CjsBlueDesMan(), parent = make("parent"), moved = make("moved");
  desMan.Destruct(parent, moved);
  desMan.Claim(moved);
  assert.equal(desMan._pending.length, 0, "a claim takes it off the list");

  desMan.BeginClaimsWalk();
  desMan.EndClaimsWalk();
  desMan.Destruct(parent, moved);
  assert.equal(desMan._pending.length, 1, "one entry per object");
  desMan.ProcessPendingDeletes();
  assert.equal(moved.__cjs.state, State.PENDING, "its second mark has waited no walk");
});

test("only an ACTIVE child is taken: INDESTRUCTIBLE never ends, by the desMan or the graph; a second hand-over does nothing", () =>
{
  calls.length = 0;
  const desMan = new CjsBlueDesMan(), scene = make("scene");
  const kept = make("kept"), twice = make("twice");

  desMan.SetIndestructible(kept);
  desMan.SetIndestructible(kept);
  desMan.Destruct(scene, kept, { scene });
  desMan.Claim(kept);
  assert.equal(kept.Destruct(), false, "the graph's own Destruct leaves it alone too (bug 5)");
  assert.equal(kept.__cjs.state, State.INDESTRUCTIBLE);

  desMan.Destruct(scene, twice, { scene });
  desMan.Destruct(scene, twice, { scene });
  desMan.Claim(twice);
  assert.equal(twice.__cjs.state, State.DESTRUCTED, "a claim never brings an ended object back");
  assert.deepEqual(calls, [ [ "OnDestruct", "twice", { scene } ], [ "~Thing", "twice" ] ]);

  desMan.Claim(make("never asked"));
});

test("bug 6: ending follows the graph's path: a refusal keeps the object alive", () =>
{
  calls.length = 0;
  const desMan = new CjsBlueDesMan(), scene = make("scene"), parent = make("parent");

  const refusing = make("refusing");
  refusing.OnDestruct = () => false;
  desMan.Destruct(scene, refusing, { scene });
  assert.equal(refusing.__cjs.state, State.ACTIVE, "a root that refuses stays alive");
  desMan.Destruct(parent, refusing);
  desMan.BeginClaimsWalk();
  desMan.EndClaimsWalk();
  desMan.ProcessPendingDeletes();
  assert.equal(refusing.__cjs.state, State.ACTIVE, "a pending one that refuses comes back alive");
  assert.deepEqual(calls, [], "and runs no destructor");
});

test("the pass stops when its time runs out, ends at least one, and keeps going above maxPendingDeletes", () =>
{
  const desMan = new CjsBlueDesMan(), parent = make("parent");
  const things = [ make("a", 3), make("b", 3), make("c", 3), make("d", 3) ];
  for (let i = 0; i < things.length; i++) desMan.Destruct(parent, things[i]);
  desMan.BeginClaimsWalk();
  desMan.EndClaimsWalk();
  const states = () => things.map(thing => thing.__cjs.state);

  desMan.maxTimeForPendingDeletes = 1;
  desMan.ProcessPendingDeletes();
  assert.deepEqual(states(), [ State.DESTRUCTED, State.PENDING, State.PENDING, State.PENDING ]);

  desMan.maxPendingDeletes = 2;
  desMan.ProcessPendingDeletes();
  assert.deepEqual(states(), [ State.DESTRUCTED, State.DESTRUCTED, State.DESTRUCTED, State.PENDING ],
    "above the maximum it ends past its time until under it");

  desMan.maxTimeForPendingDeletes = 0;
  desMan.ProcessPendingDeletes();
  assert.equal(things[3].__cjs.state, State.DESTRUCTED, "zero is no limit");
});

test("ProcessAllPendingDeletes ends every pending object, walked or not, and what ending hands over", () =>
{
  const desMan = new CjsBlueDesMan(), parent = make("parent");
  const child = make("child"), claimed = make("claimed"), owner = make("owner");
  owner.OnDestruct = function (options) { desMan.Destruct(this, child); return Thing.prototype.OnDestruct.call(this, options); };

  desMan.Destruct(parent, owner);
  desMan.Destruct(parent, claimed);
  desMan.Claim(claimed);
  desMan.ProcessAllPendingDeletes();

  assert.equal(owner.__cjs.state, State.DESTRUCTED);
  assert.equal(CjsBlueDesMan.State, State, "one set of states");
  assert.equal(child.__cjs.state, State.DESTRUCTED);
  assert.equal(claimed.__cjs.state, State.ACTIVE);
  assert.deepEqual(desMan._pending, []);
});

test("B-1: an object marked during a claims walk waits for a walk that begins after the mark", () =>
{
  const desMan = new CjsBlueDesMan(), sceneA = make("A"), moved = make("moved");
  desMan.BeginClaimsWalk();
  // the walk has passed scene B; moved goes from A to B
  desMan.Destruct(sceneA, moved);
  // the walk reaches A, where moved no longer is
  desMan.EndClaimsWalk();
  desMan.ProcessPendingDeletes();
  assert.equal(moved.__cjs.state, State.PENDING, "the walk began before the mark, so it says nothing of B");

  desMan.BeginClaimsWalk();
  desMan.EndClaimsWalk();
  desMan.ProcessPendingDeletes();
  assert.equal(moved.__cjs.state, State.DESTRUCTED);
});

test("S-1: an object whose OnDestruct throws comes off the list first, so the rest still end", () =>
{
  calls.length = 0;
  const desMan = new CjsBlueDesMan(), parent = make("parent");
  const throwing = make("throwing"), good = make("good");
  throwing.OnDestruct = () => { throw new Error("boom"); };
  desMan.Destruct(parent, throwing);
  desMan.Destruct(parent, good);
  desMan.BeginClaimsWalk();
  desMan.EndClaimsWalk();
  assert.throws(() => desMan.ProcessPendingDeletes(), /boom/);
  desMan.ProcessPendingDeletes();
  assert.equal(good.__cjs.state, State.DESTRUCTED);
  assert.equal(throwing.__cjs.state, State.ACTIVE, "a throwing OnDestruct leaves it alive, as the graph's Destruct");
  desMan.Claim(throwing);
});

test("N-1: a Claim of the object being ended, from its own OnDestruct, drops no other entry", () =>
{
  const desMan = new CjsBlueDesMan(), parent = make("parent");
  const a = make("a"), b = make("b");
  a.OnDestruct = function (options) { desMan.Claim(this); return Thing.prototype.OnDestruct.call(this, options); };
  desMan.Destruct(parent, a);
  desMan.Destruct(parent, b);
  desMan.BeginClaimsWalk();
  desMan.EndClaimsWalk();
  desMan.ProcessPendingDeletes();
  assert.equal(a.__cjs.state, State.DESTRUCTED);
  assert.equal(b.__cjs.state, State.DESTRUCTED);
});
