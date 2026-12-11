import test from "node:test";
import assert from "node:assert/strict";
import { meta } from "../../npm/dist/global/blueexposure/index.js";
import { VarEntry } from "../../npm/dist/global/blueexposure/VarEntry.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import { type } from "../../npm/dist/global/blueexposure/index.js";
import { Copier, blue } from "../../npm/dist/blue/index.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import "../../npm/dist/trinity/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";
import { getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";
import { BlackWriter } from "../../npm/dist/blue/formats/black/BlackWriter.js";
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";
import { YamlWriter } from "../../npm/dist/blue/formats/yaml/YamlWriter.js";
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { GraphWriter } from "../../npm/dist/blue/formats/graph/GraphWriter.js";
import { GraphReader } from "../../npm/dist/blue/formats/graph/GraphReader.js";
import { MemStream } from "../../npm/dist/blue/io/MemStream.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
const { fieldRow } = classRows(ClassInfo);

// A BlueStructureList record: a shared string at 0 and a float4 at 8, as
// Tr2ConstantEffectParameter lays it out.
class StructListRecord
{
    name = "";
    value = new Float32Array(4);
}
meta.decorateField(StructListRecord, "name", meta.struct.SHAREDSTRING_1(0));
meta.decorateField(StructListRecord, "value", meta.struct.FLOAT32_4(8));
meta.struct.define({ size: 24 })(StructListRecord);
be.define({ name: "StructListRecord", members: [
    [ be.ATTR, "name", be.PERSIST ],
    [ be.ATTR, "value", be.PERSIST ]
  ] })(StructListRecord);

class StructListOwner
{
    records = new BlueStructureList(StructListRecord);
}
meta.decorateField(StructListOwner, "records", type.structList("StructListRecord"));
be.define({ name: "StructListOwner", members: [
    [ be.ATTR, "records", be.PERSIST ]
  ] })(StructListOwner);

test("structList declares a BlueStructureList of its item class", () =>
{
    const field = fieldRow(StructListOwner, "records");
    assert.equal(VarEntry.typeNameOf(field), "structList");
    assert.equal(field.structClass, "StructListRecord");
    const { records } = new StructListOwner();
    assert.equal(records.constructor, BlueStructureList);
    assert.equal(records.GetSize(), 0);
    assert.throws(() => type.structList(""), /registered class name/);
});

test("a structure list holds the item class's layout", () =>
{
    const entry = ClassInfo.exposeToBlue(StructListOwner).GetEntry("records", EDITFLAGS.PERSIST);
    assert.equal(entry.iid, "IBlueStructureList");
    assert.equal(entry.collection, "list");
    assert.equal(entry.structClass, "StructListRecord");
    const { records } = new StructListOwner();
    assert.equal(records.GetStructureSize(), 24);
    assert.deepEqual(records.GetStructureDefinition().map(member => [member.name, member.key, member.offset]), [["name", "name", 0], ["value", "value", 8]]);
    const layout = records.GetItemLayout();
    assert.equal(layout.Item, StructListRecord);
    assert.deepEqual(layout.fields.map(member => [member.name, member.offset]), [["name", 0], ["value", 8]]);
});

class StructListRoot extends IRoot
{
    records = new BlueStructureList(StructListRecord);
}
meta.decorateField(StructListRoot, "records", type.structList("StructListRecord"));
be.define({ name: "StructListRoot", members: [
    [ be.ATTR, "records", be.PERSIST ]
  ] })(StructListRoot);

test("a structure-list member is a BlueStructureList of item instances and round-trips through Black, Red and Graph", () =>
{
    const source = new StructListRoot();
    source.records.Append(Object.assign(new StructListRecord(), { name: "a", value: Float32Array.of(1, 2, 3, 4) }));
    source.records.Append(Object.assign(new StructListRecord(), { name: "b", value: Float32Array.of(5, 6, 7, 8) }));
    const check = (copy, label) =>
    {
        assert.equal(copy.records.constructor, BlueStructureList, label);
        assert.ok(copy.records.every(record => record.constructor === StructListRecord), label);
        assert.deepEqual(copy.records.map(record => [ record.name, Array.from(record.value) ]), [ [ "a", [ 1, 2, 3, 4 ] ], [ "b", [ 5, 6, 7, 8 ] ] ], label);
    };

    const blackOut = new MemStream();
    new BlackWriter().WriteObjectToStream(source, blackOut);
    const bytes = blackOut.LockData().slice(0, blackOut.GetSize());
    blackOut.UnlockData();
    const blackReader = new BlackReader();
    blackReader.SetDoInitialize(false);
    check(blackReader.ReadFromStream(bytes), "Black");

    check(new YamlReader().CreateObjectFromString(new YamlWriter().WriteObjectToString(source)), "Red");

    const text = new GraphWriter().WriteObjectToString(source);
    check(new GraphReader().CreateObjectFromString(text), "Graph");
});

test("values build records as instances of the item class and refill them in place", () =>
{
    const owner = new StructListOwner();
    const source = { records: [{ name: "a", value: [1, 2, 3, 4] }, { name: "b", value: [5, 6, 7, 8] }] };
    assert.equal(blue.classes.graph.SetValues(owner, source), true);
    assert.equal(owner.records.length, 2);
    assert.ok(owner.records.every(record => getRegisteredClassName(record.constructor) === "StructListRecord"));
    assert.equal(owner.records[1].name, "b");
    assert.deepEqual(Array.from(owner.records[0].value), [1, 2, 3, 4]);

    const list = owner.records;
    assert.equal(blue.classes.graph.SetValues(owner, source), false, "equal records are no change");
    source.records[0].value = [9, 2, 3, 4];
    assert.equal(blue.classes.graph.SetValues(owner, source), true);
    assert.equal(owner.records, list, "the list keeps its identity");
    assert.equal(owner.records[0].value[0], 9);
    assert.equal(source.records[0].value[0], 9, "the source is never written");

    assert.equal(blue.classes.graph.SetValues(owner, { records: [source.records[1]] }), true);
    assert.equal(owner.records.length, 1);
    assert.equal(owner.records[0].name, "b");
});

test("a live record is copied into the list, never shared", () =>
{
    const live = new StructListRecord();
    live.name = "live";
    live.value = [1, 1, 1, 1];
    const owner = new StructListOwner();
    blue.classes.graph.SetValues(owner, { records: [live] });
    assert.notEqual(owner.records[0], live);
    assert.equal(owner.records[0].name, "live");
    owner.records[0].name = "changed";
    assert.equal(live.name, "live");
});

test("the Copier copies records by value, into the destination's records", () =>
{
    const source = new StructListOwner();
    blue.classes.graph.SetValues(source, { records: [{ name: "a", value: [1, 2, 3, 4] }] });
    const copy = new Copier().CloneTo(source);
    assert.equal(copy.records.length, 1);
    assert.notEqual(copy.records[0], source.records[0]);
    assert.equal(copy.records[0].name, "a");
    assert.deepEqual(Array.from(copy.records[0].value), [1, 2, 3, 4]);
    copy.records[0].name = "b";
    assert.equal(source.records[0].name, "a");
});

test("values export records as plain values that read back", () =>
{
    const owner = new StructListOwner();
    blue.classes.graph.SetValues(owner, { records: [{ name: "a", value: [1, 2, 3, 4] }] });
    const values = blue.classes.graph.GetValues(owner, { skipGUIDs: true });
    const back = new StructListOwner();
    blue.classes.graph.SetValues(back, values);
    assert.equal(back.records[0].name, "a");
    assert.deepEqual(Array.from(back.records[0].value), [1, 2, 3, 4]);
});

// A load appends the bag's rows to the rows the list holds, as Carbon's DictReader does (DictReader.cpp:533-654,
// CE-240); a set into a live object writes them by position.
class StructListPrefilled
{
    records = new BlueStructureList(StructListRecord);
    constructor() { this.records.Append(Object.assign(new StructListRecord(), { name: "constructor" })); }
}
meta.decorateField(StructListPrefilled, "records", type.structList("StructListRecord"));
be.define({ name: "StructListPrefilled", members: [
    [ be.ATTR, "records", be.PERSIST ]
  ] })(StructListPrefilled);

test("a load appends a structure list's rows after the constructor's, as Carbon's DictReader does", async () =>
{
    // A values record is a whole script record: the script append converts every member (BlueStructureList.cpp:396-499).
    const zero = [ 0, 0, 0, 0 ];
    const source = { _type: "StructListPrefilled", records: [ { name: "a", value: zero }, { name: "b", value: zero } ] };

    const read = new DictReader().CreateObject(source, StructListPrefilled);
    assert.deepEqual(read.records.map(record => record.name), [ "constructor", "a", "b" ], "DictReader");

    const built = blue.classes.graph.ClassFrom(StructListPrefilled, source);
    assert.deepEqual(built.records.map(record => record.name), [ "constructor", "a", "b" ], "the graph");

    const live = new StructListPrefilled();
    blue.classes.graph.SetValues(live, { records: [ { name: "x", value: zero } ] });
    assert.deepEqual(live.records.map(record => record.name), [ "x" ], "a set writes by position");
});

// DictReader reads a structure list's fields from the list's BlueStructureDefinition (DictReader.cpp:559-652): a field
// needs no row (Tr2TimelineEntry has none) and no PERSIST (Tr2UpscalingTechniqueInfo's rows are READWRITE).
test("DictReader reads Tr2TimelineController entries, whose fields have no rows", () =>
{
    const timeline = new DictReader().CreateObject({ _type: "Tr2TimelineController", entries: [ { startTime: 1, endTime: 2, trackID: 3 } ] });
    assert.deepEqual(timeline.entries.map(entry => [ entry.startTime, entry.endTime, entry.trackID ]), [ [ 1, 2, 3 ] ]);
});

class StructListTechniques
{
    techniques = new BlueStructureList(getRegisteredConstructor("Tr2UpscalingTechniqueInfo"));
}
meta.decorateField(StructListTechniques, "techniques", type.structList("Tr2UpscalingTechniqueInfo"));
be.define({ name: "StructListTechniques", members: [
    [ be.ATTR, "techniques", be.PERSIST ]
  ] })(StructListTechniques);

test("DictReader reads Tr2UpscalingTechniqueInfo records in the default persisted-only mode", () =>
{
    const owner = new DictReader().CreateObject({ _type: "StructListTechniques", techniques: [ { technique: 2, supportedSettings: 7, framegeneration: true } ] });
    const [ info ] = owner.techniques;
    assert.deepEqual([ info.technique, info.supportedSettings, info.framegeneration ], [ 2, 7, true ]);
});