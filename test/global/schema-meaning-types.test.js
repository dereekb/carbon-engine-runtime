import assert from "node:assert/strict";
import test from "node:test";
import { meta, type } from "../../src/global/blueexposure/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";

import { classRows, rowTypeFacts } from "../support/classRows.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";
import { EDITFLAGS, VARTYPE } from "../../src/global/consts/blue.js";
import { ClassInfoUI } from "../../src/global/blueexposure/ClassInfoUI.js";
import { VarEntryUI } from "../../src/global/blueexposure/VarEntryUI.js";
import { exposure as be } from "#be";
import { fieldDecorator, memberFacts } from "../../src/global/blueexposure/type.js";
const { fieldRow, memberRows } = classRows(ClassInfo);



test("semantic type decorators nothing used are gone; Carbon's math types remain", () =>
{
  for (const removed of [ "rgb", "rgba", "linear", "local", "world", "translation", "rotation", "scale", "mixed" ])
    assert.equal(type[removed], undefined, removed);
  for (const kept of [ "color", "quat", "vec2", "vec3", "vec4", "mat4" ]) assert.equal(typeof type[kept], "function", kept);
});

test("Stage-3, decorator calls and manual declarations agree for compound flags and component labels", () =>
{
  const definitions = {};
  definitions.flags = type.flags({ A: 1, B: 2 });
  definitions.words = type.uint32Array;
  definitions.packed = [type.vec4, meta.ui({
    components: ["speed", "size", "opacity", "age"],
    description: "Particle channels"
  })];
  class Manual {}
  const members = [ [ be.ATTR, "packed", be.READWRITE ] ];
  for (const [name, decorators] of Object.entries(definitions))
    meta.decorateField(Manual, name, ...(Array.isArray(decorators) ? decorators : [decorators]));
  meta.define(Manual, { name: "MeaningManual", members });
  // In decorator syntax the row is a line of the bag; the member's decorators declare its type and UI.
  class Decorated {}
  const metadata = {};
  for (const [name, decorators] of Object.entries(definitions))
  {
    for (const decorator of Array.isArray(decorators) ? decorators : [decorators])
      decorator(undefined, { kind: "field", name, metadata, addInitializer() {} });
  }
  meta.define({ name: "MeaningStage3", members })(Decorated, { kind: "class", metadata });
  class Applied {}
  for (const [name, decorators] of Object.entries(definitions))
    for (const decorator of Array.isArray(decorators) ? decorators : [decorators]) decorator(Applied.prototype, name);
  meta.define(Applied, { name: "MeaningApplied", members });
  // Each row's facts without its owner (the three classes differ).
  const records = Type => memberRows(Type).map(row => ({ name: row.name, key: row.key, index: row.index, role: row.role,
    type: rowTypeFacts(row), flags: row.flags, editFlags: row.editFlags, origin: row.origin, enumType: row.enumType }));
  assert.deepEqual(records(Decorated), records(Manual));
  assert.deepEqual(records(Applied), records(Manual));
  const flags = fieldRow(Manual, "flags");
  assert.equal(VarEntry.typeNameOf(flags), "uint32");
  assert.equal((flags.flags & EDITFLAGS.FLAGS) !== 0, true);
  const holder = { value: 0 };
  // Native ULONG rejects a negative input; the retired descriptor normalizer wrapped it.
  assert.equal(flags.variable.ConvertFromValues(flags, holder, "value", -1), false);
  assert.equal(holder.value, 0);
  assert.equal(flags.variable.ConvertFromValues(flags, holder, "value", 4294967295), true);
  assert.equal(holder.value, 4294967295);
  const packed = fieldRow(Manual, "packed");
  for (const Type of [ Manual, Decorated, Applied ])
  {
    const ui = ClassInfoUI.getData(Type).members.find(member => member.name === "packed").ui;
    assert.deepEqual(ui.components, {x:{name:"speed"},y:{name:"size"},z:{name:"opacity"},w:{name:"age"}});
    assert.equal(ui.description, "Particle channels");
  }
});

test("object pointers are Carbon's rootRef and rootWeak; the retired kinds fail where they are declared", () =>
{
  for (const retired of [ "model", "objectRef", "weakRef" ]) assert.equal(type[retired], undefined);
  class Pointers {}
  meta.decorateField(Pointers, "strong", type.rootRef("RetiredKindsPointers"));
  meta.decorateField(Pointers, "weak", type.object.weak("RetiredKindsPointers"));
  meta.define(Pointers, { name: "RetiredKindsPointers" });
  assert.equal(VarEntry.typeNameOf(fieldRow(Pointers, "strong")), "rootRef");
  assert.equal(VarEntry.typeNameOf(fieldRow(Pointers, "weak")), "rootWeak");
  assert.equal(fieldRow(Pointers, "weak").type, VARTYPE.IROOTWEAKREF);
  for (const [ type, message ] of [
    [ { kind: "objectRef", className: "X" }, /"objectRef" is retired; Carbon's name is "rootRef"/ ],
    [ { kind: "model", className: "X" }, /"model" is retired; Carbon's name is "rootRef"/ ],
    [ { kind: "weakRef", className: "X" }, /"weakRef" is retired; Carbon's name is "rootWeak"/ ],
    [ { kind: "list", itemType: { kind: "objectRef", className: "X" } }, /"objectRef" is retired/ ]
  ])
  {
    // Refused where the type is written, before any class takes it.
    assert.throws(() => fieldDecorator("type", type), message);
  }
});

test("component labels require valid explicit declarations; type.custom is gone", () =>
{
  assert.equal(type.custom, undefined);
  assert.equal(Object.hasOwn(meta.ui, "readOnly"), false, "editability is Blue WRITE; Carbon has no read-only annotation");
  assert.throws(() => VarEntryUI.normalizeComponents(["x", 2]), /string labels/);
  assert.throws(() => VarEntryUI.normalizeComponents(["a", "b", "c", "d", "e"]), /four/);
  // A typed array has its trait's VARTYPE, ours from 100 where Carbon has none (graph plan 2.2); Blue's readers refuse ours.
  assert.equal(memberFacts({ kind: "typedArray", arrayType: "Uint32Array" }, "value").type, VARTYPE.UINT32ARRAY);
  assert.equal(memberFacts({ kind: "typedArray", arrayType: "Float32Array", length: 96 }, "value").length, 96);
});

test("abstract methods throw while subclass implementations are preserved", () =>
{
  // meta.requires is retired (ruling 2026-10-17): an abstract method is
  // declared on its class and meta.abstract installs the throwing body.
  class Contract { Existing() { return "existing"; } Missing(_value) {} Second() {} }
  meta.decorateMethod(Contract, "Missing", meta.abstract);
  meta.decorateMethod(Contract, "Second", meta.abstract);
  meta.define(Contract, {name:"NamedRequirementContract"});
  class Consumer extends Contract {}
  meta.define(Consumer, {name:"NamedRequirementConsumer"});
  const value = new Consumer();
  assert.equal(value.Existing(), "existing");
  assert.throws(() => value.Missing(), /NamedRequirementConsumer does not implement NamedRequirementContract\.Missing\(value\)/);
  assert.throws(() => value.Second(), /Second/);
  assert.equal(meta.requires, undefined);
});
