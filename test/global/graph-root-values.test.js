import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot } from "../../src/blue/index.js";
import { ICjsGraphRoot } from "../../src/global/graph/ICjsGraphRoot.js";
import { meta, type } from "../../src/global/blueexposure/index.js";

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
        assert.deepEqual(blue.classes.graph.SetValues(object, { value: 3 }), new Map([[ object, [ "value" ] ]]));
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

    test(`${classId}: SetValues returns the object-keyed Map and then false`, () =>
    {
        const object = new Constructor();
        const changes = object.SetValues({ name: "changed", value: 4 });
        assert.deepEqual(changes, new Map([[ object, [ "value", "name" ] ]]));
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

    test(`${classId}: JSON target reads nonfinite text`, () =>
    {
        const object = new Constructor();
        assert.deepEqual(object.SetValues({ value: "-Infinity" }, { target: "json" }), new Map([[ object, [ "value" ] ]]));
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

        test(`${classId}: SetValues rejects unsupported ${target} target`, () =>
        {
            const object = new Constructor();
            assert.throws(() => object.SetValues({ value: 9 }, { target }), TypeError);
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
