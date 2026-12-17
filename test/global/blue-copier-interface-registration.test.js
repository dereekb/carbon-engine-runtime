import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";
import { Copier } from "../../npm/dist/blue/exposure/Copier.js";
import { ICopierCustomAssignment } from "../../npm/dist/blue/exposure/interfaces/ICopierCustomAssignment.js";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { INotify } from "../../npm/dist/blue/exposure/interfaces/INotify.js";
import { type, be, meta } from "../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { BeClasses, getClassRegistration, unregisterClass } from "../../npm/dist/blue/exposure/registry.js";
import { listHolders } from "../support/listMembers.js";

function withReplacement(name, Contract, exercise)
{
    const registration = getClassRegistration(name);
    assert.equal(registration.type, Contract);
    class Replacement { static className = name; }

    try
    {
        assert.equal(unregisterClass(name), true);
        exercise();
        assert.equal(ClassInfo.registerClassInfo({ name, type: Replacement }), true);
        exercise();
    }
    finally
    {
        unregisterClass(name);
        assert.equal(ClassInfo.registerClassInfo(registration), true);
    }
}

test("raw Copier dispatches lifecycle callbacks only for their registered interface constructors", () =>
{
    assert.equal(BeClasses, null);
    class Host extends IRoot
    {
        value = 0;
        calls = [];
        Initialize() { this.calls.push([ "initialize", this.value ]); return true; }
        OnModified(member) { this.calls.push([ member, this.value ]); return true; }
    }
    meta.decorateField(Host, "value", type.uint32);
    be.define({ name: "CopierOwnershipLifecycle", interfaces: [ IInitialize, INotify ], members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(Host);
    const copy = () =>
    {
        const result = new Copier().CopyTo(Object.assign(new Host(), { value: 7 }));
        assert.equal(result.value, 7);
        return result.calls;
    };

    assert.deepEqual(copy(), [ [ "initialize", 7 ] ]);
    withReplacement("IInitialize", IInitialize, () =>
    {
        assert.deepEqual(copy(), [ [ "value", 7 ] ]);
        withReplacement("INotify", INotify, () => assert.deepEqual(copy(), []));
        assert.deepEqual(copy(), [ [ "value", 7 ] ]);
    });
    assert.deepEqual(copy(), [ [ "initialize", 7 ] ]);
});

test("raw Copier runs registered custom assignment before initialization", () =>
{
    assert.equal(BeClasses, null);
    class Host extends IRoot
    {
        value = 0;
        calls = [];
        AssignTo(destination) { destination.calls.push([ "assign", this.value, destination.value ]); return true; }
        Initialize() { this.calls.push([ "initialize", this.value ]); return true; }
    }
    meta.decorateField(Host, "value", type.uint32);
    be.define({ name: "CopierOwnershipAssignment", interfaces: [ ICopierCustomAssignment, IInitialize ], members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(Host);

    const copy = () => new Copier().CopyTo(Object.assign(new Host(), { value: 9 })).calls;
    const both = [ [ "assign", 9, 9 ], [ "initialize", 9 ] ];
    assert.deepEqual(copy(), both);
    withReplacement("ICopierCustomAssignment", ICopierCustomAssignment, () =>
    {
        assert.deepEqual(copy(), [ [ "initialize", 9 ] ]);
    });
    assert.deepEqual(copy(), both);
});

test("raw Copier copies native pointer members without initializing BeClasses", () =>
{
    assert.equal(BeClasses, null);
    class Child extends IRoot { value = 0; }
    meta.decorateField(Child, "value", type.int32);
    be.define({ name: "RawCopierPointerChild", members: [ [ be.ATTR, "value", be.PERSIST ] ] })(Child);
    class PointerHost extends IRoot { child = null; }
    meta.decorateField(PointerHost, "child", type.rootRef("RawCopierPointerChild"));
    be.define({ name: "RawCopierPointerHost", members: [ [ be.ATTR, "child", be.PERSIST ] ] })(PointerHost);
    const source = new PointerHost();
    source.child = Object.assign(new Child(), { value: 19 });
    const copy = new Copier().CopyTo(source);
    assert.equal(copy.child.constructor, Child);
    assert.notEqual(copy.child, source.child);
    assert.equal(copy.child.value, 19);
    assert.equal(BeClasses, null);
});

test("Copier retains configured list storage while IList registration changes", async () =>
{
    // BlueList loads the facade; keep that import after the raw Copier callback checks. A list claims and releases its
    // items through the desMan, so Blue is composed here too.
    await import("../../npm/dist/blue/index.js");
    const { BlueList } = await import("../../npm/dist/blue/exposure/BlueList.js");
    const { IList } = await import("../../npm/dist/blue/exposure/interfaces/IList.js");
    const { IListNotify } = await import("../../npm/dist/blue/exposure/interfaces/IListNotify.js");
    const { BLUELISTEVENT } = await import("../../npm/dist/blue/exposure/consts/index.js");
    const itemName = "CopierOwnershipListItem";
    class Item {}
    class OtherItem {}
    be.define({ name: itemName })(Item);
    be.define({ name: "CopierOwnershipListOtherItem" })(OtherItem);
    const boundList = listHolders({ IRoot, BlueList, ClassInfo, meta, type, be });
    class Leaf extends IRoot { value = 0; }
    meta.decorateField(Leaf, "value", type.int32);
    be.define({ name: "CopierOwnershipListLeaf", interfaces: [ Item ], members: [
    [ be.ATTR, "value", be.PERSIST ]
  ] })(Leaf);
    class Host extends IRoot { items = null; }
    meta.decorateField(Host, "items", type.list(itemName));
    be.define({ name: "CopierOwnershipListHost", members: [
    [ be.ATTR, "items", be.PERSIST ]
  ] })(Host);
    class Observer extends IListNotify
    {
        calls = [];
        OnListModified(event) { this.calls.push(event); }
    }
    const leaf = value => Object.assign(new Leaf(), { value });
    const list = (value, contract = Item) =>
    {
        const items = boundList(contract);
        items.push(leaf(value));
        return items;
    };
    const host = items => Object.assign(new Host(), { items });
    const check = () =>
    {
        const source = host(list(7)), original = list(3), destination = host(original);
        const observer = new Observer();
        original.SetNotify(observer);
        assert.equal(new Copier().CopyTo(source, destination), destination);
        assert.equal(destination.items, original);
        assert.equal(original.length, 1);
        assert.equal(original[0].value, 7);
        assert.notEqual(original[0], source.items[0]);
        assert.deepEqual(observer.calls, [ BLUELISTEVENT.BELIST_UNLOADSTART, BLUELISTEVENT.BELIST_LOADFINISHED ]);

        for (const [ from, to ] of [
            [ list(7), list(3, OtherItem) ],
            [ list(7), [ leaf(3) ] ],
            [ [ leaf(7) ], list(3) ],
            [ list(7), null ]
        ])
        {
            const target = host(to);
            assert.equal(new Copier().CopyTo(host(from), target), null);
            assert.equal(target.items, to);
            if (to !== null) assert.deepEqual(Array.from(to, item => item.value), [ 3 ]);
        }
    };

    const registration = getClassRegistration("IList");
    assert.equal(registration.type, IList);
    check();
    assert.equal(unregisterClass("IList"), true);
    try
    {
        check();
        class Replacement {}
        assert.equal(ClassInfo.registerClassInfo({ name: "IList", type: Replacement }), true);
        check();
    }
    finally
    {
        unregisterClass("IList");
        assert.equal(ClassInfo.registerClassInfo(registration), true);
    }
    check();
});
