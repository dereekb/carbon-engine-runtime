import assert from "node:assert/strict";
import test from "node:test";
import { blue, INotify, BlueList } from "../../npm/dist/blue/index.js";
import { meta, type, be } from "../../npm/dist/global/blueexposure/index.js";
import { bindListMember } from "../support/listMembers.js";

// Its _Destructor makes its ending not empty, so a release waits for claims.
class DeleteLeaf extends INotify
{
    value = 0;
    notices = [];
    _Destructor() {}
    _OnNotifyMember(key)
    {
        this.notices.push(key);
        return true;
    }
}
meta.decorateField(DeleteLeaf, "value", type.int32);
be.define({ name: "ListDeleteLeaf", inherit: [INotify], interfaces: [INotify], chainTo: INotify,
    members: [[be.ATTR, "value", be.PERSIST | be.NOTIFY]] })(DeleteLeaf);

class OtherLeaf extends DeleteLeaf
{
}
be.define({ name: "ListDeleteOtherLeaf", inherit: [DeleteLeaf], chainTo: DeleteLeaf })(OtherLeaf);

/** Each kind of object list, the plain array list filled at construction as a wrapper fills it at discovery. */
class DeleteOwner extends INotify
{
    items = new BlueList();
    plain = [];
    refs = [];
    child = null;
    inner = new DeleteLeaf();
    other = 0;
    notices = [];
    constructor()
    {
        super();
        bindListMember(this.items, DeleteOwner, "items");
        for (const value of [1, 2])
        {
            const leaf = new DeleteLeaf();
            leaf.value = value;
            this.plain.push(leaf);
        }
    }
    _OnNotifyMember(key)
    {
        this.notices.push(key);
        return true;
    }
}
meta.decorateField(DeleteOwner, "items", type.list("ListDeleteLeaf"));
meta.decorateField(DeleteOwner, "plain", type.list("ListDeleteLeaf"));
meta.decorateField(DeleteOwner, "refs", type.object.ref.array("ListDeleteLeaf"));
meta.decorateField(DeleteOwner, "child", type.object.ref("ListDeleteLeaf"));
meta.decorateField(DeleteOwner, "inner", type.object.embed("ListDeleteLeaf"));
meta.decorateField(DeleteOwner, "other", type.int32);
be.define({ name: "ListDeleteOwner", inherit: [INotify], interfaces: [INotify], chainTo: INotify, members: [
    [be.ATTR, "items", be.PERSIST | be.NOTIFY],
    [be.ATTR, "plain", be.PERSIST | be.NOTIFY],
    [be.ATTR, "refs", be.PERSIST | be.NOTIFY],
    [be.ATTR, "child", be.PERSIST | be.NOTIFY],
    [be.ATTR, "inner", be.PERSIST | be.NOTIFY],
    [be.ATTR, "other", be.PERSIST | be.NOTIFY]
] })(DeleteOwner);

const manager = blue.desMan;
await manager.Initialize(blue);

/**
 * Runs a body with every DestructChild call recorded, then ends whatever it left waiting.
 * @param {function(object[]): void} body The test body, given the recorded calls.
 * @returns {void}
 */
function withRemovals(body)
{
    const original = manager.DestructChild, calls = [];
    manager.DestructChild = function (options)
    {
        calls.push({ ...options });
        return original.call(this, options);
    };
    try
    {
        body(calls);
    }
    finally
    {
        delete manager.DestructChild;
        assert.equal(manager.DestructChild, original);
        manager.ProcessAllPendingDeletes();
    }
}

/**
 * An owner whose given list holds two leaves, values 1 and 2.
 * @param {string} key The list member.
 * @returns {{owner: DeleteOwner, a: DeleteLeaf, b: DeleteLeaf, storage: Array}} The owner, its leaves and the list.
 */
function filled(key)
{
    const owner = new DeleteOwner();
    if (key !== "plain")
    {
        for (const value of [1, 2])
        {
            const leaf = new DeleteLeaf();
            leaf.value = value;
            if (key === "items") assert.equal(owner.items.Append(leaf), true);
            else owner.refs.push(leaf);
        }
    }
    const storage = owner[key];
    return { owner, a: storage[0], b: storage[1], storage };
}

for (const target of ["values", "json"])
{
    const options = { target };

    for (const key of ["items", "plain", "refs"])
    {
        const prefix = `${target} ${key}`;

        test(`${prefix}: _delete by guid ends the item through DestructChild and tells the list member once`, () => withRemovals(calls =>
        {
            const { owner, a, b, storage } = filled(key);
            assert.equal(owner.SetValues({ [key]: [{ _guid: a.GetGuid(), _delete: true }], other: 3 }, options), true);
            assert.equal(owner[key], storage);
            assert.deepEqual(Array.from(owner[key]), [b]);
            assert.equal(calls.length, 1);
            assert.equal(calls[0].parent, owner);
            assert.equal(calls[0].member, key);
            assert.equal(calls[0].child, a);
            assert.equal(calls[0].index, 0);
            assert.equal(calls[0].skipNotify, true);
            assert.equal(a.IsPendingDestruct(), true);
            assert.deepEqual(owner.notices, [key, "other"]);
            manager.ProcessAllPendingDeletes();
            assert.equal(a.IsDestructed(), true);
            assert.equal(b.IsDestructed(), false);
        }));

        test(`${prefix}: two removals, an edit and an append share one notice of the list member`, () => withRemovals(calls =>
        {
            const { owner, a, b } = filled(key);
            assert.equal(owner.SetValues({ [key]: [{ _guid: a.GetGuid(), _delete: true }, { _type: "ListDeleteLeaf", value: 5 }] }, options), true);
            const appended = owner[key][1];
            assert.equal(appended.value, 5);
            assert.equal(owner.SetValues({ [key]: [
                { _guid: b.GetGuid(), _delete: true },
                { _type: "ListDeleteLeaf", _guid: appended.GetGuid(), value: 6 },
                { _guid: appended.GetGuid(), _delete: true }
            ] }, options), true);
            assert.deepEqual(Array.from(owner[key]), []);
            assert.deepEqual(calls.map(call => call.child), [a, b, appended]);
            assert.deepEqual(owner.notices, [key, key]);
        }));

        test(`${prefix}: an unknown guid throws and removes nothing`, () => withRemovals(calls =>
        {
            const { owner, a, b } = filled(key);
            for (const item of [{ _guid: -1, _delete: true }, { _type: "ListDeleteLeaf", _guid: -1, value: 9 }])
            {
                assert.throws(() => owner.SetValues({ [key]: [item] }, options),
                    error => error instanceof TypeError && error.message.includes(key));
            }
            assert.deepEqual(Array.from(owner[key]), [a, b]);
            assert.deepEqual(calls, []);
            assert.deepEqual(owner.notices, []);
        }));
    }

    test(`${target}: values saved with guids from one object throw in a fresh object whose list was filled at construction`, () => withRemovals(calls =>
    {
        const source = new DeleteOwner(), fresh = new DeleteOwner(), held = Array.from(fresh.plain);
        const values = blue.classes.graph.GetValues(source, options);
        assert.equal(values.plain[0]._guid, source.plain[0].GetGuid());
        assert.throws(() => fresh.SetValues(values, options), error => error instanceof TypeError && error.message.includes("plain"));
        assert.deepEqual(Array.from(fresh.plain), held);
        assert.deepEqual(calls, []);
    }));

    test(`${target}: embedded lists and objects cannot be deleted, nulled or replaced`, () => withRemovals(calls =>
    {
        const owner = new DeleteOwner(), items = owner.items, plain = owner.plain, inner = owner.inner;
        const attempts = [
            { items: null },
            { plain: null },
            { items: { _delete: true } },
            { plain: { _type: "ListDeleteLeaf" } },
            { inner: null },
            { inner: { _delete: true } },
            { inner: { _type: "ListDeleteLeaf", _guid: -1 } },
            { inner: { _type: "ListDeleteOtherLeaf" } }
        ];
        for (const values of attempts)
            assert.throws(() => owner.SetValues(values, options), TypeError, JSON.stringify(values));
        assert.equal(owner.items, items);
        assert.equal(owner.plain, plain);
        assert.equal(owner.inner, inner);
        assert.equal(inner.IsPendingDestruct(), false);
        assert.deepEqual(calls, []);
        assert.deepEqual(owner.notices, []);
    }));

    test(`${target}: an embedded object's own guid edits it in place`, () => withRemovals(calls =>
    {
        const owner = new DeleteOwner(), inner = owner.inner;
        assert.equal(owner.SetValues({ inner: { _type: "ListDeleteLeaf", _guid: inner.GetGuid(), value: 4 } }, options), true);
        assert.equal(owner.inner, inner);
        assert.equal(inner.value, 4);
        assert.deepEqual(calls, []);
    }));

    test(`${target}: null on a pointer member releases it through DestructChild`, () => withRemovals(calls =>
    {
        const owner = new DeleteOwner(), old = owner.child = new DeleteLeaf();
        assert.equal(owner.SetValues({ child: null }, options), true);
        assert.equal(owner.child, null);
        assert.equal(calls.length, 1);
        assert.equal(calls[0].parent, owner);
        assert.equal(calls[0].member, "child");
        assert.equal(calls[0].child, old);
        assert.equal(calls[0].skipNotify, true);
        assert.deepEqual(owner.notices, ["child"]);
        assert.equal(old.IsPendingDestruct(), true);
        manager.ProcessAllPendingDeletes();
        assert.equal(old.IsDestructed(), true);
    }));

    test(`${target}: replacing a pointer member's object ends the old one`, () => withRemovals(calls =>
    {
        const owner = new DeleteOwner(), old = owner.child = new DeleteLeaf();
        assert.equal(owner.SetValues({ child: { _type: "ListDeleteOtherLeaf", value: 7 } }, options), true);
        assert.equal(owner.child.constructor, OtherLeaf);
        assert.equal(owner.child.value, 7);
        assert.equal(calls.length, 1);
        assert.equal(calls[0].child, old);
        assert.equal(calls[0].skipNotify, true);
        assert.deepEqual(owner.notices, ["child"]);
        manager.ProcessAllPendingDeletes();
        assert.equal(old.IsDestructed(), true);
        assert.equal(owner.child.IsDestructed(), false);
    }));
}
