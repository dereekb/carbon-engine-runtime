import assert from "node:assert/strict";
import test from "node:test";
import { CjsSOFUpdater } from "../../../npm/dist/sof/index.js";
import { IInitialize, INotify } from "../../../npm/dist/blue/index.js";
import { be, meta, type } from "../../../npm/dist/global/blueexposure/index.js";
import { ClassInfo } from "../../../npm/dist/global/blueexposure/ClassInfo.js";

function DefineOwner(name, interfaces)
{
    class Owner
    {
        value = 0;
        quiet = 0;
        vector = new Float32Array([1, 2, 3]);
        label = "old";
        initialized = 0;
        notifications = [];
        Initialize() { this.initialized++; return true; }
        OnModified(key) { this.notifications.push([key, this.value, this.quiet]); return true; }
    }
    meta.decorateField(Owner, "value", type.float32);
    meta.decorateField(Owner, "quiet", type.float32);
    meta.decorateField(Owner, "vector", type.vec3);
    meta.decorateField(Owner, "label", type.string);
    be.define({ name, interfaces, members: [
        [be.ATTR, "value", be.READWRITE | be.PERSIST | be.NOTIFY],
        [be.ATTR, "quiet", be.READWRITE | be.PERSIST],
        [be.ATTR, "vector", be.READWRITE | be.PERSIST],
        [be.ATTR, "label", be.READWRITE | be.PERSIST]
    ] })(Owner);
    return Owner;
}

test("SOF leaf updates notify a mapped owner once without initializing it", () =>
{
    for (const [name, interfaces] of [
        ["SofRowNotifyOnly", [INotify]],
        ["SofRowNotifyAndInitialize", [INotify, IInitialize]],
        ["SofRowUnmappedNotification", []]
    ])
    {
        const Owner = DefineOwner(name, interfaces), owner = new Owner();
        CjsSOFUpdater.readLeaves(owner, { value: 2, quiet: 3 });
        assert.equal(owner.value, 2);
        assert.equal(owner.quiet, 3);
        assert.equal(owner.initialized, 0);
        assert.deepEqual(owner.notifications, interfaces.includes(INotify) ? [["value", 2, 3]] : []);
    }
});

test("SOF preflight converts into separate storage and refuses invalid leaves", () =>
{
    const Owner = DefineOwner("SofRowConversion", []), owner = new Owner();
    const rows = ClassInfo.exposeToBlue(Owner).memberTable;
    const row = name => rows.find(entry => entry.name === name);
    const input = [0.1, 0.2, 0.3];
    const converted = CjsSOFUpdater.convertLeafValue(row("vector"), input);
    assert.deepEqual(Array.from(converted), input.map(Math.fround));
    assert.notEqual(converted, input);
    assert.notEqual(converted, owner.vector);
    assert.deepEqual(Array.from(owner.vector), [1, 2, 3]);
    assert.deepEqual(input, [0.1, 0.2, 0.3]);
    assert.equal(CjsSOFUpdater.convertLeafValue(row("label"), "prefix\0suffix"), "prefix");
    assert.throws(() => CjsSOFUpdater.convertLeafValue(row("vector"), [1, 2]), TypeError);
    assert.throws(() => CjsSOFUpdater.convertLeafValue(row("label"), 7), TypeError);
    assert.equal(owner.label, "old");
});
