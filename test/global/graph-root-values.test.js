import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot } from "../../npm/dist/blue/index.js";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";
import { ICjsGraphRoot } from "../../npm/dist/global/graph/ICjsGraphRoot.js";
import { meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";

class NativeRoot extends IRoot
{
    value = 1;
    name = "";
    items = [];
}

class PlainRoot extends ICjsGraphRoot
{
    value = 1;
    name = "";
    items = [];
}

for (const [ Constructor, classId ] of [
    [ NativeRoot, "GraphDoorNativeRoot" ],
    [ PlainRoot, "GraphDoorPlainRoot" ]
])
{
    meta.decorateField(Constructor, "value", type.float64);
    meta.decorateField(Constructor, "name", type.string);
    meta.decorateField(Constructor, "items", type.list(classId));
    meta.define({
        name: classId,
        members: [
            [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ],
            [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
            [ meta.ATTR, "items", meta.READWRITE | meta.PERSIST ]
        ]
    })(Constructor);

    const defaults = { _type: classId, value: 1, name: "", items: [] };

    test(`${classId}: service control already supplies the selected root contract`, () =>
    {
        const object = new Constructor();
        assert.deepEqual(blue.classes.graph.GetValues(object), defaults);
        assert.deepEqual(blue.classes.graph.GetValues(object, { skipDefaults: true }), { _type: classId });
        assert.equal(blue.classes.graph.SetValues(object, { value: 3 }), true);
        assert.equal(object.value, 3);
        assert.equal(blue.classes.graph.SetValues(object, { value: 3 }), false);
        assert.throws(() => blue.classes.graph.SetValues(object, new Constructor()), TypeError);
        const child = new Constructor();
        object.items.push(child);
        assert.equal(blue.classes.graph.GetValues(object).items[0]._guid, child.GetGuid());
        assert.equal(Object.hasOwn(blue.classes.graph.GetValues(object, { skipGUIDs: true }).items[0], "_guid"), false);
    });

    test(`${classId}: GetValues keeps defaults and the concrete type`, () =>
    {
        assert.deepEqual(new Constructor().GetValues(), defaults);
    });

    test(`${classId}: skipDefaults elides default members and retains the type`, () =>
    {
        const object = new Constructor();
        object.name = "changed";
        assert.deepEqual(object.GetValues({ skipDefaults: true }), { _type: classId, name: "changed" });
    });

    test(`${classId}: SetValues returns true and then false`, () =>
    {
        const object = new Constructor();
        assert.equal(object.SetValues({ name: "changed", value: 4 }), true);
        assert.equal(object.value, 4);
        assert.equal(object.name, "changed");
        assert.equal(object.SetValues({ value: 4, name: "changed" }), false);
    });

    test(`${classId}: mask zero excludes reads`, () =>
    {
        const object = new Constructor();
        assert.deepEqual(object.GetValues({ mask: 0 }), { _type: classId });
    });

    test(`${classId}: mask zero excludes writes`, () =>
    {
        const object = new Constructor();
        assert.equal(object.SetValues({ value: 8 }, { mask: 0 }), false);
        assert.equal(object.value, 1);
    });

    test(`${classId}: JSON target writes nonfinite text while values keep numbers`, () =>
    {
        const object = new Constructor();
        object.value = Infinity;
        assert.equal(object.GetValues({ target: "values" }).value, Infinity);
        const json = object.GetValues({ target: "json" });
        assert.equal(json.value, "Infinity");
        assert.equal(JSON.parse(JSON.stringify(json)).value, "Infinity");
    });

    test(`${classId}: JSON source reads nonfinite text`, () =>
    {
        const object = new Constructor();
        assert.equal(object.SetValues({ value: "-Infinity" }, { source: "json" }), true);
        assert.equal(object.value, -Infinity);
    });

    test(`${classId}: list values keep child types and honor skipGUIDs`, () =>
    {
        const object = new Constructor();
        const child = new Constructor();
        object.items.push(child);
        const values = object.GetValues();
        assert.equal(values.items[0]._type, classId);
        assert.equal(values.items[0]._guid, child.GetGuid());
        const skipped = object.GetValues({ skipGUIDs: true });
        assert.equal(skipped.items[0]._type, classId);
        assert.equal(Object.hasOwn(skipped.items[0], "_guid"), false);
    });

    for (const target of [ "red", "black", "unknown" ])
    {
        test(`${classId}: GetValues rejects unsupported ${target} target`, () =>
        {
            const object = new Constructor();
            assert.throws(() => object.GetValues({ target }), TypeError);
        });

        test(`${classId}: SetValues rejects unsupported ${target} source`, () =>
        {
            const object = new Constructor();
            assert.throws(() => object.SetValues({ value: 9 }, { source: target }), TypeError);
            assert.equal(object.value, 1);
        });
    }

    for (const [ label, make ] of [
        [ "live root", () => new Constructor() ],
        [ "array", () => [] ],
        [ "null", () => null ],
        [ "date", () => new Date(0) ]
    ])
    {
        test(`${classId}: SetValues rejects a ${label} input`, () =>
        {
            const object = new Constructor();
            assert.throws(() => object.SetValues(make()), TypeError);
            assert.equal(object.value, 1);
        });
    }
}

class DoorRow
{
    name = "";
    weight = 0;
}
meta.decorateField(DoorRow, "name", meta.struct.SHAREDSTRING_1(0));
meta.decorateField(DoorRow, "weight", meta.struct.FLOAT32_1(8));
meta.struct.define({ size: 16 })(DoorRow);
meta.define({ name: "GraphDoorRow" })(DoorRow);

class DoorStructures extends ICjsGraphRoot
{
    rows = new BlueStructureList(DoorRow);
}
meta.decorateField(DoorStructures, "rows", type.structList("GraphDoorRow"));
meta.define({
    name: "GraphDoorStructures",
    members: [
        [ meta.ATTR, "rows", meta.PERSIST ]
    ]
})(DoorStructures);

for (const target of [ "values", "json" ])
{
    test(`${target}: structure-list items carry _type out and accept it in`, () =>
    {
        const object = DoorStructures.from({ rows: [ { _type: "GraphDoorRow", name: "a", weight: 2 } ] }, { source: target });
        assert.equal(object.rows.GetSize(), 1);
        assert.equal(object.rows.GetAt(0).weight, 2);

        const values = object.GetValues({ target });
        assert.deepEqual(values.rows, [ { _type: "GraphDoorRow", name: "a", weight: 2 } ]);
        assert.equal(object.SetValues(values, { source: target }), false);
        assert.equal(object.SetValues({ rows: [ { name: "a", weight: 2 } ] }, { source: target }), false);
        assert.equal(DoorStructures.from(values, { source: target }).rows.GetAt(0).name, "a");
    });

    test(`${target}: a structure-list item whose _type names another class is refused`, () =>
    {
        const object = new DoorStructures();
        assert.throws(() => object.SetValues({ rows: [ { _type: "GraphDoorStructures", name: "a", weight: 2 } ] }, { source: target }),
            /values of GraphDoorStructures cannot go into a GraphDoorRow/);
        assert.equal(object.rows.GetSize(), 0);
    });
}

test("ICjsGraphRoot forwards every operation and holds per-object state", () =>
{
    class Rooted extends ICjsGraphRoot
    {
        name = "";
        weight = 1;
    }
    class Derived extends Rooted {}
    meta.decorateField(Rooted, "name", type.string);
    meta.decorateField(Rooted, "weight", type.float32);
    meta.define({
        name: "GraphValueRooted",
        members: [
            [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
            [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ]
        ]
    })(Rooted);
    meta.define({ name: "GraphValueRootedDerived", chainTo: Rooted })(Derived);

    const options = { mask: ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS };
    const object = Rooted.from({ name: "a" }, options);
    assert.equal(object.constructor, Rooted);
    assert.equal(object.__cjs, null);
    assert.deepEqual(object.GetValues(options), { _type: "GraphValueRooted", name: "a", weight: 1 });
    assert.equal(object.SetValues({ weight: 2, name: "b" }, options), true);
    assert.deepEqual(object.GetValues(options), { _type: "GraphValueRooted", name: "b", weight: 2 });
    assert.equal(object.SetValues({ name: "b" }, options), false);

    // The state is no member: values leave it out, and a clone or a copy starts with none.
    object.GetGuid();
    const state = object.__cjs;
    assert.equal("__cjs" in object.GetValues(options), false);

    const clone = object.Clone(options);
    assert.notEqual(clone, object);
    assert.equal(clone.__cjs, null);
    assert.deepEqual(clone.GetValues(options), object.GetValues(options));

    const target = new Rooted();
    assert.equal(target.Copy(object, options), target);
    assert.deepEqual(target.GetValues(), { _type: "GraphValueRooted", name: "b", weight: 2 });
    assert.equal(target.__cjs, null);
    assert.equal(object.__cjs, state);

    const visited = [];
    assert.equal(object.Traverse(visited.push.bind(visited)), 1);
    assert.equal(visited[0], object);
});

test("from keeps its concrete class contract; clone keeps the source's class", () =>
{
    class Base extends ICjsGraphRoot { name = ""; }
    class Derived extends Base {}
    meta.decorateField(Base, "name", type.string);
    meta.define({
        name: "GraphDoorBase",
        members: [
            [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ]
        ]
    })(Base);
    meta.define({ name: "GraphDoorDerived", chainTo: Base })(Derived);
    const options = { mask: ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS };
    const base = Base.from({ name: "a" }, options), derived = Derived.from({ name: "d", _type: "GraphDoorDerived" }, options);
    assert.equal(base.constructor, Base);
    assert.equal(derived.constructor, Derived);

    const clone = Base.clone(derived, options);
    assert.notEqual(clone, derived);
    assert.equal(clone.constructor, Derived);
    assert.equal(clone.name, "d");

    assert.throws(() => Base.from({ _type: "GraphDoorDerived" }, options), /ClassFrom: values of GraphDoorDerived cannot make a GraphDoorBase/);
    assert.equal(derived.name, "d", "refused creation leaves the existing derived object unchanged");
});

test("a live object in values is stored as given, not copied (BlueVariable.cpp:385-396)", () =>
{
    // The member's declared class is an interface, which values must otherwise name with _type.
    class LiveHolder extends ICjsGraphRoot { child = null; }
    meta.decorateField(LiveHolder, "child", type.rootRef("IRoot"));
    meta.define({
        name: "GraphDoorLiveHolder",
        members: [
            [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ]
        ]
    })(LiveHolder);
    const live = new NativeRoot(), item = new NativeRoot();
    live.value = 5;
    live.items.push(item);
    live.GetGuid();

    const holder = new LiveHolder();
    assert.equal(blue.classes.graph.SetValues(holder, { child: live }), true);
    assert.equal(holder.child, live, "the object itself, as Carbon's pointer set stores it");
    assert.equal(holder.child.items[0], item, "what it holds is its own, untouched");
    assert.equal(blue.classes.graph.SetValues(holder, { child: live }), false, "the same object again changes nothing");

    const built = blue.classes.graph.ClassFrom(LiveHolder, { child: live });
    assert.equal(built.child, live);
});

test("a live object with a populated structure list is stored by identity, its rows not read as values", () =>
{
    class StructuresHolder extends ICjsGraphRoot { child = null; }
    meta.decorateField(StructuresHolder, "child", type.object.ref("GraphDoorStructures"));
    meta.define({
        name: "GraphDoorStructuresHolder",
        members: [
            [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ]
        ]
    })(StructuresHolder);
    const live = new DoorStructures(), row = new DoorRow();
    row.name = "loaded";
    row.weight = 2;
    live.rows.Append(row);

    const holder = new StructuresHolder();
    assert.equal(blue.classes.graph.SetValues(holder, { child: live }), true);
    assert.equal(holder.child, live);
    assert.equal(live.rows.GetSize(), 1);
    assert.equal(live.rows.GetAt(0).name, "loaded");
});
