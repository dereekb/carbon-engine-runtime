import assert from "node:assert/strict";
import test from "node:test";
import { Copier, ICopier, IRoot, INotify, IInitialize, blue } from "../../npm/dist/blue/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";
import { type } from "../../npm/dist/global/blueexposure/type.js";
import { meta } from "../../npm/dist/global/blueexposure/meta.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";

test("Copier compares stored float bytes instead of AreEqual's tolerance", () =>
{
  class FloatHost extends IRoot
  {
    value = 0;
    vector = new Float32Array(2);
    changes = [];
    _OnNotifyMember(name) { this.changes.push(name); return true; }
  }
  meta.decorateField(FloatHost, "value", type.float32);
  meta.decorateField(FloatHost, "vector", type.vec2);
  be.define({ name: "NativeCopierFloatHost", inherit: [ IRoot ], interfaces: [ INotify ], members: [
    [ be.ATTR, "value", be.PERSIST ], [ be.ATTR, "vector", be.PERSIST ]
  ] })(FloatHost);

  const source = new FloatHost(), dest = new FloatHost();
  source.value = Math.fround(1 + 1e-7);
  dest.value = 1;
  const row = ClassInfo.exposeToBlue(FloatHost).memberTable[0];
  assert.equal(row.variable.AreEqual(row, source.value, dest.value), true, "the native equality tolerance is larger than this change");
  assert.equal(new Copier().CopyTo(source, dest), dest);
  assert.equal(dest.value, source.value);
  assert.deepEqual(dest.changes, [ "value" ]);

  dest.changes.length = 0;
  source.value = -0;
  dest.value = 0;
  new Uint32Array(source.vector.buffer).set([ 0x7fc00001, 0x80000000 ]);
  new Uint32Array(dest.vector.buffer).set([ 0x7fc00002, 0 ]);
  const vector = dest.vector;
  new Copier().CopyTo(source, dest);
  assert.equal(Object.is(dest.value, -0), true);
  assert.equal(dest.vector, vector);
  assert.deepEqual(Array.from(new Uint32Array(dest.vector.buffer)), [ 0x7fc00001, 0x80000000 ]);
  assert.deepEqual(dest.changes, [ "value", "vector" ], "memcmp observes signed zero and distinct NaN payloads");
});

test("Copy<IROOTPTR> releases the temporary before the old child, after assigning the new reference", t =>
{
  const events = [];
  let owner;
  class Child extends IRoot
  {
    value = 0;
    label = "copy";
    Unlock() { events.push([ this.label, owner.child === this ? "held" : "not held" ]); }
  }
  // The old child goes to the desMan where Carbon's dstOld unlocks it (BlueVariable.cpp:419-425).
  const release = blue.desMan.ReleaseChild;
  blue.desMan.ReleaseChild = function (row, child, ...rest)
  {
    events.push([ child.label, owner.child === child ? "held" : "not held" ]);
    return release.call(this, row, child, ...rest);
  };
  t.after(() =>
  {
    delete blue.desMan.ReleaseChild;
    blue.desMan.ProcessAllPendingDeletes();
  });
  meta.decorateField(Child, "value", type.int32);
  be.define({ name: "NativeCopierReleaseChild", inherit: [ IRoot ], members: [ [ be.ATTR, "value", be.PERSIST ] ] })(Child);
  class Owner extends IRoot { child = null; }
  meta.decorateField(Owner, "child", type.rootRef("NativeCopierReleaseChild"));
  be.define({ name: "NativeCopierReleaseOwner", inherit: [ IRoot ], members: [ [ be.ATTR, "child", be.PERSIST ] ] })(Owner);
  const source = new Owner();
  source.child = Object.assign(new Child(), { value: 9, label: "source" });
  owner = new Owner();
  owner.child = Object.assign(new Child(), { label: "old" });
  assert.equal(new Copier().CopyTo(source, owner), owner);
  assert.equal(owner.child.value, 9);
  assert.deepEqual(events, [ [ "copy", "held" ], [ "old", "not held" ] ]);

  events.length = 0;
  owner.child.label = "old failure";
  source.child = null;
  assert.equal(new Copier().CopyTo(source, owner), null);
  assert.equal(owner.child, null);
  assert.deepEqual(events, [ [ "old failure", "not held" ] ]);
});

test("an IInitialize destination is not notified per member and is always initialized (Copier.cpp:138-146, :207-210)", () =>
{
  class Host extends IRoot
  {
    value = 0;
    calls = [];
    Initialize() { this.calls.push("initialize"); return true; }
    _OnNotifyMember() { this.calls.push("notify"); return true; }
  }
  meta.decorateField(Host, "value", type.int32);
  be.define({ name: "NativeCopierSkipInit", inherit: [ IRoot ], interfaces: [ IInitialize, INotify ], members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(Host);
  const source = Object.assign(new Host(), { value: 5 });
  const dest = new Copier().CopyTo(source);
  assert.equal(dest.value, 5);
  assert.deepEqual(dest.calls, [ "initialize" ]);
  assert.deepEqual(blue.classes.CopyTo(source).calls, [ "initialize" ]);
});

test("a FALLBACK override can supply or clear the destination output", () =>
{
  class Host extends IRoot { value = 0; }
  meta.decorateField(Host, "value", type.int32);
  be.define({ name: "NativeCopierFallbackOutput", inherit: [ IRoot ], members: [ [ be.ATTR, "value", be.PERSIST ] ] })(Host);
  const source = Object.assign(new Host(), { value: 7 });
  const supplied = new Host();
  const copier = new Copier();
  copier.SetCopyOverrideCallback(() => ({ result: ICopier.OverrideResult.FALLBACK, dest: supplied }), null);
  assert.equal(copier.CopyTo(source), supplied);
  assert.equal(supplied.value, 7);
  copier.SetCopyOverrideCallback(() => ({ result: ICopier.OverrideResult.FALLBACK, dest: null }), null);
  const copy = copier.CopyTo(source, supplied);
  assert.notEqual(copy, supplied);
  assert.equal(copy.value, 7);
});

test("an unexposed subclass copies through its inherited native ClassType factory", () =>
{
  class Base extends IRoot { value = 0; }
  meta.decorateField(Base, "value", type.int32);
  be.define({ name: "NativeCopierInheritedClassType", inherit: [ IRoot ], members: [ [ be.ATTR, "value", be.PERSIST ] ] })(Base);
  class Child extends Base { privateValue = 42; }
  const source = Object.assign(new Child(), { value: 11 });
  const copy = new Copier().CopyTo(source);
  assert.equal(copy.constructor, Base);
  assert.equal(copy.value, 11);
  assert.equal(Object.hasOwn(copy, "privateValue"), false);
});

// Part declares rows, so it has its table, and Derived reaches Part's IID through EXPOSURE_CHAINTO, as
// QueryThisInterface walks mParentClassInfo (BlueClasses.cpp:376-400); Wrong, which has no chain, does not.
test("values copying accepts a chained class by its exposure table, as native copying does", () =>
{
  class Part { value = 0; weight = 0; }
  meta.decorateField(Part, "value", type.int32);
  meta.decorateField(Part, "weight", type.float32);
  meta.define(Part, { name: "ValuesCopierPart", members: [ [ meta.ATTR, "value", meta.PERSIST ], [ meta.ATTR, "weight", meta.PERSIST ] ] });
  class Derived extends Part { extra = ""; }
  meta.decorateField(Derived, "extra", type.string);
  meta.define(Derived, { name: "ValuesCopierDerived", chainTo: Part, members: [ [ meta.ATTR, "extra", meta.PERSIST ] ] });
  class Wrong { value = 0; }
  meta.decorateField(Wrong, "value", type.int32);
  meta.define(Wrong, { name: "ValuesCopierWrong", members: [ [ meta.ATTR, "value", meta.PERSIST ] ] });
  class Owner { child = null; second = null; }
  meta.decorateField(Owner, "child", type.rootRef("ValuesCopierPart"));
  meta.decorateField(Owner, "second", type.rootRef("ValuesCopierPart"));
  meta.define(Owner, { name: "ValuesCopierOwner", members: [
    [ meta.ATTR, "child", meta.PERSIST ], [ meta.ATTR, "second", meta.PERSIST ]
  ] });
  const source = new Owner();
  source.child = source.second = Object.assign(new Derived(), { value: 6, weight: 0.5, extra: "kept" });
  const native = new Copier();
  assert.equal(native._QueryInterface(source.child, Part), source.child);
  const copier = new Copier();
  const copy = copier.CopyTo(source);
  assert.equal(copy.child.constructor, Derived);
  assert.notEqual(copy.child, source.child);
  assert.equal(copy.child, copy.second);
  assert.equal(copy.child.value, 6);
  assert.equal(copy.child.weight, 0.5, "an authored weight is copied");
  assert.equal(copy.child.extra, "kept");
  assert.equal(Object.hasOwn(copy.child, "__cjs"), false, "copying creates no lifetime state on a plain values class");
  assert.equal(copier._QueryInterface(new Wrong(), Part), null);
  assert.equal(native._QueryInterface(new Wrong(), Part), null, "a class hierarchy alone is not acceptance");
});

test("structure-list copies retain record storage and do not invoke per-record initialization", () =>
{
  let initialized = 0;
  class Record
  {
    position = new Float32Array(3);
    weight = 0;
    name = "";
    Initialize() { initialized++; return true; }
  }
  meta.decorateField(Record, "position", meta.struct.FLOAT32_3(0));
  meta.decorateField(Record, "weight", meta.struct.FLOAT32_1(12));
  meta.decorateField(Record, "name", meta.struct.SHAREDSTRING_1(16));
  meta.struct.define({ size: 24 })(Record);
  meta.define(Record, { name: "NativeCopierStructureRecord", interfaces: [ IInitialize ] });
  class Owner extends IRoot { records = new BlueStructureList(Record); }
  meta.decorateField(Owner, "records", type.structList("NativeCopierStructureRecord"));
  be.define({ name: "NativeCopierStructureOwner", inherit: [ IRoot ], members: [
    [ be.ATTR, "records", be.PERSIST ]
  ] })(Owner);
  const source = new Owner(), dest = new Owner();
  source.records.push(Object.assign(new Record(), { weight: 0.75, name: "first" }), new Record());
  source.records[0].position.set([ 1, 2, 3 ]);
  dest.records.push(new Record());
  const records = dest.records, record = records[0], position = record.position;
  assert.equal(new Copier().CopyTo(source, dest), dest);
  assert.equal(dest.records, records);
  assert.equal(records[0], record);
  assert.equal(record.position, position);
  assert.deepEqual(Array.from(position), [ 1, 2, 3 ]);
  assert.equal(record.weight, 0.75);
  assert.equal(record.name, "first");
  assert.notEqual(records[1], source.records[1]);
  assert.equal(initialized, 0, "Carbon assigns packed records without invoking Copier on them");
  source.records.length = 0;
  assert.equal(new Copier().CopyTo(source, dest), dest);
  assert.equal(records.length, 0);
});

test("native Copier retains failed allocations in its memo until a successful outer copy clears it", () =>
{
  // Copier.cpp:112-129 returns on false before clearing mPointers. Native smart-pointer releases still occur.
  // This verifies the donor control flow, not native dangling-pointer behavior; our Unlock is deferred.
  let initialized = 0, acquired = 0;
  const released = [];
  class Host extends IRoot
  {
    value = 0;
    Lock() { acquired++; }
    Unlock() { released.push(this); }
    Initialize() { initialized++; return false; }
  }
  meta.decorateField(Host, "value", type.int32);
  be.define({ name: "NativeCopierFailedMemo", inherit: [ IRoot ], interfaces: [ IInitialize ], members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(Host);
  const source = Object.assign(new Host(), { value: 8 }), copier = new Copier();
  assert.equal(copier.CopyTo(source), null);
  assert.equal(initialized, 1);
  assert.equal(released.length, 2, "initialization interface and newly allocated destination locals are released");
  const failed = released[0];
  assert.equal(released[1], failed);
  const priorAcquisitions = acquired;
  assert.equal(copier.CopyTo(source), failed, "a native memo hit does not retry the failed copy");
  assert.equal(initialized, 1);
  assert.equal(acquired, priorAcquisitions + 1, "memo return acquires its result");
});
