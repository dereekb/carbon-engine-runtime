// Upstream trinity 8c4f38ba: EveChildInstancedMeshes::IsAlwaysOn (EveChildInstancedMeshes.cpp:260-263, trinity
// a0d47196) returns true, so instanced-mesh children whose overlays use bounding spheres are not hidden.
import test from "node:test";
import assert from "node:assert/strict";
import { EveChildInstancedMeshes } from "../../npm/dist/trinity/index.js";


test("EveChildInstancedMeshes is always on (cpp:260-263)", () =>
{
  const child = new EveChildInstancedMeshes();
  assert.equal(child.IsAlwaysOn(), true);
});
