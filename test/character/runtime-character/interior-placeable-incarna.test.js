import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2InteriorPlaceable, WodPlaceableRes } from "../../../npm/dist/character/index.js";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";
import { GraphReader } from "../../../npm/dist/blue/formats/graph/GraphReader.js";
import { GraphWriter } from "../../../npm/dist/blue/formats/graph/GraphWriter.js";
import { EDITFLAGS } from "../../../npm/dist/blue/exposure/consts/index.js";

test("Incarna placeable static flag is read/write/persisted without notification", () =>
{
  const object = new Tr2InteriorPlaceable();
  assert.equal(object.IsStatic(), false);
  object.isStatic = true;
  assert.equal(object.IsStatic(), true);
  const row = ClassInfo.exposeToBlue(Tr2InteriorPlaceable).memberTable.find(row => row.name === "isStatic");
  const expected = EDITFLAGS.READWRITE | EDITFLAGS.PERSIST;
  assert.equal(row.editFlags & (expected | EDITFLAGS.NOTIFY), expected);
  const text = new GraphWriter().WriteObjectToString(object);
  assert.equal(JSON.parse(text).isStatic, true);
  const reader = new GraphReader();
  reader.doInitialize = false;
  const restored = reader.CreateObjectFromString(text);
  assert.equal(restored.constructor, Tr2InteriorPlaceable);
  assert.equal(restored.IsStatic(), true);
  restored.isStatic = false;
  assert.equal(restored.IsStatic(), false);
});

test("Incarna placeable shadow query follows the resource flag without readiness gating", () =>
{
  const object = new Tr2InteriorPlaceable();
  assert.equal(object.IsShadowCaster(), false);
  object.placeableRes = new WodPlaceableRes();
  object.placeableRes.isShadowCaster = true;
  assert.equal(object.IsShadowCaster(), true);
  object.isStatic = true;
  object.placeableRes.isShadowCaster = false;
  assert.equal(object.IsShadowCaster(), false);
  assert.equal(object.IsStatic(), true);
});

test("Incarna placeable names the incomplete bounds, dirty-state and SH obligations", () =>
{
  const object = new Tr2InteriorPlaceable();
  for (const [ name, args, reason ] of [
    [ "TestCellIntersectionAndAdd", [ null ], /world-bounds query/ ],
    [ "GetShProbePosition", [ new Float32Array(3) ], /world-bounds query/ ],
    [ "IsDirty", [], /dirty state/ ], [ "SetDirtyFlag", [ true ], /dirty state/ ],
    [ "GetRedLightProbeMatrix", [], /Historical SH storage initialization/ ],
    [ "GetGreenLightProbeMatrix", [], /Historical SH storage initialization/ ],
    [ "GetBlueLightProbeMatrix", [], /Historical SH storage initialization/ ]
  ])
  {
    assert.ok(Object.hasOwn(Tr2InteriorPlaceable.prototype, name), name);
    assert.throws(() => object[name](...args), reason, name);
  }
});
