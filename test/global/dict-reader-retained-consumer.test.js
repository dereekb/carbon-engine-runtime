import assert from "node:assert/strict";
import test from "node:test";
import "../../src/blue/index.js";
import { DictReader } from "../../src/blue/formats/graph/DictReader.js";
import { CjsSOFUpdater } from "../../src/sof/CjsSOFUpdater.js";
import { CjsCharacterAnimationOffsets } from "../../src/character/model/source/CjsCharacterAnimationOffsets.js";
import { CjsCharacterAnimationOffset } from "../../src/character/model/source/CjsCharacterAnimationOffset.js";
import { CjsCharacterPoseTransform } from "../../src/character/model/source/CjsCharacterPoseTransform.js";
import { EveSOFDataParameterInt } from "../../src/sof/shared/EveSOFDataParameterInt.js";
import { EveSOFDataHullSoundEmitter } from "../../src/sof/hull/EveSOFDataHullSoundEmitter.js";
import { EveSOFDataParameterFloat } from "../../src/sof/shared/EveSOFDataParameterFloat.js";

test("retained DictReader fills real character plain-record double storage", () =>
{
    const target = new CjsCharacterPoseTransform();
    const rotation = target.rotation;
    assert.equal(typeof target.ClassType, "undefined");
    DictReader.convertOptionsToCarbon({ skipInitialize: true }).ReadIRoot(target, {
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
    DictReader.convertOptionsToCarbon({ skipInitialize: true }).ReadIRoot(target, {
        name: "offsets",
        value: [{ name: "Jaw", value: [0.1, 0.2, 0.3] }]
    });
    assert.equal(target.value.length, 1);
    assert.equal(target.value[0].constructor, CjsCharacterAnimationOffset);
    assert.equal(target.value[0].name, "Jaw");
    assert.deepEqual(Array.from(target.value[0].value), [0.1, 0.2, 0.3]);
});

test("retained SOF leaf caller writes real native parameter storage", () =>
{
    const target = new EveSOFDataParameterInt();
    CjsSOFUpdater.readLeaves(target, { name: "Tint", value: -7 });
    assert.equal(target.name, "Tint");
    assert.equal(target.value, -7);
    assert.deepEqual(Array.from(target.GetValue()), [-7, -7, -7, -7]);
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
    const reader = DictReader.convertOptionsToCarbon({ skipInitialize: true });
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
