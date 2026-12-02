import assert from "node:assert/strict";
import { test } from "node:test";
import { ITr2InteriorDynamic, Tr2IntSkinnedObject } from "../../../npm/dist/character/index.js";

test("Incarna interior dynamic declares the removed abstract obligations", () =>
{
  const dynamic = new ITr2InteriorDynamic();
  for (const [ name, args ] of [
    [ "TestCellIntersectionAndAdd", [ null ] ], [ "IsDirty", [] ], [ "SetDirtyFlag", [ true ] ],
    [ "IsShadowCaster", [] ], [ "GetShProbePosition", [ new Float32Array(3) ] ],
    [ "GetRedLightProbeMatrix", [] ], [ "GetGreenLightProbeMatrix", [] ], [ "GetBlueLightProbeMatrix", [] ]
  ])
  {
    assert.equal(typeof dynamic[name], "function", name);
    assert.throws(() => dynamic[name](...args), /must be implemented/, name);
  }
});

test("Incarna IsStatic has its false default and concrete methods are explicit", () =>
{
  assert.equal(new ITr2InteriorDynamic().IsStatic(), false);
  const object = new Tr2IntSkinnedObject();
  assert.ok(Object.hasOwn(Tr2IntSkinnedObject.prototype, "IsStatic"));
  assert.notEqual(object.IsStatic, ITr2InteriorDynamic.prototype.IsStatic);
  assert.equal(object.IsStatic(), false);
  for (const name of [ "TestCellIntersectionAndAdd", "IsShadowCaster", "GetShProbePosition" ])
  {
    assert.ok(Object.hasOwn(Tr2IntSkinnedObject.prototype, name), name);
    assert.notEqual(object[name], ITr2InteriorDynamic.prototype[name], name);
  }
  assert.equal(object.IsShadowCaster(), true);
  assert.equal(object.TestCellIntersectionAndAdd(null), false);
});
