import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot } from "../../src/blue/index.js";
import { BlueStructureList } from "../../src/blue/exposure/BlueStructureList.js";
import { GraphUpdater } from "../../src/blue/exposure/GraphUpdater.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { meta, type, be } from "../../src/global/blueexposure/index.js";
import { EDITFLAGS } from "../../src/global/consts/blue.js";

class KeyNode extends IRoot
{
    value = 0;
    child = null;
    other = null;
    items = [];
    hidden = null;
    privateOnly = null;
}
meta.decorateField(KeyNode, "value", type.int32);
for (const key of [ "child", "other", "hidden", "privateOnly" ])
{
    meta.decorateField(KeyNode, key, type.object.ref("UnknownKeyNode"));
}
meta.decorateField(KeyNode, "items", type.object.ref.array("UnknownKeyNode"));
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
const persisted = Class => ClassInfo.exposeToBlue(Class).GetEntries(ClassInfo.RowMask.BLUE, EDITFLAGS.PERSIST);
const nodeValues = (extra = {}) => ({ _type: "UnknownKeyNode", ...extra });

for (const target of [ "values", "json" ])
{
    const options = { target, skipInitialize: true };
    test(`${target}: a row's exposed name reads into its storage, and the storage key is not a name`, () =>
    {
        const owner = new PhysicalAlias();
        const info = ClassInfo.exposeToBlue(PhysicalAlias);
        assert.ok(info.storageMembers.some(row => row.key === "alias"));
        assert.equal(info.GetEntries().find(row => row.name === "alias").key, "value");
        assert.equal(info.HasMemberName("alias"), true);
        assert.equal(info.HasMemberName("value"), false);
        assert.equal(graph.SetValues(owner, { alias: 17 }, options), true);
        assert.equal(owner.value, 17);
        assert.equal(owner.alias, 0);
        assertUnknown(() => graph.SetValues(owner, { value: 9 }, options), "value");
        assert.equal(owner.value, 17);
    });

    test(`${target}: control a non-PERSIST property is known but never read, written or traversed`, () =>
    {
        const owner = new PropertyOwner();
        assert.equal(persisted(PropertyOwner).some(row => row.key === "omitted"), false);
        assert.equal(graph.SetValues(owner, { omitted: nodeValues({ unknownField: 1 }) }, options), false);
        assert.equal(owner.reads, 0);
        assert.equal(owner.writes, 0);
    });

    test(`${target}: control inherited names, and the nearest row of a name is the one read`, () =>
    {
        const owner = new KeyDerived();
        const entries = persisted(KeyDerived);
        assert.deepEqual(entries.filter(row => row.name === "shared").map(row => row.key), [ "ownValue", "baseValue" ],
            "the walk keeps every level's row of a name, nearest first");
        assert.ok(entries.some(row => row.key === "baseOnly"));
        graph.SetValues(owner, { shared: 7, baseOnly: 8 }, options);
        assert.equal(owner.ownValue, 7);
        assert.equal(owner.baseOnly, 8);
        assert.equal(owner.baseValue, 0, "the base's row of the same name is hidden by the nearer one");
        for (const key of [ "ownValue", "baseValue" ]) assertUnknown(() => graph.SetValues(owner, { [key]: 1 }, options), key);
    });

    test(`${target}: control an inherited non-PERSIST scalar property accepts its exposed name without reading it`, () =>
    {
        const owner = new ScalarPropertyDerived();
        assert.equal(persisted(ScalarPropertyDerived).some(row => row.key === "scalarValue"), false);
        assert.equal(graph.SetValues(owner, { scalarAlias: 7 }, options), false);
        assertUnknown(() => graph.SetValues(owner, { scalarValue: 7 }, options), "scalarValue");
    });

    test(`${target}: unknown ordinary root key refuses before local writes`, () =>
    {
        const owner = new KeyNode();
        assertUnknown(() => graph.SetValues(owner, { value: 9, unknownField: 1 }, options));
        assert.equal(owner.value, 0);
    });

    test(`${target}: ClassFrom rejects an unknown object key`, () =>
    {
        assertUnknown(() => graph.ClassFrom(KeyNode, { unknownField: 1 }, options));
    });

    for (const key of [ "GetGuid", "_delete" ])
    {
        test(`${target}: ${key} is not a declared name or reserved control`, () =>
        {
            assertUnknown(() => graph.SetValues(new KeyNode(), { [key]: 1 }, options), key);
        });
    }

    test(`${target}: a member's second PERSIST name is known, and not read until the element-row step`, () =>
    {
        // Values shape pending the element-row step (graph-methods-review :489): values carry a member's first name.
        const owner = new KeyNode();
        assert.equal(graph.SetValues(owner, { valueAlias: 3 }, options), false);
        assert.equal(owner.value, 0);
        assert.deepEqual(Object.keys(graph.GetValues(owner, { target })).filter(key => key.startsWith("value")), [ "value" ]);
    });

    test(`${target}: later nested error retains earlier parent write`, () =>
    {
        const owner = new KeyNode(), child = new KeyNode();
        owner.child = child;
        assertUnknown(() => graph.SetValues(owner, { value: 8, child: nodeValues({ unknownField: 1 }) }, options));
        assert.equal(owner.value, 8);
        assert.equal(owner.child, child);
        assert.equal(child.value, 0);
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

    test(`${target}: control known unselected payloads remain opaque`, () =>
    {
        const owner = new KeyNode();
        const untouched = new KeyNode();
        owner.hidden = untouched;
        owner.privateOnly = untouched;
        graph.SetValues(owner, {
            hidden: nodeValues({ unknownField: 1 }), privateOnly: nodeValues({ unknownField: 1 })
        }, options);
        assert.equal(owner.hidden, untouched);
        assert.equal(owner.privateOnly, untouched);
    });

    test(`${target}: structure unknown keys reject before equality, clear or append`, t =>
    {
        const owner = new KeyStructure(), row = new KeyRow();
        row.amount = 4;
        owner.rows.Append(row);
        const held = owner.rows.GetAt(0);
        const clear = t.mock.method(BlueStructureList.prototype, "PyClear");
        const append = t.mock.method(BlueStructureList.prototype, "Append");
        const same = t.mock.method(GraphUpdater, "_SameValues");
        assertUnknown(() => graph.SetValues(owner, { rows: [{ wireValue: 4, unknownField: 1 }] }, options));
        assert.equal(same.mock.callCount(), 0, "record-key validation precedes equality");
        assert.equal(clear.mock.callCount(), 0);
        assert.equal(append.mock.callCount(), 0);
        assert.equal(owner.rows.GetAt(0), held);
    });

    test(`${target}: structure amount is not its layout field name`, () =>
    {
        const owner = new KeyStructure();
        assertUnknown(() => graph.SetValues(owner, { rows: [{ wireValue: 2, amount: 3 }] }, options), "amount");
    });

    test(`${target}: structure _type names the item class or is refused`, () =>
    {
        const owner = new KeyStructure();
        assert.equal(graph.SetValues(owner, { rows: [{ _type: "UnknownKeyRow", wireValue: 2 }] }, options), true);
        assert.equal(owner.rows.GetAt(0).amount, 2);
        assert.throws(() => graph.SetValues(owner, { rows: [{ _type: "UnknownKeyNode", wireValue: 3 }] }, options), /values of UnknownKeyNode cannot go into a UnknownKeyRow/);
        assert.equal(owner.rows.GetAt(0).amount, 2);
    });

    test(`${target}: control structure layout names and equal-value behavior remain`, () =>
    {
        const owner = new KeyStructure();
        graph.SetValues(owner, { rows: [{ wireValue: 2 }] }, options);
        const row = owner.rows.GetAt(0);
        assert.equal(row.amount, 2);
        assert.equal(graph.SetValues(owner, { rows: [{ wireValue: 2 }] }, options), false);
        assert.equal(owner.rows.GetAt(0), row);
    });
}

test("control fixture exposure aliases share a JS key and unmapped typed fields stay declared", () =>
{
    const info = ClassInfo.exposeToBlue(KeyNode);
    assert.equal(info.memberTable.find(row => row.name === "valueAlias").key, "value");
    assert.ok(info._typedFields.some(row => row.key === "privateOnly"));
});

test("control Copy and Clone preserve shared objects", () =>
{
    const source = new KeyNode(), dest = new KeyNode(), child = new KeyNode();
    child.value = 7;
    source.child = child;
    source.other = child;
    source.items = [ child, child ];
    assert.equal(graph.Copy(dest, source), dest);
    assert.notEqual(dest.child, child);
    assert.equal(dest.child, dest.other);
    assert.equal(dest.items[0], dest.child);
    assert.equal(dest.items[1], dest.child);
    const clone = graph.Clone(source);
    assert.notEqual(clone.child, child);
    assert.equal(clone.child, clone.other);
    assert.equal(clone.items[0], clone.child);
});


test("ClassInfo name membership uses declarations without constructing or reading instances", () =>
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
    assert.equal(info.HasMemberName("typedOnly"), true);
    assert.equal(info.HasMemberName("scalarAlias"), true);
    assert.equal(info.HasMemberName("scalarValue"), false);
    assert.equal(info.HasMemberName("GetGuid"), false);
    assert.equal(info.HasMemberName("_type"), false);
    assert.equal(info.HasMemberName("unknownField"), false);
    assert.equal(constructions, 0);
});
