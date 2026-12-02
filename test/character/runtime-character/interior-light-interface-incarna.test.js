import assert from "node:assert/strict";
import { test } from "node:test";
import { ITr2InteriorLight, Tr2InteriorLightSource } from "../../../npm/dist/character/index.js";

test("Incarna light interface declares six restored obligations with explicit concrete methods", () =>
{
  const light = new ITr2InteriorLight();
  for (const [ name, args ] of [
    [ "GetBoundingBox", [] ], [ "IsDirty", [] ], [ "SetDirtyFlag", [ true ] ],
    [ "TestCellIntersectionAndAdd", [ null ] ], [ "AddToScene", [] ], [ "RemoveFromScene", [] ]
  ])
  {
    assert.throws(() => light[name](...args), /must be implemented/, name);
    assert.ok(Object.hasOwn(Tr2InteriorLightSource.prototype, name), name);
    assert.notEqual(Tr2InteriorLightSource.prototype[name], ITr2InteriorLight.prototype[name], name);
  }
});
