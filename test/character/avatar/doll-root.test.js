import assert from "node:assert/strict";
import test from "node:test";
import { CjsAvatarDoll } from "../../../npm/dist/character/avatar/CjsAvatarDoll.js";
import { IRoot } from "../../../npm/dist/blue/exposure/IRoot.js";
import { BeClasses } from "../../../npm/dist/global/blueexposure/registry.js";
import { ICjsGraphRoot } from "../../../npm/dist/global/graph/ICjsGraphRoot.js";
import { blue } from "../../../npm/dist/blue/index.js";

test("a doll has the selected IRoot identity and allocation-free initial graph state", () =>
{
    const doll = new CjsAvatarDoll();
    assert.equal(BeClasses.DynamicCast(doll, IRoot), doll);
    assert.equal(doll.__cjs, null);
    assert.equal(doll.IsDestructed(), false);
    assert.equal(doll.IsPendingDestruct(), false);
    assert.equal(doll.__cjs, null);
    assert.equal(doll.Destruct, IRoot.prototype.Destruct);
});

test("doll ending uses the inherited door once and exposes ended state to resource holders", () =>
{
    const doll = new CjsAvatarDoll();
    assert.equal(doll.Destruct(), true);
    assert.equal(doll.IsDestructed(), true);
    assert.equal(doll.IsPendingDestruct(), false);
    assert.equal(doll.Destruct(), false);
});

test("pending doll state remains alive and OnDestruct delegates after existing cleanup", t =>
{
    const doll = new CjsAvatarDoll(), options = { reason: "fixture" };
    // Pending as a released pointer's target is: marked, and on the desMan's list.
    blue.desMan._QueueDelete(doll, null);
    assert.equal(doll.IsPendingDestruct(), true);
    assert.equal(doll.IsDestructed(), false);
    let called = 0;
    t.mock.method(ICjsGraphRoot.prototype, "OnDestruct", function(received)
    {
        assert.equal(this, doll);
        assert.equal(received, options);
        assert.equal(doll.model, null);
        assert.equal(doll._pending.length, 0);
        called++;
        return true;
    });
    assert.equal(doll.Destruct(options), true);
    assert.equal(called, 1);
    assert.equal(doll.IsDestructed(), true);
});
