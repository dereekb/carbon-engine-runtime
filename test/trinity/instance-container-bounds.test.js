import assert from "node:assert/strict";
import test from "node:test";
import { EveChildInstanceContainer, EveChildMesh } from "../../npm/dist/trinity/index.js";

// Bug (EveChildInstanceContainer.cpp:462; Carbon known defect CE-297): each instance writes its sphere into the same
// output, and EveChildMesh::GetBoundingSphere overwrites it (EveChildMesh.cpp:613-622), so the container reports the
// last instance that has a sphere, not the union.

function Instance(sphere)
{
  const mesh = new EveChildMesh();
  mesh._worldBoundingSphere.set(sphere);
  return mesh;
}

test("an instance container's bounding sphere is its last instance's (CE-297)", () =>
{
  const container = new EveChildInstanceContainer();
  Array.prototype.push.call(container.instances, Instance([ 0, 0, 0, 5 ]), Instance([ 100, 0, 0, 1 ]));
  const sphere = new Float32Array(4);
  assert.equal(container.GetBoundingSphere(sphere), true);
  assert.deepEqual(Array.from(sphere), [ 100, 0, 0, 1 ]);
});

test("a hidden instance container reports true and leaves the sphere alone", () =>
{
  const container = new EveChildInstanceContainer();
  Array.prototype.push.call(container.instances, Instance([ 0, 0, 0, 5 ]));
  container.display = false;
  const sphere = Float32Array.of(7, 7, 7, 7);
  assert.equal(container.GetBoundingSphere(sphere), true);
  assert.deepEqual(Array.from(sphere), [ 7, 7, 7, 7 ]);
});
