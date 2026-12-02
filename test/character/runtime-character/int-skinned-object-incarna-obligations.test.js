import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2IntSkinnedObject } from "../../../npm/dist/character/index.js";

test("Incarna skinned dynamic states incomplete concrete obligations explicitly", () =>
{
  const object = new Tr2IntSkinnedObject();
  for (const [ name, args, reason ] of [
    [ "IsDirty", [], /dirty state/ ], [ "SetDirtyFlag", [ true ], /dirty state/ ],
    [ "GetRedLightProbeMatrix", [], /Historical SH storage initialization/ ],
    [ "GetGreenLightProbeMatrix", [], /Historical SH storage initialization/ ],
    [ "GetBlueLightProbeMatrix", [], /Historical SH storage initialization/ ]
  ])
  {
    assert.ok(Object.hasOwn(Tr2IntSkinnedObject.prototype, name), name);
    assert.throws(() => object[name](...args), reason, name);
  }
  assert.equal(object.IsStatic(), false);
  assert.equal(object.IsShadowCaster(), true);
});
