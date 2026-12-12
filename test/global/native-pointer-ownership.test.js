import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { VARTYPE } from "../../npm/dist/global/consts/blue.js";

// Native raw object links are refs; ownership follows each holder's acquisition/release contract.
const CASES = [
  [
    "trinity/eve/EveChildUpdateParams.js",
    "EveChildUpdateParams",
    [
      "spaceObjectParent",
      "childParent",
      "ballPosition"
    ],
    true
  ],
  [
    "trinity/sprite2d/Tr2SpriteObjectBase.js",
    "Tr2SpriteObjectBase",
    [
      "auxMouseover"
    ],
    true
  ],
  [
    "trinity/shader/material/Tr2EffectPassParameters.js",
    "Tr2EffectPassParameters",
    [
      "reroutedParameters",
      "usedResources"
    ],
    true
  ],
  [
    "trinity/shader/material/Tr2EffectLibraryParameters.js",
    "Tr2EffectLibraryParameters",
    [
      "reroutedParameters",
      "usedResources"
    ],
    true
  ],
  [
    "trinity/renderJob/step/TriStepRenderAtlas.js",
    "TriStepRenderAtlas",
    [
      "focus",
      "atlas"
    ],
    true
  ],
  [
    "trinity/renderJob/step/TriStepRenderDebug.js",
    "TriStepRenderDebug",
    [
      "lineSet"
    ],
    false
  ],
  [
    "trinity/particle/ITr2GenericEmitter/ITr2GenericEmitterUpdateArguments.js",
    "ITr2GenericEmitterUpdateArguments",
    [
      "system"
    ],
    true
  ],
  [
    "trinity/eve/instancedMeshManager/EveInstancedMeshManagerMeshKey.js",
    "EveInstancedMeshManagerMeshKey",
    [
      "geometry"
    ],
    true
  ],
  [
    "trinity/eve/child/behaviors/BackAndForth.js",
    "BackAndForth",
    [
      "fxBehavior",
      "target",
      "parent"
    ],
    true
  ],
  [
    "trinity/eve/child/behaviors/SeekTarget.js",
    "SeekTarget",
    [
      "target"
    ],
    true
  ],
  [
    "trinity/controllers/expression/Tr2ControllerExpression.js",
    "Tr2ControllerExpression",
    [
      "stateMachine",
      "controller"
    ],
    true
  ]
];
// A binding, or a runtime link to an object others own, never owns its target (scheduler step 11 follow-up).
CASES.push(
  [ "trinity/shader/material/Tr2EffectParam.js", "Tr2EffectParam", [ "sourceValue" ], true ],
  [ "trinity/eve/renderable/stretch/EveLocalPositionCurve.js", "EveLocalPositionCurve", [ "parent", "turretSetObject" ], true ],
  [ "trinity/curves/key/Tr2ObjectFollowCurveKey.js", "Tr2ObjectFollowCurveKey", [ "object" ], true ],
  [ "trinity/eve/scene/picking/EvePickingContext.js", "EvePickingContext", [ "lastPickedObject" ], true ],
  [ "trinity/eve/instancedMeshManager/EveInstancedMeshManagerMeshGroup.js", "EveInstancedMeshManagerMeshGroup", [ "owner" ], true ]
);
const ALL = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;
for (const [file, name, keys, borrowed] of CASES)
{
  for (const key of keys) test(name + "." + key + " has its native pointer type and ownership", async () =>
  {
    const module = await import("../../npm/dist/" + file);
    const rows = ClassInfo.findNearest(module[name]).GetAllObjectMembers(ALL).filter(row => row.key === key);
    assert.ok(rows.length, "the member has rows");
    for (const row of rows)
    {
      assert.equal(row.edgeKind, "ref");
      assert.equal(row.notOwned, borrowed ? true : undefined);
      if (row.collection === "array")
      {
        assert.equal(row.type, VARTYPE.STD_VECTOR);
        assert.equal(row.item.type, VARTYPE.IROOTPTR);
      }
      else assert.equal(row.type, VARTYPE.IROOTPTR);
    }
  });
}
