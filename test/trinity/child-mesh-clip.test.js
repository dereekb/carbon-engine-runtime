import assert from "node:assert/strict";
import test from "node:test";
import { EveChildMesh } from "../../npm/dist/trinity/eve/child/EveChildMesh.js";
import { EveChildUpdateParams } from "../../npm/dist/trinity/eve/EveChildUpdateParams.js";

// Carbon EveChildMesh.cpp:995-1028 inherits the parent fields, clears only clipData.w when opting out, then rebases xyz.
const psFields = [ "clipRadiusSq", "clipRadius2Sq", "clipSphereFactor", "clipSphereFactor2" ];
const parentFields = [ "clipRadiusSq", "clipRadius2Sq", "clipFactor", "clipFactor2" ];

for (const inherit of [ false, true ])
{
  test(`mesh clip preserves the rebased center with inheritOverlayEffects=${inherit}`, () =>
  {
    const mesh = new EveChildMesh(), params = new EveChildUpdateParams();
    mesh.translation.set([ 1, 2, 3 ]);
    mesh.inheritOverlayEffects = inherit;
    params.spaceObjectParent = {
      GetPerObjectStructs(vs, ps)
      {
        vs.Set("clipData", [ 10, 20, 30, 7 ]);
        ps.Set("clipSphereCenter", [ 40, 50, 60 ]);
        for (const name of psFields) ps.Set(name, [ 5 ]);
      },
      GetParentData(data)
      {
        for (const name of parentFields) data[name] = 5;
      }
    };
    for (let frame = 0; frame < 2; frame++)
    {
      mesh.UpdateAsyncronous({}, params);
      assert.deepEqual(Array.from(mesh._perObjectData.vs.Get("clipData")), [ 9, 18, 27, inherit ? 7 : 0 ]);
      assert.deepEqual(Array.from(mesh._perObjectData.ps.Get("clipSphereCenter")), [ 39, 48, 57 ]);
      for (const name of psFields) assert.equal(mesh._perObjectData.ps.Get(name)[0], inherit ? 5 : 0, name);
      for (const name of parentFields) assert.equal(mesh._parentData[name], inherit ? 5 : 0, name);
    }
  });
}

test("mesh opt-out without a parent does not clear or rebase retained clip fields", () =>
{
  const mesh = new EveChildMesh();
  mesh.inheritOverlayEffects = false;
  mesh.translation.set([ 1, 2, 3 ]);
  mesh._perObjectData.vs.Set("clipData", [ 10, 20, 30, 7 ]);
  mesh._perObjectData.ps.Set("clipSphereCenter", [ 40, 50, 60 ]);
  mesh.UpdateAsyncronous({}, new EveChildUpdateParams());
  assert.deepEqual(Array.from(mesh._perObjectData.vs.Get("clipData")), [ 10, 20, 30, 7 ]);
  assert.deepEqual(Array.from(mesh._perObjectData.ps.Get("clipSphereCenter")), [ 40, 50, 60 ]);
});
