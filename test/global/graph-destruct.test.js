import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { ClassInfoCompile } from "../../src/global/blueexposure/ClassInfoCompile.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { ICjsGraphRoot } from "../../src/global/graph/ICjsGraphRoot.js";
import { CjsGraphState } from "../../src/global/graph/CjsGraphState.js";
import { getGraphClassInfo } from "../../src/global/graph/graphClassInfo.js";
import { meta, type } from "../../src/global/blueexposure/index.js";
import { blue } from "../../src/blue/index.js";

test("Destruct calls the most derived OnDestruct, which reaches its parents through super, arguments intact", () =>
{
  const calls = [], argument = new Set();
  class Base extends ICjsGraphRoot
  {
    values = [ 1, 2 ];
    OnDestruct(value) { calls.push([ "base", this.values.length, value ]); return super.OnDestruct(value); }
  }
  class Middle extends Base
  {
    OnDestruct(value) { calls.push([ "middle", this.values.length, value ]); return super.OnDestruct(value); }
  }
  class Derived extends Middle
  {
    OnDestruct(value) { calls.push([ "derived", this.values.length, value ]); return super.OnDestruct(value); }
  }
  meta.define({ name: "DestructBase" })(Base);
  meta.define({ name: "DestructMiddle", inherit: [ Base ] })(Middle);
  meta.define({ name: "DestructDerived", inherit: [ Middle ] })(Derived);
  const object = new Derived();
  object.Destruct(argument);
  assert.deepEqual(calls, [ [ "derived", 2, argument ], [ "middle", 2, argument ], [ "base", 2, argument ] ]);
  assert.deepEqual(object.values, [ 1, 2 ]);
  assert.equal(object.IsDestructed(), true);
  assert.equal(new Base().OnDestruct(), true, "the root's own OnDestruct answers true");
});

test("Destruct runs once: it answers true, moves the state, and a second call answers false", () =>
{
  const calls = [], seen = [];
  class Owner extends ICjsGraphRoot
  {
    OnDestruct(options) { calls.push([ "OnDestruct", options ]); seen.push(this.IsDestructed()); return super.OnDestruct(options); }
  }
  Owner.prototype._Destructor = function () { calls.push("~Owner"); seen.push(this.__cjs.state); };
  meta.define({ name: "OnceOwner" })(Owner);
  const object = new Owner(), options = { reason: "test" };
  assert.equal(object.Destruct(options), true);
  assert.deepEqual(calls, [ [ "OnDestruct", options ], "~Owner" ]);
  assert.deepEqual(seen, [ false, CjsGraphState.State.DESTRUCTED ], "alive while OnDestruct runs, DESTRUCTED while the destructors run");
  assert.equal(object.__cjs.state, CjsGraphState.State.DESTRUCTED);
  assert.equal(object.IsDestructed(), true);

  assert.equal(object.Destruct(options), false);
  assert.equal(blue.desMan.FinalDelete(object), false);
  assert.equal(calls.length, 2, "nothing runs again");
});

test("an OnDestruct that answers false refuses: no state changes and no destructor runs", () =>
{
  let destructed = 0, refuse = true;
  class Shared extends ICjsGraphRoot { OnDestruct(options) { return refuse ? false : super.OnDestruct(options); } }
  Shared.prototype._Destructor = function () { destructed++; };
  meta.define({ name: "RefusingShared" })(Shared);
  const object = new Shared();
  assert.equal(object.Destruct(), false);
  assert.equal(object.Destruct(), false);
  assert.equal(object.__cjs, null, "a refusal creates no state");
  assert.equal(object.IsDestructed(), false);
  assert.equal(destructed, 0);

  // Its manager still ends it through FinalDelete, which leaves it ended; Destruct ends a fresh one once nothing refuses.
  blue.desMan.FinalDelete(object);
  assert.equal(destructed, 1);
  assert.equal(object.IsDestructed(), true);
  assert.equal(object.Destruct(), false);
  refuse = false;
  assert.equal(new Shared().Destruct(), true);
  assert.equal(destructed, 2);
});

test("only an answer of exactly false refuses", () =>
{
  let destructed = 0;
  class Quiet extends ICjsGraphRoot { OnDestruct() {} }
  Quiet.prototype._Destructor = function () { destructed++; };
  meta.define({ name: "QuietOwner" })(Quiet);
  assert.equal(new Quiet().Destruct(), true);
  assert.equal(destructed, 1);
});

test("an OnDestruct that throws leaves the object alive; a destructor that throws leaves it DESTRUCTED and rethrows", () =>
{
  let fail = true, destructed = 0;
  class Fragile extends ICjsGraphRoot { OnDestruct(options) { if (fail) throw new Error("hook failure"); return super.OnDestruct(options); } }
  Fragile.prototype._Destructor = function () { destructed++; };
  meta.define({ name: "FragileOwner" })(Fragile);
  const object = new Fragile();
  assert.throws(() => object.Destruct(), /hook failure/);
  assert.equal(object.IsDestructed(), false);
  assert.equal(destructed, 0);
  fail = false;
  assert.equal(object.Destruct(), true, "it can be destructed once the hook succeeds");

  class Broken extends ICjsGraphRoot {}
  Broken.prototype._Destructor = function () { throw new Error("destructor failure"); };
  meta.define({ name: "BrokenOwner" })(Broken);
  const broken = new Broken();
  assert.throws(() => broken.Destruct(), /destructor failure/);
  assert.equal(broken.__cjs.state, CjsGraphState.State.DESTRUCTED, "never left half-destroyed");
  assert.equal(broken.IsDestructed(), true);
  assert.equal(broken.Destruct(), false, "a retry answers false");
});

test("an object with no __cjs field gains no state from FinalDelete, and a re-entrant FinalDelete answers false", () =>
{
  const answers = [];
  class Plain { value = 1; }
  Plain.prototype._Destructor = function () { answers.push(blue.desMan.FinalDelete(this)); };
  meta.define({ name: "StatelessPlain" })(Plain);
  const object = new Plain();
  assert.equal(Object.hasOwn(object, "__cjs"), false);
  assert.equal(blue.desMan.FinalDelete(object), true);
  assert.deepEqual(answers, [ false ]);
  assert.equal(Object.hasOwn(object, "__cjs"), false);
  assert.equal(blue.desMan.FinalDelete(object), false);
});

test("a root has no state until the graph is asked, and IsDestructed reads it without creating one", () =>
{
  class Rooted extends ICjsGraphRoot {}
  meta.define({ name: "DestructStateRooted" })(Rooted);
  const object = new Rooted();
  assert.equal(Object.hasOwn(object, "__cjs"), true);
  assert.equal(object.__cjs, null);
  assert.equal(object.IsDestructed(), false);
  assert.equal(object.__cjs, null);

  const state = CjsGraph.getState(object);
  assert.equal(state.constructor, CjsGraphState);
  assert.equal(object.__cjs, state);
  assert.equal(CjsGraph.getState(object), state, "one state per object");
  assert.deepEqual({ ...state }, { state: CjsGraphState.State.ACTIVE, prepared: false, guid: 0, weak: null, wrapper: null, walkCost: 0 });
  assert.deepEqual(CjsGraphState.State, { INDESTRUCTIBLE: -1, ACTIVE: 0, PENDING: 1, DESTRUCTED: 2 });
  assert.equal(object.IsDestructed(), false);

  state.prepared = true;
  assert.equal(object.IsDestructed(), false, "prepared is apart from the state");
  state.state = CjsGraphState.State.PENDING;
  assert.equal(object.IsDestructed(), false, "a pending object may still be claimed");
  state.state = CjsGraphState.State.INDESTRUCTIBLE;
  assert.equal(object.IsDestructed(), false);
  state.state = CjsGraphState.State.DESTRUCTED;
  assert.equal(object.IsDestructed(), true);
});

test("the runner calls each level's destructor once, derived first, and no OnDestruct", () =>
{
  const calls = [];
  class A {} class B {} class C {}
  class D extends ICjsGraphRoot { OnDestruct(options) { calls.push("D.OnDestruct"); return super.OnDestruct(options); } }
  A.prototype._Destructor = function (...args) { calls.push([ "~A", this.constructor, args.length ]); };
  meta.define({ name: "RunnerA" })(A);
  meta.define({ name: "RunnerB", inherit: [ A ] })(B);
  C.prototype._Destructor = function () { calls.push("~C"); };
  meta.define({ name: "RunnerC", inherit: [ A ] })(C);
  D.prototype._Destructor = function () { calls.push("~D"); };
  meta.define({ name: "RunnerD", inherit: [ B, C ] })(D);

  const object = new D();
  CjsGraph.finalDelete(object);
  assert.deepEqual(calls, [ "~D", "~C", [ "~A", D, 0 ] ]);
  assert.equal(object.__cjs, null, "the runner creates and sets no state");
  assert.equal(object.IsDestructed(), false);

  CjsGraph.finalDelete(object);
  assert.equal(calls.length, 6, "the runner keeps no record of having run");
  assert.doesNotThrow(() => CjsGraph.finalDelete({}), "an object whose class has no record has no destructor to run");
});

test("Destruct runs OnDestruct once with the arguments, then every level's destructor with none", () =>
{
  const calls = [];
  class Base extends ICjsGraphRoot { OnDestruct(value) { calls.push([ "Base.OnDestruct", value ]); return super.OnDestruct(value); } }
  class Middle extends Base {}
  class Derived extends Middle { OnDestruct(value) { calls.push([ "Derived.OnDestruct", value ]); return super.OnDestruct(value); } }
  Base.prototype._Destructor = function (...args) { calls.push([ "~Base", args.length ]); };
  meta.define({ name: "ChainBase" })(Base);
  meta.define({ name: "ChainMiddle", inherit: [ Base ] })(Middle);
  Derived.prototype._Destructor = function (...args) { calls.push([ "~Derived", args.length ]); };
  meta.define({ name: "ChainDerived", inherit: [ Middle ] })(Derived);
  new Derived().Destruct(7);
  assert.deepEqual(calls, [ [ "Derived.OnDestruct", 7 ], [ "Base.OnDestruct", 7 ], [ "~Derived", 0 ], [ "~Base", 0 ] ]);

  // A class with no OnDestruct anywhere is asked for none.
  class Plain {}
  Plain.prototype._Destructor = function () { calls.push("~Plain"); };
  meta.define({ name: "ChainPlain" })(Plain);
  calls.length = 0;
  CjsGraph.destruct(new Plain(), 7);
  assert.deepEqual(calls, [ "~Plain" ]);
});

test("a destructor is a function or null, and a lifetime record keeps it", () =>
{
  const calls = [];
  class Owner {} class Late {}
  assert.throws(() => CjsGraph.defineLifetime(Owner, { name: "DestructorOwner", destructor: true }), /destructor must be a function or null/);

  const destructor = function() { calls.push("~Owner"); };
  const info = CjsGraph.defineLifetime(Owner, { name: "DestructorOwner", destructor });
  assert.equal(CjsGraph.defineLifetime(Owner, { name: "DestructorOwner", destructor }), info);
  CjsGraph.finalDelete(new Owner());

  // A destructor that arrives later replaces the cached levels.
  CjsGraph.defineLifetime(Late, { name: "DestructorLate" });
  const late = new Late();
  CjsGraph.finalDelete(late);
  CjsGraph.defineLifetime(Late, { name: "DestructorLate", bases: [ Owner ], destructor() { calls.push("~Late"); } });
  CjsGraph.finalDelete(late);
  assert.deepEqual(calls, [ "~Owner", "~Late", "~Owner" ]);
});

test("an object with no __cjs field is not destructed, and asking adds nothing to it", () =>
{
  const plain = Object.seal({ value: 1 });
  assert.equal(CjsGraph.isDestructed(plain), false);
  assert.equal(Object.hasOwn(plain, "__cjs"), false);
});

test("diamond and repeated base declarations put every derived hook before shared ancestors", () =>
{
  const calls = [];
  class A {} class B {} class C {} class D {}
  A.prototype._Destructor = function () { calls.push("A"); };
  meta.define({ name: "DestructDiamondA" })(A);
  B.prototype._Destructor = function () { calls.push("B"); };
  meta.define({ name: "DestructDiamondB", inherit: [ A ] })(B);
  C.prototype._Destructor = function () { calls.push("C"); };
  meta.define({ name: "DestructDiamondC", inherit: [ A ] })(C);
  D.prototype._Destructor = function () { calls.push("D"); };
  meta.define({ name: "DestructDiamondD", inherit: [ B, C, B ] })(D);
  blue.desMan.FinalDelete(new D());
  assert.deepEqual(calls, [ "D", "C", "B", "A" ]);
});

test("destructors follow the base list, never the exposure chain or method lookup", () =>
{
  let calls = 0;
  class Parent { _Destructor() { calls++; } }
  class Child extends Parent {}
  class ExposureOnly {}
  ExposureOnly.prototype._Destructor = function () { throw new Error("not ancestry"); };
  meta.define({ name: "DestructExposureOnly" })(ExposureOnly);
  meta.define({ name: "DestructParent" })(Parent);
  meta.define({ name: "DestructChild", inherit: [ Parent ], chainTo: ExposureOnly })(Child);
  blue.desMan.FinalDelete(new Child());
  assert.equal(calls, 1, "Child inherits the method but has no destructor of its own");
});

test("malformed ancestry fails when the record compiles; malformed definitions fail where they are written", () =>
{
  class A {} class B {}
  const onDestruct = () => assert.fail("partial teardown");

  // A base may be defined after the class that lists it; a cycle fails when the record compiles.
  A.prototype._Destructor = onDestruct;
  meta.define({ name: "DestructCycleA", inherit: [ B ] })(A);
  meta.define({ name: "DestructCycleB", inherit: [ A ] })(B);
  assert.throws(() => blue.desMan.FinalDelete(new A()), /cycle/i);
  assert.throws(() => blue.desMan.FinalDelete(new B()), /cycle/i);

  assert.throws(() => CjsGraph.defineLifetime(B, { onDestruct: null }), /not a definition key/);
});

test("lifetime no longer requires or accepts a capability declaration", () =>
{
  const calls = [];
  class Value { _Destructor() { calls.push("value"); } }
  meta.define({ name: "NoCapabilityValue" })(Value);
  blue.desMan.FinalDelete(new Value());
  assert.deepEqual(calls, ["value"]);
  assert.equal(Object.hasOwn(ClassInfoCompile, "Capability"), false);
  class Obsolete {}
  assert.throws(() => meta.define({ name: "ObsoleteCapability", capabilities: ["destruct"] })(Obsolete), /capabilities/);
});

test("hook errors propagate without releasing an undeclared field", () =>
{
  class Broken { held = { value: 1 }; }
  Broken.prototype._Destructor = function () { throw new Error("hook failure"); };
  meta.define({ name: "DestructBroken" })(Broken);
  const object = new Broken();
  assert.throws(() => blue.desMan.FinalDelete(object), /hook failure/);
  assert.deepEqual(object.held, { value: 1 });
});

test("a lifetime-only record is no class the graph walks", () =>
{
  const calls = [];
  class Owner { value = 3; }
  CjsGraph.defineLifetime(Owner, { name: "LifetimeOnly", destructor() { calls.push(this.value); } });
  assert.equal(ClassInfo.getData(Owner).exposed, false);
  assert.throws(() => getGraphClassInfo(Owner), /Unknown graph class/);
  CjsGraph.finalDelete(new Owner());
  assert.deepEqual(calls, [ 3 ]);
});

test("Destruct leaves an INDESTRUCTIBLE object alone and ends a PENDING one", () =>
{
  const calls = [];
  class Held extends ICjsGraphRoot { OnDestruct(options) { calls.push("OnDestruct"); return super.OnDestruct(options); } }
  Held.prototype._Destructor = function () { calls.push("~Held"); };
  meta.define({ name: "DestructStateHeld" })(Held);
  class Holder { held = null; }
  meta.decorateField(Holder, "held", type.rootRef(Held));
  meta.define({ name: "DestructStateHolder" })(Holder);

  const kept = new Held();
  blue.desMan.SetIndestructible(kept);
  assert.equal(kept.Destruct(), false);
  assert.equal(kept.__cjs.state, CjsGraphState.State.INDESTRUCTIBLE);
  assert.deepEqual(calls, []);

  const pending = new Held(), holder = new Holder();
  holder.held = pending;
  blue.desMan.DestructChild({ parent: holder, member: "held", child: pending });
  assert.equal(pending.__cjs.state, CjsGraphState.State.PENDING);
  assert.equal(pending.Destruct(), true);
  assert.equal(pending.__cjs.state, CjsGraphState.State.DESTRUCTED);
  assert.deepEqual(calls, [ "OnDestruct", "~Held" ]);
});
