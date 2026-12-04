import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot } from "../../src/blue/index.js";
import { BlueStructureList } from "../../src/blue/exposure/BlueStructureList.js";
import { GraphUpdater } from "../../src/blue/exposure/GraphUpdater.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { meta, type, be } from "../../src/global/blueexposure/index.js";

class KeyNode extends IRoot
{
    value = 0;
    child = null;
    other = null;
    items = [];
    raw = new Map();
    hidden = null;
    privateOnly = null;
}
meta.decorateField(KeyNode, "value", type.int32);
for (const key of [ "child", "other", "hidden", "privateOnly" ])
{
    meta.decorateField(KeyNode, key, type.object.ref("UnknownKeyNode"));
}
meta.decorateField(KeyNode, "items", type.object.ref.array("UnknownKeyNode"));
meta.decorateField(KeyNode, "raw", type.map("string"));
be.define({
    name: "UnknownKeyNode",
    inherit: [ IRoot ],
    chainTo: IRoot,
    members: [
        [ be.ATTR, "value", be.PERSIST ],
        [ be.ATTR, "valueAlias", be.PERSIST, "value" ],
        [ be.ATTR, "child", be.PERSIST ],
        [ be.ATTR, "other", be.PERSIST ],
        [ be.ATTR, "items", be.PERSIST ],
        [ be.ATTR, "raw", be.PERSIST ],
        [ be.ATTR, "hidden", be.READWRITE ]
    ]
})(KeyNode);

class KeyRow
{
    amount = 0;
}
meta.decorateField(KeyRow, "amount", meta.struct.FLOAT32_1(0, "wireValue"));
meta.struct.define({ size: 4 })(KeyRow);
meta.define({ name: "UnknownKeyRow" })(KeyRow);
class KeyStructure extends IRoot
{
    rows = new BlueStructureList(KeyRow);
}
meta.decorateField(KeyStructure, "rows", type.structList("UnknownKeyRow"));
be.define({ name: "UnknownKeyStructure", members: [[ be.ATTR, "rows", be.PERSIST ]] })(KeyStructure);

class PropertyOwner extends IRoot
{
    reads = 0;
    writes = 0;

    get omitted()
    {
        this.reads++;
        return null;
    }

    set omitted(value)
    {
        this.writes++;
    }
}
meta.decorateField(PropertyOwner, "omitted", type.object.ref("UnknownKeyNode"));
be.define({ name: "UnknownKeyPropertyOwner", members: [[ be.PROP, "omitted" ]] })(PropertyOwner);

class KeyBase extends IRoot
{
    baseValue = 0;
    baseOnly = 0;
}
meta.decorateField(KeyBase, "baseValue", type.int32);
meta.decorateField(KeyBase, "baseOnly", type.int32);
be.define({ name: "UnknownKeyBase", inherit: [ IRoot ], chainTo: IRoot, members: [
    [ be.ATTR, "shared", be.PERSIST, "baseValue" ],
    [ be.ATTR, "baseOnly", be.PERSIST ]
] })(KeyBase);
class KeyDerived extends KeyBase
{
    ownValue = 0;
}
meta.decorateField(KeyDerived, "ownValue", type.int32);
be.define({ name: "UnknownKeyDerived", inherit: [ KeyBase ], chainTo: KeyBase, members: [
    [ be.ATTR, "shared", be.PERSIST, "ownValue" ]
] })(KeyDerived);

class ScalarPropertyBase extends IRoot
{
    get scalarValue()
    {
        throw new Error("non-PERSIST scalar getter must not run");
    }

    set scalarValue(value)
    {
        throw new Error("non-PERSIST scalar setter must not run");
    }
}
meta.decorateField(ScalarPropertyBase, "scalarValue", type.float32);
be.define({ name: "UnknownKeyScalarPropertyBase", inherit: [ IRoot ], chainTo: IRoot,
    members: [[ be.PROP, "scalarAlias", "scalarValue" ]]
})(ScalarPropertyBase);
class ScalarPropertyDerived extends ScalarPropertyBase
{
}
be.define({ name: "UnknownKeyScalarPropertyDerived", inherit: [ ScalarPropertyBase ], chainTo: ScalarPropertyBase })(ScalarPropertyDerived);

class PhysicalAlias extends IRoot
{
    value = 0;
    alias = 0;
}
meta.decorateField(PhysicalAlias, "value", type.int32);
meta.decorateField(PhysicalAlias, "alias", type.int32);
be.define({ name: "UnknownKeyPhysicalAlias", inherit: [ IRoot ], chainTo: IRoot,
    members: [[ be.ATTR, "alias", be.PERSIST, "value" ]]
})(PhysicalAlias);

function assertUnknown(operation, key = "unknownField")
{
    assert.throws(operation, error => error instanceof TypeError && error.message.includes(key));
}

const graph = blue.classes.graph;
const nodeValues = (extra = {}) => ({ _type: "UnknownKeyNode", ...extra });

for (const target of [ "values", "json" ])
{
    const options = { target, skipInitialize: true };
    test(`${target}: a physical declaration remains known when its key is another field's exposure alias`, () =>
    {
        const owner = new PhysicalAlias();
        const info = ClassInfo.exposeToBlue(PhysicalAlias);
        assert.ok(info.storageMembers.some(row => row.key === "alias"));
        assert.equal(info.GetEntries().some(row => row.key === "alias"), false);
        assert.equal(info.HasMemberKey("alias"), true);
        assert.equal(graph.SetValues(owner, { alias: 17 }, options), false);
        assert.equal(owner.alias, 0);
        assert.equal(owner.value, 0);
        graph.SetValues(owner, { value: 9, alias: 17 }, options);
        assert.equal(owner.value, 9);
        assert.equal(owner.alias, 0);
    });

    test(`${target}: control a non-PERSIST property is known but never read, written or traversed`, () =>
    {
        const owner = new PropertyOwner();
        const info = ClassInfo.exposeToBlue(PropertyOwner);
        assert.equal(info.GetEntries().some(row => row.key === "omitted"), false);
        assert.equal(graph.SetValues(owner, { omitted: nodeValues({ unknownField: 1 }) }, options), false);
        assert.equal(owner.reads, 0);
        assert.equal(owner.writes, 0);
    });

    test(`${target}: control inherited keys and nearest selected exposure keep current writes`, () =>
    {
        const owner = new KeyDerived();
        const entries = ClassInfo.exposeToBlue(KeyDerived).GetEntries();
        assert.equal(entries.find(row => row.name === "shared").key, "ownValue");
        assert.ok(entries.some(row => row.key === "baseOnly"));
        assert.equal(entries.some(row => row.key === "baseValue"), false);
        graph.SetValues(owner, { ownValue: 7, baseOnly: 8, baseValue: 9 }, options);
        assert.equal(owner.ownValue, 7);
        assert.equal(owner.baseOnly, 8);
        assert.equal(owner.baseValue, 0, "the hidden base data key is known but unselected");
    });

    test(`${target}: control an inherited non-PERSIST scalar property accepts its JS key without reading it`, () =>
    {
        const owner = new ScalarPropertyDerived();
        assert.equal(ClassInfo.exposeToBlue(ScalarPropertyDerived).GetEntries().some(row => row.key === "scalarValue"), false);
        assert.equal(graph.SetValues(owner, { scalarValue: 7 }, options), false);
    });

    for (const skipWrite of [ false, true ])
    {
        test(`${target}: unknown ordinary root key refuses before local writes; skipWrite=${skipWrite}`, () =>
        {
            const owner = new KeyNode();
            assertUnknown(() => graph.SetValues(owner, { value: 9, unknownField: 1 }, { ...options, skipWrite }));
            assert.equal(owner.value, 0);
        });
    }

    test(`${target}: ClassFrom rejects an unknown object key`, () =>
    {
        assertUnknown(() => graph.ClassFrom(KeyNode, { unknownField: 1 }, options));
    });

    for (const key of [ "valueAlias", "GetGuid", "_delete" ])
    {
        test(`${target}: ${key} is not a declared data key or reserved control`, () =>
        {
            assertUnknown(() => graph.SetValues(new KeyNode(), { [key]: 1 }, options), key);
        });
    }

    test(`${target}: later nested error retains earlier parent write`, () =>
    {
        const owner = new KeyNode(), child = new KeyNode();
        owner.child = child;
        assertUnknown(() => graph.SetValues(owner, { value: 8, child: nodeValues({ unknownField: 1 }) }, options));
        assert.equal(owner.value, 8);
        assert.equal(owner.child, child);
        assert.equal(child.value, 0);
    });

    test(`${target}: existing nested object is validated during skipWrite`, () =>
    {
        const owner = new KeyNode();
        owner.child = new KeyNode();
        assertUnknown(() => graph.SetValues(owner, { value: 8, child: nodeValues({ unknownField: 1 }) }, { ...options, skipWrite: true }));
        assert.equal(owner.value, 0);
    });

    test(`${target}: resolved scalar _ref must not discard unknown alias keys`, () =>
    {
        const owner = new KeyNode();
        assertUnknown(() => graph.SetValues(owner, {
            child: nodeValues({ _id: 10, value: 3 }), other: { _ref: 10, unknownField: 1 }
        }, options));
        assert.equal(owner.child.value, 3);
        assert.equal(owner.other, null);
    });

    test(`${target}: forward scalar alias keeps its original unknown key`, () =>
    {
        assertUnknown(() => graph.SetValues(new KeyNode(), {
            child: { _ref: 11, unknownField: 1 }, other: nodeValues({ _id: 11, value: 3 })
        }, options));
    });

    test(`${target}: a definition _id hit cannot hide its unknown key`, () =>
    {
        const owner = new KeyNode();
        assertUnknown(() => graph.SetValues(owner, {
            child: nodeValues({ _id: 12, value: 3 }),
            other: nodeValues({ _id: 12, unknownField: 1 })
        }, options));
        assert.equal(owner.child.value, 3);
        assert.equal(owner.other, null);
    });

    for (const forward of [ false, true ])
    {
        test(`${target}: list alias validation precedes definition resolution; forward=${forward}`, () =>
        {
            const definition = nodeValues({ _id: 13, value: 5 });
            const alias = { _ref: 13, unknownField: 1 };
            assertUnknown(() => graph.SetValues(new KeyNode(), {
                items: forward ? [ alias, definition ] : [ definition, alias ]
            }, options));
        });
    }

    test(`${target}: two-hop list alias checks the discarded intermediate definition`, () =>
    {
        const owner = new KeyNode();
        assertUnknown(() => graph.SetValues(owner, {
            child: nodeValues({ _id: 30, value: 3 }),
            hidden: { _type: "IgnoredUnregisteredAliasType", _id: 31, _ref: 30, unknownField: 1 },
            items: [{ _ref: 31 }]
        }, options));
        assert.equal(owner.child.value, 3);
        assert.equal(owner.items.length, 0);
    });

    test(`${target}: control two-hop alias uses chosen live class and ignores known extras`, () =>
    {
        const owner = new KeyNode();
        graph.SetValues(owner, {
            child: nodeValues({ _id: 32, value: 3 }),
            hidden: { _type: "IgnoredUnregisteredAliasType", _id: 33, _ref: 32, value: 99 },
            items: [{ _ref: 33, _type: "AnotherIgnoredAliasType", value: 88 }]
        }, options);
        assert.equal(owner.items[0], owner.child);
        assert.equal(owner.child.value, 3);
    });

    test(`${target}: control known alias extras stay ignored without recursive traversal`, () =>
    {
        const owner = new KeyNode();
        const alias = { _ref: 14, value: 99, child: nodeValues({ unknownField: 1 }) };
        graph.SetValues(owner, { child: nodeValues({ _id: 14, value: 6 }), other: alias, items: [ alias ] }, options);
        assert.equal(owner.child, owner.other);
        assert.equal(owner.items[0], owner.child);
        assert.equal(owner.child.value, 6);
        assert.equal(owner.child.child, null);
    });

    test(`${target}: control raw map keys and known unselected payloads remain opaque`, () =>
    {
        const owner = new KeyNode();
        const untouched = new KeyNode();
        owner.hidden = untouched;
        owner.privateOnly = untouched;
        graph.SetValues(owner, {
            raw: { _type: "UnknownKeyNode", _id: "opaque", unknownField: "data" },
            hidden: nodeValues({ unknownField: 1 }), privateOnly: nodeValues({ unknownField: 1 })
        }, options);
        assert.deepEqual(owner.raw, new Map([["_type", "UnknownKeyNode"], ["_id", "opaque"], ["unknownField", "data"]]));
        assert.equal(owner.hidden, untouched);
        assert.equal(owner.privateOnly, untouched);
    });

    for (const skipWrite of [ false, true ])
    {
        test(`${target}: structure unknown keys reject before equality, clear or append; skipWrite=${skipWrite}`, t =>
        {
            const owner = new KeyStructure(), row = new KeyRow();
            row.amount = 4;
            owner.rows.Append(row);
            const held = owner.rows.GetAt(0);
            const clear = t.mock.method(BlueStructureList.prototype, "PyClear");
            const append = t.mock.method(BlueStructureList.prototype, "Append");
            const same = t.mock.method(GraphUpdater, "_SameValues");
            assertUnknown(() => graph.SetValues(owner, { rows: [{ wireValue: 4, unknownField: 1 }] }, { ...options, skipWrite }));
            assert.equal(same.mock.callCount(), 0, "record-key validation precedes equality");
            assert.equal(clear.mock.callCount(), 0);
            assert.equal(append.mock.callCount(), 0);
            assert.equal(owner.rows.GetAt(0), held);
        });
    }

    for (const key of [ "amount", "_type" ])
    {
        test(`${target}: structure ${key} is not its layout field name`, () =>
        {
            const owner = new KeyStructure();
            assertUnknown(() => graph.SetValues(owner, { rows: [{ wireValue: 2, [key]: 3 }] }, options), key);
        });
    }

    test(`${target}: control structure layout names and equal/no-write behavior remain`, () =>
    {
        const owner = new KeyStructure();
        graph.SetValues(owner, { rows: [{ wireValue: 2 }] }, options);
        const row = owner.rows.GetAt(0);
        assert.equal(row.amount, 2);
        assert.equal(graph.SetValues(owner, { rows: [{ wireValue: 2 }] }, options), false);
        assert.equal(owner.rows.GetAt(0), row);
        assert.ok(graph.SetValues(owner, { rows: [{ wireValue: 7 }] }, { ...options, skipWrite: true }));
        assert.equal(owner.rows.GetAt(0), row);
        assert.equal(row.amount, 2);
    });
}

test("control fixture exposure aliases share a JS key and unmapped typed fields stay declared", () =>
{
    const info = ClassInfo.exposeToBlue(KeyNode);
    assert.equal(info.memberTable.find(row => row.name === "valueAlias").key, "value");
    assert.ok(info._typedFields.some(row => row.key === "privateOnly"));
});

test("control Copy and Clone preserve shared objects and raw values", () =>
{
    const source = new KeyNode(), dest = new KeyNode(), child = new KeyNode();
    child.value = 7;
    source.child = child;
    source.other = child;
    source.items = [ child, child ];
    source.raw = new Map([["_type", "UnknownKeyNode"], ["unknownField", "opaque"]]);
    assert.equal(graph.Copy(dest, source), dest);
    assert.notEqual(dest.child, child);
    assert.equal(dest.child, dest.other);
    assert.equal(dest.items[0], dest.child);
    assert.equal(dest.items[1], dest.child);
    assert.deepEqual(dest.raw, source.raw);
    const clone = graph.Clone(source);
    assert.notEqual(clone.child, child);
    assert.equal(clone.child, clone.other);
    assert.equal(clone.items[0], clone.child);
    assert.deepEqual(clone.raw, source.raw);
});


test("ClassInfo key membership uses declarations without constructing or reading instances", () =>
{
    let constructions = 0;
    class NoInstance extends ScalarPropertyDerived
    {
        typedOnly = 0;

        constructor()
        {
            super();
            constructions++;
            throw new Error("metadata lookup must not construct defaults");
        }
    }
    meta.decorateField(NoInstance, "typedOnly", type.int32);
    be.define({ name: "UnknownKeyNoInstance", inherit: [ ScalarPropertyDerived ], chainTo: ScalarPropertyDerived })(NoInstance);
    const info = ClassInfo.exposeToBlue(NoInstance);
    assert.equal(info.HasMemberKey("typedOnly"), true);
    assert.equal(info.HasMemberKey("scalarValue"), true);
    assert.equal(info.HasMemberKey("scalarAlias"), false);
    assert.equal(info.HasMemberKey("GetGuid"), false);
    assert.equal(info.HasMemberKey("_type"), false);
    assert.equal(info.HasMemberKey("unknownField"), false);
    assert.equal(constructions, 0);
});
