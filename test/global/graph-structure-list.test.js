import assert from "node:assert/strict";

import test from "node:test";

import { meta } from "../../npm/dist/global/blueexposure/meta.js";

import { type } from "../../npm/dist/global/blueexposure/type.js";

import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";

import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";

import { INotify } from "../../npm/dist/blue/exposure/INotify.js";

import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";

import { GraphReader } from "../../npm/dist/blue/formats/graph/GraphReader.js";

import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";

class ScalarRow { byte = 0; flag = false; text = ""; single = 0; vector = new Float32Array(3); }

const scalarFields = [["byte", "UBYTE_1", 0], ["flag", "BOOL8_1", 1], ["text", "SHAREDSTRING_1", 8], ["single", "FLOAT32_1", 16], ["vector", "FLOAT32_3", 20]];

for (const [name, kind, offset] of scalarFields) meta.decorateField(ScalarRow, name, meta.struct[kind](offset));

meta.struct.define({ size: 32 })(ScalarRow);

meta.define({ name: "GraphStructureScalarRowTest" })(ScalarRow);

let prepareOwner = () =>
{
};

class StructureOwner extends IRoot
{
  list = new BlueStructureList(ScalarRow);
  notifications = [];
  constructor()
  {
    super();
    prepareOwner(this);
  }
  _OnNotifyMember(name) { this.notifications.push([name, this.list.GetSize()]); }
}

meta.decorateField(StructureOwner, "list", type.structList("GraphStructureScalarRowTest"));

be.define({ name: "GraphStructureOwnerTest", interfaces: [INotify], members: [[be.ATTR, "list", be.PERSIST | be.NOTIFY]] })(StructureOwner);

function row(values = {})
{
  return Object.assign(new ScalarRow(), { byte: 255, flag: true, text: "name", single: 1.5, vector: Float32Array.of(1, -2, 3.5) }, values);
}

const layout = scalarFields.map(([name, kind, offset]) => [name, { UBYTE_1: 8, BOOL8_1: 7, SHAREDSTRING_1: 5, FLOAT32_1: 4, FLOAT32_3: 68 }[kind], offset]);

test("reading appends without clearing and suppresses then restores the list observer", () =>
{
    const changes = [], observer = { OnStructureListModified: (...args) => changes.push(args) };
    let held;
    prepareOwner = owner =>
    {
        held = owner.list;
        held.Append(row());
        held.SetNotify(observer);
    };
    try
    {
        const text = JSON.stringify({ _type: "GraphStructureOwnerTest", list: { structure: layout, items: [[1, false, "", 0, [0, 0, 0]]] } });
        const restored = new GraphReader().CreateObjectFromString(text);
        assert.equal(restored.list, held);
        assert.deepEqual(held.map(record => record.byte), [255, 1]);
        assert.deepEqual(changes, []);
        assert.deepEqual(restored.notifications, [["list", 2]]);
        held.Append(row());
        assert.equal(changes.length, 1);
    }
    finally
    {
        prepareOwner = () =>
        {
        };
    }
});

test("structure-list failure restores the observer and retains the preceding valid row", () =>
{
    // Native YamlReader.cpp:1585-1598 reads temporary storage before Append.
    // The selected fresh Graph/Red adaptation instead Resizes first: a failed row remains.
    for (const [Reader, text] of [
        [GraphReader, JSON.stringify({ _type: "GraphStructureOwnerTest", list: { structure: layout, items: [[1, false, "", 0, [0, 0, 0]], [2, false, "", 0, "invalid"]] } })],
        [YamlReader, `type: GraphStructureOwnerTest\nlist:\n  structure: ${JSON.stringify(layout)}\n  items: [[1, 0, "", 0, [0, 0, 0]], [2, 0, "", 0, invalid]]\n`]
    ])
    {
        let held;
        const changes = [], observer = { OnStructureListModified: (...args) => changes.push(args) };
        prepareOwner = owner =>
        {
            held = owner.list;
            held.SetNotify(observer);
        };
        try
        {
            const reader = new Reader();
            assert.throws(() => reader.CreateObjectFromString(text));
            assert.notEqual(reader.GetErrorMessage(), "");
            assert.equal(held.GetSize(), 2, "the selected Resize-before-decode adaptation retains the partial row");
            assert.equal(held.GetAt(0).byte, 1);
            assert.deepEqual(changes, []);
            held.Append(row());
            assert.equal(changes.length, 1);
        }
        finally
        {
            prepareOwner = () =>
            {
            };
        }
    }
});

test("Graph and Red agree on byte overflow, integer bool and non-finite float", () =>
{
    const graph = new GraphReader().CreateObjectFromString(JSON.stringify({ _type: "GraphStructureOwnerTest", list: { structure: layout, items: [[256, 1, "value", "Infinity", [1, 2, 3]]] } }));
    const yaml = `type: GraphStructureOwnerTest\nlist:\n  structure: ${JSON.stringify(layout)}\n  items: [[256, 1, value, Infinity, [1, 2, 3]]]\n`;
    const red = new YamlReader().CreateObjectFromString(yaml);
    assert.deepEqual(graph.list.GetAt(0), red.list.GetAt(0));
    assert.deepEqual({ ...graph.list.GetAt(0), vector: Array.from(graph.list.GetAt(0).vector) }, { byte: 0, flag: true, text: "value", single: 0, vector: [1, 2, 3] });
});

test("a structure-list property is read into its existing storage without invoking its setter", () =>
{
    let held;
    class PropertyOwner extends IRoot
    {
        held = new BlueStructureList(ScalarRow);
        assignments = [];
        constructor()
        {
            super();
            held = this.held;
        }
        get list()
        {
            return this.held;
        }
        set list(value)
        {
            this.assignments.push(value);
            this.held = value;
        }
    }
    meta.decorateField(PropertyOwner, "list", type.structList("GraphStructureScalarRowTest"));
    be.define({ name: "GraphStructurePropertyOwnerTest", members: [[be.PROP_PERSISTED, "list"]] })(PropertyOwner);
    const restored = new GraphReader().CreateObjectFromString(JSON.stringify({ _type: "GraphStructurePropertyOwnerTest", list: { structure: layout, items: [[3, false, "", 0, [0, 0, 0]]] } }));
    assert.equal(restored.list, held);
    assert.deepEqual(restored.assignments, []);
    assert.equal(held.GetAt(0).byte, 3);
});
