import assert from "node:assert/strict";
import test from "node:test";
import { transformSync } from "@babel/core";
import { rejectStaleNotificationCalls } from "../scripts/lib/notification-lint.js";

function lint(source)
{
    return transformSync(source, {
        filename: "notification-fixture.js",
        sourceType: "module",
        babelrc: false,
        configFile: false,
        code: false,
        ast: false,
        plugins: [
            [ "@babel/plugin-proposal-decorators", { version: "2023-11" } ],
            rejectStaleNotificationCalls
        ]
    });
}

for (const [name, source] of [
    ["native super body call", "class Child extends Base { _OnNotifyMember(key) { return super.OnModified(key); } }"],
    ["computed super body call", "class Child extends Base { _OnNotifyMember(key) { return super['OnModified'](key); } }"],
    ["super call from another method", "class Child extends Base { Refresh(key) { return super.OnModified(key); } }"],
    ["super is not a qualified public delegate", "class Child extends Base { /** @delegates Base#OnModified */ OnModified(key) { return super.OnModified(key); } }"],
    ["native prototype body call", "class Child { _OnNotifyMember(key) { return Base.prototype.OnModified.call(this, key); } }"],
    ["computed native prototype body call", "class Child { _OnNotifyMember(key) { return Base['prototype']['OnModified'].call(this, key); } }"],
    ["optional notification member body call", "class Child { _OnNotifyMember(key) { return Base.prototype?.OnModified.call(this, key); } }"],
    ["optional prototype owner body call", "class Child { _OnNotifyMember(key) { return Base?.prototype.OnModified.call(this, key); } }"],
    ["optional notification member is not a public delegate", "class Child { /** @delegates Base#OnModified */ OnModified(key) { return Base.prototype?.OnModified.call(this, key); } }"],
    ["optional prototype owner is not a public delegate", "class Child { /** @delegates Base#OnModified */ OnModified(key) { return Base?.prototype.OnModified.call(this, key); } }"],
    ["claimed delegation inside renamed body", "class Child { /** @delegates Base#OnModified */ _OnNotifyMember(key) { return Base.prototype.OnModified.call(this, key); } }"],
    ["claimed delegation inside another method", "class Child { /** @delegates Base#OnModified */ Refresh(key) { return Base.prototype.OnModified.call(this, key); } }"],
    ["missing delegation documentation", "class Child { OnModified(key) { return Base.prototype.OnModified.call(this, key); } }"],
    ["mismatched delegated base", "class Child { /** @delegates Other#OnModified */ OnModified(key) { return Base.prototype.OnModified.call(this, key); } }"],
    ["mismatched delegated method", "class Child { /** @delegates Base#_OnNotifyMember */ OnModified(key) { return Base.prototype.OnModified.call(this, key); } }"],
    ["ordinary comment is not delegation documentation", "class Child { // @delegates Base#OnModified\n OnModified(key) { return Base.prototype.OnModified.call(this, key); } }"],
    ["missing return", "class Child { /** @delegates Base#OnModified */ OnModified(key) { Base.prototype.OnModified.call(this, key); } }"],
    ["extra work in public wrapper", "class Child { /** @delegates Base#OnModified */ OnModified(key) { this.dirty = true; return Base.prototype.OnModified.call(this, key); } }"],
    ["wrong receiver", "class Child { /** @delegates Base#OnModified */ OnModified(key) { return Base.prototype.OnModified.call(other, key); } }"],
    ["missing forwarded options", "class Child { /** @delegates Base#OnModified */ OnModified(key, options) { return Base.prototype.OnModified.call(this, key); } }"],
    ["reordered parameters", "class Child { /** @delegates Base#OnModified */ OnModified(key, options) { return Base.prototype.OnModified.call(this, options, key); } }"],
    ["extra argument", "class Child { /** @delegates Base#OnModified */ OnModified(key) { return Base.prototype.OnModified.call(this, key, {}); } }"],
    ["static wrapper", "class Child { /** @delegates Base#OnModified */ static OnModified(key) { return Base.prototype.OnModified.call(this, key); } }"],
    ["async wrapper", "class Child { /** @delegates Base#OnModified */ async OnModified(key) { return Base.prototype.OnModified.call(this, key); } }"],
    ["apply instead of exact call", "class Child { /** @delegates Base#OnModified */ OnModified(...args) { return Base.prototype.OnModified.apply(this, args); } }"],
    ["nested callback is not the public forwarding body", "class Child { /** @delegates Base#OnModified */ OnModified(key) { return () => Base.prototype.OnModified.call(this, key); } }"],
    ["multiple conflicting delegation claims", "class Child { /** @delegates Base#OnModified\n * @delegates Other#OnModified */ OnModified(key) { return Base.prototype.OnModified.call(this, key); } }"]
])
{
    test(`notification lint refuses ${name}`, () =>
    {
        assert.throws(() => lint(source), /notification bod(?:y|ies)/u);
    });
}

for (const [name, source] of [
    ["ordinary public call", "object.OnModified(key);"],
    ["computed ordinary public call", "object['OnModified'](key);"],
    ["optional ordinary public owner", "object?.OnModified(key);"],
    ["optional ordinary public call", "object.OnModified?.(key);"],
    ["queued reader adapter", "const queued = { OnModified: name => completions.push(name) }; queued.OnModified('value');"],
    ["plain native LOD helper", "class Lod { OnModified(key) { return true; } } helper.OnModified('detail');"],
    ["renamed super body call", "class Child extends Base { _OnNotifyMember(key) { return super._OnNotifyMember(key); } }"],
    ["renamed prototype body call", "class Child { _OnNotifyMember(key) { return Base.prototype._OnNotifyMember.call(this, key); } }"],
    ["explicit public root delegate", "class Child { /** @delegates Base#OnModified */ OnModified(key, options) { return Base.prototype.OnModified.call(this, key, options); } }"],
    ["computed explicit public root delegate", "class Child { /** @delegates Base#OnModified */ ['OnModified'](key) { return Base['prototype']['OnModified']['call'](this, key); } }"],
    ["qualified explicit public root delegate", "class Child { /** @delegates Interfaces.Root#OnModified */ OnModified(key) { return Interfaces.Root.prototype.OnModified.call(this, key); } }"],
    ["rest forwarding delegate", "class Child { /** @delegates Base#OnModified */ OnModified(...args) { return Base.prototype.OnModified.call(this, ...args); } }"],
    ["decorated class public delegate", "@decorate class Child { /** @delegates Base#OnModified */ OnModified(key, options) { return Base.prototype.OnModified.call(this, key, options); } }"],
    ["similar unrelated member", "class Child extends Base { Refresh() { return super.OnListModified(); } } Base.prototype.OnListModified.call(object);" ]
])
{
    test(`notification lint allows ${name}`, () =>
    {
        assert.doesNotThrow(() => lint(source));
    });
}
