import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot } from "../../src/blue/index.js";
import { ICjsGraphRoot } from "../../src/global/graph/ICjsGraphRoot.js";
import { meta, type } from "../../src/global/blueexposure/index.js";
import { exposure as be } from "#be";

class NativeCopyRoot extends IRoot
{
    value = 1;
    left = null;
    right = null;
}

class PlainCopyRoot extends ICjsGraphRoot
{
    value = 1;
    left = null;
    right = null;
}

for (const Constructor of [ NativeCopyRoot, PlainCopyRoot ])
{
    const name = `GraphCopyDoor${Constructor.name}`;
    meta.decorateField(Constructor, "value", type.float64);
    meta.decorateField(Constructor, "left", type.object.ref(name));
    meta.decorateField(Constructor, "right", type.object.ref(name));
    const exposure = Constructor === NativeCopyRoot ? be : meta;
    exposure.define({
        name,
        members: [
            [ exposure.ATTR, "value", exposure.READWRITE | exposure.PERSIST ],
            [ exposure.ATTR, "left", exposure.READWRITE | exposure.PERSIST ],
            [ exposure.ATTR, "right", exposure.READWRITE | exposure.PERSIST ]
        ]
    })(Constructor);

    function source()
    {
        const root = new Constructor();
        root.value = 8;
        root.left = new Constructor();
        root.left.value = 17;
        root.right = root.left;
        return root;
    }

    function assertCopy(copy, original)
    {
        assert.equal(copy.constructor, Constructor);
        assert.notEqual(copy, original);
        assert.equal(copy.value, 8);
        assert.notEqual(copy.left, original.left);
        assert.equal(copy.left.value, 17);
        assert.equal(copy.left, copy.right);
        assert.equal(original.left, original.right);
    }

    test(`${name}: existing service clones shared topology`, () =>
    {
        const original = source();
        assertCopy(blue.classes.graph.Clone(original), original);
    });

    test(`${name}: instance Clone creates an independent graph`, () =>
    {
        const original = source();
        assertCopy(original.Clone(), original);
    });

    test(`${name}: static clone creates the source class`, () =>
    {
        const original = source();
        assertCopy(Constructor.clone(original), original);
    });

    test(`${name}: Copy writes source into this and returns this`, () =>
    {
        const original = source();
        const dest = new Constructor();
        assert.equal(dest.Copy(original), dest);
        assertCopy(dest, original);
        assert.equal(dest.Copy(original), dest);
        assert.equal(original.value, 8);
    });

    test(`${name}: Copy forwards the row mask`, () =>
    {
        const dest = new Constructor();
        assert.equal(dest.Copy(source(), { mask: 0 }), dest);
        assert.equal(dest.value, 1);
        assert.equal(dest.left, null);
    });

    test(`${name}: both clone doors forward the row mask`, () =>
    {
        const original = source();
        for (const copy of [ original.Clone({ mask: 0 }), Constructor.clone(original, { mask: 0 }) ])
        {
            assert.notEqual(copy, original);
            assert.equal(copy.value, 1);
            assert.equal(copy.left, null);
        }
    });

    test(`${name}: cloned objects receive independent session identities`, () =>
    {
        const original = source();
        const originalGuid = original.GetGuid();
        const childGuid = original.left.GetGuid();
        const copy = original.Clone();
        assert.notEqual(copy.GetGuid(), originalGuid);
        assert.notEqual(copy.left.GetGuid(), childGuid);
        assert.equal(original.GetGuid(), originalGuid);
    });

    test(`${name}: Copy retains the service's different-class refusal`, () =>
    {
        const Other = Constructor === NativeCopyRoot ? PlainCopyRoot : NativeCopyRoot;
        const dest = new Constructor();
        assert.throws(() => dest.Copy(new Other()), /GraphUpdater: values of .* cannot go into/);
        assert.equal(dest.value, 1);
    });
}

test("static clone uses the source class rather than the receiving constructor", () =>
{
    const source = new NativeCopyRoot();
    source.value = 29;
    const copy = PlainCopyRoot.clone(source);
    assert.equal(copy.constructor, NativeCopyRoot);
    assert.equal(copy.value, 29);
});

test("native BlueClasses.Copy remains its creation door", () =>
{
    const source = new NativeCopyRoot();
    source.value = 31;
    const copy = blue.classes.Copy(source);
    assert.notEqual(copy, source);
    assert.equal(copy.constructor, NativeCopyRoot);
    assert.equal(copy.value, 31);
});

test("Copy forwards exact receiver/source/options and a null failure", context =>
{
    const dest = new NativeCopyRoot();
    const source = new NativeCopyRoot();
    const options = { mask: 0 };
    const calls = [];
    context.mock.method(blue.classes.graph, "Copy", function (...args)
    {
        assert.equal(this, blue.classes.graph);
        calls.push(args);
        return null;
    });
    assert.equal(dest.Copy(source, options), null);
    assert.deepEqual(calls, [[ dest, source, options ]]);
});

test("both clone doors forward exact source/options and a null failure", context =>
{
    const source = new PlainCopyRoot();
    const options = { mask: 0 };
    const calls = [];
    context.mock.method(blue.classes.graph, "Clone", function (...args)
    {
        assert.equal(this, blue.classes.graph);
        calls.push(args);
        return null;
    });
    assert.equal(source.Clone(options), null);
    assert.equal(PlainCopyRoot.clone(source, options), null);
    assert.deepEqual(calls, [[ source, options ], [ source, options ]]);
});
