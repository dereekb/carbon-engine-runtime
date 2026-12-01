import assert from "node:assert/strict";
import test from "node:test";
import { EveChildMesh, EveSpaceObject2 } from "../../npm/dist/trinity/index.js";
import { EveChildUpdateParams } from "../../npm/dist/trinity/eve/EveChildUpdateParams.js";

// Carbon EveChildMesh::UpdateAsyncronous lends the mesh its parent's overlay effects only when the space-object parent
// casts to EveSpaceObject2 (EveChildMesh.cpp:1001-1006).

function Update(mesh, parent)
{
  const params = new EveChildUpdateParams();
  params.spaceObjectParent = parent;
  mesh.UpdateAsyncronous({}, params);
}

test("a mesh inherits the overlay effects of a parent that is an EveSpaceObject2", () =>
{
  const mesh = new EveChildMesh(), parent = new EveSpaceObject2();
  mesh.inheritOverlayEffects = true;
  Update(mesh, parent);
  assert.equal(mesh._parentOverlayEffects, parent.GetOverlayEffects());
});

test("a parent that only looks like one lends nothing", () =>
{
  const mesh = new EveChildMesh(), lookalike = new EveSpaceObject2();
  mesh.inheritOverlayEffects = true;
  // Not an EveSpaceObject2, though it carries an overlayEffects list and the parent doors.
  const parent = {
    overlayEffects: lookalike.overlayEffects,
    GetPerObjectStructs: (vs, ps) => lookalike.GetPerObjectStructs(vs, ps),
    GetParentData: data => lookalike.GetParentData(data)
  };
  Update(mesh, parent);
  assert.equal(mesh._parentOverlayEffects, null);
});
