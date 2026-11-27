import assert from "node:assert/strict";
import test from "node:test";
import { meta } from "../../src/global/blueexposure/meta.js";
import { type } from "../../src/global/blueexposure/type.js";
import { exposure as be } from "../../src/global/blueexposure/be.js";
import { BlueStructureDataType as DT } from "../../src/global/consts/blue.js";
import { BlueStructureDefinition } from "../../src/global/blueexposure/BlueStructureDefinition.js";
import { IRoot } from "../../src/blue/exposure/IRoot.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { BlueStructureList } from "../../src/blue/exposure/BlueStructureList.js";
import { GraphReader } from "../../src/blue/formats/graph/GraphReader.js";
import { GraphWriter } from "../../src/blue/formats/graph/GraphWriter.js";
import { YamlReader } from "../../src/blue/formats/yaml/YamlReader.js";
import { YamlWriter } from "../../src/blue/formats/yaml/YamlWriter.js";

const definitions = [
  ["byte", DT.UBYTE_1, 0], ["signedByte", DT.BYTE_1, 1],
  ["short", DT.USHORT_1, 2], ["signedShort", DT.SHORT_1, 4],
  ["integer", DT.INT32_1, 8], ["unsigned", DT.UINT32_1, 12],
  ["single", DT.FLOAT32_3, 16], ["half", DT.FLOAT16_2, 28],
  ["text", DT.SHAREDSTRING_1, 32], ["words", DT.SHAREDSTRING_1 | 32, 40],
  ["vectors", DT.DT_FLOAT32x4 | 32, 56], ["flags", DT.BOOL8_1 | 32, 88]
].map(row => BlueStructureDefinition.create__AllFields(...row));

function makeList()
{
  const list = new BlueStructureList(96);
  list.SetStructureDefinition(definitions);
  return list;
}

function storedRow()
{
  return { byte: 255, signedByte: -128, short: 65535, signedShort: -32768,
    integer: -2147483648, unsigned: 4294967295, single: [1, -2, 3.5],
    half: [BlueStructureList.blueFloat32To16(1.5), BlueStructureList.blueFloat32To16(-2)],
    text: "name", words: ["a", "b"], vectors: [[1, 2, 3, 4], [5, 6, 7, 8]], flags: [true, false] };
}

class StructureOwner extends IRoot
{
  list = makeList();
  notifications = [];
  OnModified(name) { this.notifications.push([name, this.list.GetSize()]); }
}
meta.decorateField(StructureOwner, "list", type.object.embed("IBlueStructureList"));
be.define({ name: "GraphStructureOwnerTest", interfaces: [INotify], members: [[be.ATTR, "list", be.PERSIST | be.NOTIFY]] })(StructureOwner);

function bag(items = null)
{
  const owner = new StructureOwner();
  owner.list.Append(storedRow());
  const result = new GraphWriter().WriteObject(owner, { full: true });
  if (items !== null) result.list.items = items;
  return result;
}

test("actual owner-held structure lists use their layout and named records through JSON", () =>
{
  const source = new StructureOwner();
  source.list.Append(storedRow());
  const writer = new GraphWriter(), reader = new GraphReader();
  const values = writer.WriteObject(source, { full: true });
  assert.deepEqual(values.list.structure, definitions.map(member => [member.name, member.dataType, member.offset]));
  assert.deepEqual(Object.keys(values.list.items[0]), definitions.map(member => member.name));
  assert.deepEqual(values.list.items[0].half, [1.5, -2]);
  assert.deepEqual(values.list.items[0].flags, [1, 0]);
  let held;
  const restored = reader.CreateObjectFromString(writer.WriteObjectToString(source, { full: true }), null,
    { onCreated: owner => { held = owner.list; } });
  assert.equal(restored.list, held);
  assert.deepEqual(restored.list.GetAt(0), source.list.GetAt(0));
  assert.deepEqual(restored.notifications, [["list", 1]]);
  assert.equal(new YamlWriter().WriteObjectToString(restored), new YamlWriter().WriteObjectToString(source),
    "both real list instances emit identical native Red layout and positional values");
  values.list.items[0].vectors[0][0] = 99;
  assert.equal(source.list.GetAt(0).vectors[0][0], 1);
});

test("reading appends without clearing and suppresses then restores the actual list observer", () =>
{
  const changes = [], observer = { OnStructureListModified: (...args) => changes.push(args) };
  let held;
  const restored = new GraphReader().CreateObject(bag(), null, { onCreated: owner =>
  {
    held = owner.list;
    held.Append(storedRow());
    held.SetNotify(observer);
  } });
  assert.equal(restored.list, held);
  assert.equal(held.GetSize(), 2);
  assert.deepEqual(changes, []);
  assert.deepEqual(restored.notifications, [["list", 2]]);
  held.Append(storedRow());
  assert.equal(changes.length, 1);
});

test("structure-list failure retains earlier appends and restores the observer even on error", () =>
{
  const input = bag();
  input.list.items.push({ ...input.list.items[0], unsigned: "invalid" });
  let held;
  const changes = [], reader = new GraphReader();
  const observer = { OnStructureListModified: (...args) => changes.push(args) };
  assert.throws(() => reader.CreateObject(input, null, { onCreated: owner =>
  {
    held = owner.list;
    held.SetNotify(observer);
  } }), /Invalid value for unsigned/);
  assert.equal(held.GetSize(), 1);
  assert.deepEqual(changes, []);
  held.Append(storedRow());
  assert.equal(changes.length, 1);
  assert.equal(reader.CreateObject(bag()).list.GetSize(), 1);
});

test("name, type, offset and member-count mismatches skip appends but still validate rows", () =>
{
  for (const mismatch of ["name", "type", "offset", "count"])
  {
    const input = bag();
    if (mismatch === "name")
    {
      input.list.structure[0][0] = "renamed";
      input.list.items[0].renamed = input.list.items[0].byte;
      delete input.list.items[0].byte;
    }
    else if (mismatch === "type") input.list.structure[0][1] = DT.USHORT_1;
    else if (mismatch === "offset") input.list.structure[0][2] = 1;
    else
    {
      input.list.structure.pop();
      delete input.list.items[0].flags;
    }
    const restored = new GraphReader().CreateObject(input, null, { onCreated: owner => owner.list.Append(storedRow()) });
    assert.equal(restored.list.GetSize(), 1);
    assert.deepEqual(restored.list.GetAt(0), storedRow());
    input.list.items[0].unsigned = "invalid";
    assert.throws(() => new GraphReader().CreateObject(input), /Invalid value for unsigned/);
  }
});

test("empty input keeps constructor list and complete input checks layout and record shapes", () =>
{
  const input = bag([]), reader = new GraphReader();
  assert.equal(reader.CreateObject(input).list.GetSize(), 0);
  for (const list of [[], {}, { structure: [["x"]], items: [] }])
    assert.throws(() => reader.CreateObject({ _type: "GraphStructureOwnerTest", list }), /structure|embedded definition/);
  for (const edit of [row => { delete row.byte; }, row => { row.extra = 1; }, row => { row.half = [1]; }, row => { row.vectors = [[1, 2, 3], [4, 5, 6, 7]]; }])
  {
    const malformed = bag();
    edit(malformed.list.items[0]);
    assert.throws(() => reader.CreateObject(malformed), /Invalid value|Unknown structure|structure components|structure vector/);
  }
});

class ScalarRow { byte = 0; flag = false; text = ""; single = 0; }
const scalarFields = [["byte", "UBYTE_1", 0], ["flag", "BOOL8_1", 1], ["text", "SHAREDSTRING_1", 8], ["single", "FLOAT32_1", 16]];
for (const [name, kind, offset] of scalarFields) meta.decorateField(ScalarRow, name, meta.struct[kind](offset));
meta.struct.define({ size: 24 })(ScalarRow);
meta.define({ name: "GraphStructureScalarRowTest" })(ScalarRow);
class DeclaredOwner extends IRoot { list = []; }
meta.decorateField(DeclaredOwner, "list", type.structList("GraphStructureScalarRowTest"));
be.define({ name: "GraphStructureDeclaredOwnerTest", members: [[be.ATTR, "list", be.PERSIST]] })(DeclaredOwner);
class ActualScalarOwner extends IRoot
{
  constructor()
  {
    super();
    this.list = new BlueStructureList(24);
    this.list.SetStructureDefinition(scalarFields.map(([name, kind, offset]) => BlueStructureDefinition.create__AllFields(name, DT[kind], offset)));
  }
}
meta.decorateField(ActualScalarOwner, "list", type.object.embed("IBlueStructureList"));
be.define({ name: "GraphStructureActualScalarOwnerTest", members: [[be.ATTR, "list", be.PERSIST]] })(ActualScalarOwner);

test("actual-list conversion agrees with declared Graph and Red on byte overflow, integer bool and non-finite float", () =>
{
  const layout = scalarFields.map(([name, kind, offset]) => [name, DT[kind], offset]);
  const row = { byte: 256, flag: 1, text: "value", single: "Infinity" };
  const reader = new GraphReader();
  const actual = reader.CreateObject({ _type: "GraphStructureActualScalarOwnerTest", list: { structure: layout, items: [row] } });
  const declared = reader.CreateObject({ _type: "GraphStructureDeclaredOwnerTest", list: [row] });
  const yaml = `type: GraphStructureDeclaredOwnerTest\nlist:\n  structure: ${JSON.stringify(layout)}\n  items: [[256, 1, value, Infinity]]\n`;
  const red = new YamlReader().CreateObjectFromString(yaml);
  assert.deepEqual(actual.list.GetAt(0), { ...declared.list[0] });
  assert.deepEqual(actual.list.GetAt(0), { ...red.list[0] });
  assert.deepEqual(actual.list.GetAt(0), { byte: 0, flag: true, text: "value", single: 0 });
});

test("Red-declared rows and Graph actual lists preserve the same overlapping layout and values", () =>
{
  const original = new ActualScalarOwner();
  original.list.Append({ byte: 255, flag: true, text: "data", single: 1.25 });
  const yaml = new YamlWriter().WriteObjectToString(original);
  // Current YamlReader's actual-list path is not ported: only its declared-item route can be compared here.
  assert.throws(() => new YamlReader().CreateObjectFromString(yaml), /Type of object is not specified/);
  const declared = new YamlReader().CreateObjectFromString(yaml.replace("GraphStructureActualScalarOwnerTest", "GraphStructureDeclaredOwnerTest"));
  const values = new GraphWriter().WriteObject(original);
  values.list.items = new GraphWriter().WriteObject(declared).list;
  const restored = new GraphReader().CreateObject(values);
  assert.deepEqual(restored.list.GetAt(0), original.list.GetAt(0));
  assert.equal(new YamlWriter().WriteObjectToString(restored), yaml);
});

test("an embedded structure-list property keeps its storage and reaches the native property setter", () =>
{
  class PropertyOwner extends IRoot
  {
    held = makeList();
    assignments = [];
    get list() { return this.held; }
    set list(value) { this.assignments.push(value); this.held = value; }
  }
  meta.decorateField(PropertyOwner, "list", type.object.embed("BlueStructureList"));
  be.define({ name: "GraphStructurePropertyOwnerTest", members: [[be.PROP_PERSISTED, "list"]] })(PropertyOwner);
  const input = bag();
  input._type = "GraphStructurePropertyOwnerTest";
  let held;
  const restored = new GraphReader().CreateObject(input, null, { onCreated: owner => { held = owner.list; } });
  assert.equal(restored.list, held);
  assert.deepEqual(restored.assignments, [held]);
  assert.deepEqual(held.GetAt(0), storedRow());
});

test("float and half non-finite representations survive JSON before native read sanitization", () =>
{
  const source = new StructureOwner(), row = storedRow();
  row.single[0] = Infinity;
  row.vectors[1][3] = NaN;
  row.half[0] = 0x7fff;
  source.list.Append(row);
  const writer = new GraphWriter();
  const values = writer.WriteObject(source);
  assert.equal(values.list.items[0].single[0], "Infinity");
  assert.equal(values.list.items[0].vectors[1][3], "NaN");
  assert.equal(values.list.items[0].half[0], "NaN");
  const restored = new GraphReader().CreateObjectFromString(writer.WriteObjectToString(source)).list.GetAt(0);
  assert.equal(restored.single[0], 0);
  assert.equal(restored.vectors[1][3], 0);
  assert.equal(restored.half[0], 0x7fff, "native half storage retains Carbon's special half bits");
});
