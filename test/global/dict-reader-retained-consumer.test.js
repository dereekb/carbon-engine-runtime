import assert from "node:assert/strict";
import test from "node:test";
import "../../npm/dist/blue/index.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import { CjsCharacterAnimationOffsets } from "../../npm/dist/character/model/source/CjsCharacterAnimationOffsets.js";
import { CjsCharacterAnimationOffset } from "../../npm/dist/character/model/source/CjsCharacterAnimationOffset.js";
import { CjsCharacterPoseTransform } from "../../npm/dist/character/model/source/CjsCharacterPoseTransform.js";
import { EveSOFDataHullSoundEmitter } from "../../npm/dist/sof/hull/EveSOFDataHullSoundEmitter.js";
import { EveSOFDataParameterFloat } from "../../npm/dist/sof/shared/EveSOFDataParameterFloat.js";

test("retained DictReader fills real character plain-record double storage", () =>
{
    const target = new CjsCharacterPoseTransform();
    const rotation = target.rotation;
    assert.equal(typeof target.ClassType, "undefined");
    Object.assign(new DictReader(), { doInitialize: false }).ReadIRoot(target, {
        name: "Jaw",
        rotation: [0.1234567890123, 0.5, 0.75],
        translation: [1, 2, 3]
    });
    assert.equal(target.name, "Jaw");
    assert.equal(target.rotation, rotation);
    assert.deepEqual(Array.from(target.rotation), [0.1234567890123, 0.5, 0.75]);
    assert.deepEqual(Array.from(target.translation), [1, 2, 3]);
});

test("retained DictReader builds declared real character list records without type tags", () =>
{
    const target = new CjsCharacterAnimationOffsets();
    Object.assign(new DictReader(), { doInitialize: false }).ReadIRoot(target, {
        name: "offsets",
        value: [{ name: "Jaw", value: [0.1, 0.2, 0.3] }]
    });
    assert.equal(target.value.length, 1);
    assert.equal(target.value[0].constructor, CjsCharacterAnimationOffset);
    assert.equal(target.value[0].name, "Jaw");
    assert.deepEqual(Array.from(target.value[0].value), [0.1, 0.2, 0.3]);
});

test("retained dictionary float conversion refuses JSON non-finite text", () =>
{
    const target = new EveSOFDataParameterFloat();
    target.value = 3;
    assert.throws(() => new DictReader().ReadIRoot(target, { value: "NaN" }), /Expected a float/u);
    assert.equal(target.value, 3);
});

test("retained dictionary float normalization follows float32 conversion", () =>
{
    const target = new EveSOFDataParameterFloat();
    new DictReader().ReadIRoot(target, { value: 1e40 });
    assert.equal(target.value, 0);
});

test("dictionary native float-array hook fills its supplied buffer after checking length", () =>
{
    const reader = new DictReader();
    const destination = [9, 9, 9];
    reader._currentSource = [1, 2, 3];
    reader._ReadFloatArray(destination, 3);
    assert.deepEqual(destination, [1, 2, 3]);
    assert.deepEqual(reader._currentSource, [1, 2, 3]);
    reader._currentSource = [4, 5];
    assert.throws(() => reader._ReadFloatArray(destination, 3), /expected 3 floats, got 2/u);
    assert.deepEqual(destination, [1, 2, 3]);
});

test("dictionary native embedded-read hook retains actual plain-record dispatch", () =>
{
    const reader = Object.assign(new DictReader(), { doInitialize: false });
    const target = new CjsCharacterPoseTransform();
    reader._currentSource = { name: "Jaw", rotation: [1, 2, 3] };
    reader._ReadIRoot(target);
    assert.equal(target.name, "Jaw");
    assert.deepEqual(Array.from(target.rotation), [1, 2, 3]);
});

test("real SOF wide-string null input follows the native skip", () =>
{
    const target = new EveSOFDataHullSoundEmitter();
    target.prefix = "original";
    assert.doesNotThrow(() => new DictReader().ReadIRoot(target, { prefix: null }));
    assert.equal(target.prefix, "original");
});

test("real SOF wide-string valid values still write", () =>
{
    const target = new EveSOFDataHullSoundEmitter();
    new DictReader().ReadIRoot(target, { prefix: "changed" });
    assert.equal(target.prefix, "changed");
});
