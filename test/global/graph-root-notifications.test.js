import assert from "node:assert/strict";
import test from "node:test";
import { IRoot } from "../../npm/dist/blue/index.js";
import { ICjsGraphRoot } from "../../npm/dist/global/graph/ICjsGraphRoot.js";
import { meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";

for (const [ Base, suffix ] of [[ IRoot, "Native" ], [ ICjsGraphRoot, "Plain" ]])
{
    class NotificationRoot extends Base
    {
        first = 1;
        second = 2;
        quiet = 3;
        calls = [];
        answer = true;

        _OnNotifyMember(key)
        {
            this.calls.push(key);
            return key === "refuse" ? false : this.answer;
        }
    }

    for (const key of [ "first", "second", "quiet" ])
    {
        meta.decorateField(NotificationRoot, key, type.float64);
    }
    meta.define({
        name: "GraphNotification" + suffix,
        members: [
            [ meta.ATTR, "firstAlias", meta.READWRITE | meta.NOTIFY, "first" ],
            [ meta.ATTR, "second", meta.READWRITE | meta.NOTIFY ],
            [ meta.ATTR, "quiet", meta.READWRITE ]
        ]
    })(NotificationRoot);

    test(`${suffix}: single notification preserves the body's return value`, () =>
    {
        const object = new NotificationRoot();
        const answer = {};
        object.answer = answer;
        assert.equal(object.OnModified("first"), answer);
        assert.deepEqual(object.calls, [ "first" ]);
    });

    test(`${suffix}: explicit keys retain order, repetitions and caller selection`, () =>
    {
        const object = new NotificationRoot();
        assert.equal(object.OnModified([ "second", "quiet", "second" ]), true);
        assert.deepEqual(object.calls, [ "second", "quiet", "second" ]);
    });

    test(`${suffix}: refusal does not prevent the remaining batch notifications`, () =>
    {
        const object = new NotificationRoot();
        assert.equal(object.OnModified([ "first", "refuse", "second" ]), false);
        assert.deepEqual(object.calls, [ "first", "refuse", "second" ]);
    });

    test(`${suffix}: omitted keys select own NOTIFY members by JavaScript key`, () =>
    {
        const object = new NotificationRoot();
        assert.equal(object.OnModified(), true);
        assert.deepEqual(object.calls, [ "first", "second" ]);
    });

    test(`${suffix}: an empty batch does no work and succeeds`, () =>
    {
        const object = new NotificationRoot();
        assert.equal(object.OnModified([]), true);
        assert.deepEqual(object.calls, []);
    });

    test(`${suffix}: only literal false refuses a batch`, () =>
    {
        const object = new NotificationRoot();
        for (const answer of [ 0, undefined ])
        {
            object.answer = answer;
            object.calls.length = 0;
            assert.equal(object.OnModified([ "first", "second" ]), true);
            assert.deepEqual(object.calls, [ "first", "second" ]);
        }
    });

    test(`${suffix}: omitted keys include nonpersistent notification accessors without reading them`, () =>
    {
        class AccessorRoot extends Base
        {
            calls = [];

            get propertyValue()
            {
                throw new Error("notification must not read an accessor");
            }

            _OnNotifyMember(key)
            {
                this.calls.push(key);
                return true;
            }
        }
        meta.define({
            name: "GraphNotificationAccessor" + suffix,
            members: [[ meta.ATTR, "propertyAlias", meta.READ | meta.NOTIFY, "propertyValue" ]]
        })(AccessorRoot);
        const info = ClassInfo.exposeToBlue(AccessorRoot);
        assert.equal(info.memberTable[0].role, "property");
        assert.equal(info.memberTable[0].notify, true);
        assert.equal(info.GetEntries().some(row => row.key === "propertyValue"), false);
        const object = new AccessorRoot();
        assert.equal(object.OnModified(), true);
        assert.deepEqual(object.calls, [ "propertyValue" ]);
    });

    test(`${suffix}: notification exceptions propagate unchanged`, () =>
    {
        const object = new NotificationRoot();
        const failure = new Error("notification failed");
        object._OnNotifyMember = () =>
        {
            throw failure;
        };
        assert.throws(() => object.OnModified("first"), error => error === failure);
    });

    // Every NOTIFY row in walk order (ClassInfo.GetNotifyKeys): a nearer quiet row of a name does not hide the
    // parent's NOTIFY row, and each NOTIFY row of a repeated name is told.
    test(`${suffix}: implicit selection tells every NOTIFY row in walk order`, () =>
    {
        class DerivedNotification extends NotificationRoot
        {
            quietShadow = 4;
            duplicateFirst = 5;
            duplicatePersisted = 6;
        }
        for (const key of [ "quietShadow", "duplicateFirst", "duplicatePersisted" ])
        {
            meta.decorateField(DerivedNotification, key, type.float64);
        }
        meta.define({
            name: "GraphNotificationDerived" + suffix,
            inherit: [ NotificationRoot ],
            chainTo: NotificationRoot,
            members: [
                [ meta.ATTR, "firstAlias", meta.READWRITE, "quietShadow" ],
                [ meta.ATTR, "duplicate", meta.READ | meta.NOTIFY, "duplicateFirst" ],
                [ meta.ATTR, "duplicate", meta.READ | meta.PERSIST | meta.NOTIFY, "duplicatePersisted" ]
            ]
        })(DerivedNotification);
        const object = new DerivedNotification();
        assert.equal(object.OnModified(), true);
        assert.deepEqual(object.calls, [ "duplicateFirst", "duplicatePersisted", "first", "second" ]);
    });

    // Carbon tells only a destination whose interface table maps INotify (Copier.cpp:140-145; CE-315).
    test(`${suffix}: values store every member and tell an object without INotify nothing`, () =>
    {
        class PatchRoot extends Base
        {
            first = 0;
            second = 0;
            quiet = 0;
            calls = [];
            batches = [];

            _OnNotifyMember(key)
            {
                this.calls.push([ key, this.first, this.second, this.quiet ]);
                return true;
            }

            OnModified(keys, options)
            {
                this.batches.push(keys);
                return ICjsGraphRoot.prototype.OnModified.call(this, keys, options);
            }
        }
        for (const key of [ "first", "second", "quiet" ])
        {
            meta.decorateField(PatchRoot, key, type.float64);
        }
        meta.define({
            name: "GraphNotificationPatch" + suffix,
            members: [
                [ meta.ATTR, "first", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
                [ meta.ATTR, "second", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
                [ meta.ATTR, "quiet", meta.READWRITE | meta.PERSIST ]
            ]
        })(PatchRoot);
        const object = new PatchRoot();
        assert.equal(object.SetValues({ first: 1, second: 2, quiet: 3 }), true);
        assert.deepEqual([ object.first, object.second, object.quiet ], [ 1, 2, 3 ]);
        assert.deepEqual(object.batches, []);
        assert.deepEqual(object.calls, []);
    });
}
