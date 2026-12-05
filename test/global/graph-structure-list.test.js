import assert from "node:assert/strict";
import test from "node:test";
import { meta } from "../../src/global/blueexposure/meta.js";
import { type } from "../../src/global/blueexposure/type.js";
import { exposure as be } from "../../src/global/blueexposure/be.js";
import { IRoot } from "../../src/blue/exposure/IRoot.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { BlueStructureList } from "../../src/blue/exposure/BlueStructureList.js";
import { GraphReader } from "../../src/blue/formats/graph/GraphReader.js";
import { GraphWriter } from "../../src/blue/formats/graph/GraphWriter.js";
import { YamlReader } from "../../src/blue/formats/yaml/YamlReader.js";
import { YamlWriter } from "../../src/blue/formats/yaml/YamlWriter.js";

class ScalarRow { byte = 0; flag = false; text = ""; single = 0; vector = new Float32Array(3); }
const scalarFields = [["byte", "UBYTE_1", 0], ["flag", "BOOL8_1", 1], ["text", "SHAREDSTRING_1", 8], ["single", "FLOAT32_1", 16], ["vector", "FLOAT32_3", 20]];
for (const [name, kind, offset] of scalarFields) meta.decorateField(ScalarRow, name, meta.struct[kind](offset));
meta.struct.define({ size: 32 })(ScalarRow);
meta.define({ name: "GraphStructureScalarRowTest" })(ScalarRow);

class StructureOwner extends IRoot
{
  list = new BlueStructureList(ScalarRow);
  notifications = [];
  _OnNotifyMember(name) { this.notifications.push([name, this.list.GetSize()]); }
}
meta.decorateField(StructureOwner, "list", type.structList("GraphStructureScalarRowTest"));
be.define({ name: "GraphStructureOwnerTest", interfaces: [INotify], members: [[be.ATTR, "list", be.PERSIST | be.NOTIFY]] })(StructureOwner);

function row(values = {})
{
  return Object.assign(new ScalarRow(), { byte: 255, flag: true, text: "name", single: 1.5, vector: Float32Array.of(1, -2, 3.5) }, values);
}

test("an owner-held structure list writes named records of every layout field and reads them back into the held list", () =>
{
  const source = new StructureOwner();
  source.list.Append(row());
  const writer = new GraphWriter();
  const values = writer.WriteObject(source, { full: true });
  assert.deepEqual(values.list, [{ byte: 255, flag: true, text: "name", single: 1.5, vector: [1, -2, 3.5] }]);
  let held;
  const restored = new GraphReader().CreateObjectFromString(writer.WriteObjectToString(source, { full: true }), null,
    { onCreated: owner => { held = owner.list; } });
  assert.equal(restored.list, held);
  assert.equal(restored.list.GetAt(0).constructor, ScalarRow);
  assert.deepEqual(restored.list.GetAt(0), source.list.GetAt(0));
  assert.deepEqual(restored.notifications, [["list", 1]]);
  assert.equal(new YamlWriter().WriteObjectToString(restored), new YamlWriter().WriteObjectToString(source));
  values.list[0].vector[0] = 99;
  assert.equal(source.list.GetAt(0).vector[0], 1);
});

test("reading appends without clearing and suppresses then restores the list observer", () =>
{
  const changes = [], observer = { OnStructureListModified: (...args) => changes.push(args) };
  const input = { _type: "GraphStructureOwnerTest", list: [{ byte: 1 }] };
  let held;
  const restored = new GraphReader().CreateObject(input, null, { onCreated: owner =>
  {
    held = owner.list;
    held.Append(row());
    held.SetNotify(observer);
  } });
  assert.equal(restored.list, held);
  assert.deepEqual(held.map(record => record.byte), [255, 1]);
  assert.deepEqual(changes, []);
  assert.deepEqual(restored.notifications, [["list", 2]]);
  held.Append(row());
  assert.equal(changes.length, 1);
});

test("structure-list failure retains earlier appends and restores the observer even on error", () =>
{
  const input = { _type: "GraphStructureOwnerTest", list: [{ byte: 1 }, { byte: "invalid" }] };
  let held;
  const changes = [], observer = { OnStructureListModified: (...args) => changes.push(args) };
  assert.throws(() => new GraphReader().CreateObject(input, null, { onCreated: owner =>
  {
    held = owner.list;
    held.SetNotify(observer);
  } }), /Invalid value for byte/);
  assert.equal(held.GetSize(), 1);
  assert.deepEqual(changes, []);
  held.Append(row());
  assert.equal(changes.length, 1);
});

test("records must be bags of the layout's fields", () =>
{
  const reader = new GraphReader();
  for (const list of [{}, [1], [{ extra: 1 }]])
    assert.throws(() => reader.CreateObject({ _type: "GraphStructureOwnerTest", list }), /structure/);
  assert.throws(() => reader.CreateObject({ _type: "GraphStructureOwnerTest", list: [{ vector: [1, 2] }] }), /Expected 3/);
  assert.equal(reader.CreateObject({ _type: "GraphStructureOwnerTest", list: [] }).list.GetSize(), 0);
});

test("Graph and Red agree on byte overflow, integer bool and non-finite float", () =>
{
  const layout = scalarFields.map(([name, kind, offset]) => [name, { UBYTE_1: 8, BOOL8_1: 7, SHAREDSTRING_1: 5, FLOAT32_1: 4, FLOAT32_3: 68 }[kind], offset]);
  const graph = new GraphReader().CreateObject({ _type: "GraphStructureOwnerTest", list: [{ byte: 256, flag: 1, text: "value", single: Infinity, vector: [1, 2, 3] }] });
  const yaml = `type: GraphStructureOwnerTest\nlist:\n  structure: ${JSON.stringify(layout)}\n  items: [[256, 1, value, Infinity, [1, 2, 3]]]\n`;
  const red = new YamlReader().CreateObjectFromString(yaml);
  assert.deepEqual(graph.list.GetAt(0), red.list.GetAt(0));
  assert.deepEqual({ ...graph.list.GetAt(0), vector: Array.from(graph.list.GetAt(0).vector) }, { byte: 0, flag: true, text: "value", single: 0, vector: [1, 2, 3] });
});

test("a structure-list property keeps its storage and reaches the native property setter", () =>
{
  class PropertyOwner extends IRoot
  {
    held = new BlueStructureList(ScalarRow);
    assignments = [];
    get list() { return this.held; }
    set list(value) { this.assignments.push(value); this.held = value; }
  }
  meta.decorateField(PropertyOwner, "list", type.structList("GraphStructureScalarRowTest"));
  be.define({ name: "GraphStructurePropertyOwnerTest", members: [[be.PROP_PERSISTED, "list"]] })(PropertyOwner);
  let held;
  const restored = new GraphReader().CreateObject({ _type: "GraphStructurePropertyOwnerTest", list: [{ byte: 3 }] }, null,
    { onCreated: owner => { held = owner.list; } });
  assert.equal(restored.list, held);
  assert.deepEqual(restored.assignments, [held]);
  assert.equal(held.GetAt(0).byte, 3);
});

test("non-finite floats survive JSON as text before the reader sanitizes them; values keep the number", () =>
{
  const source = new StructureOwner();
  source.list.Append(row({ single: Infinity }));
  const writer = new GraphWriter();
  assert.equal(writer.WriteObject(source).list[0].single, Infinity);
  const text = writer.WriteObjectToString(source);
  assert.match(text, /"single":"Infinity"/);
  assert.equal(new GraphReader().CreateObjectFromString(text).list.GetAt(0).single, 0);
});
