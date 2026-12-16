// EveChildInstancedMeshes loads each mesh's geometry and listens for it (EveChildInstancedMeshes.cpp:637-649), and
// lets go of it with the last mesh that uses it (cpp:34-44, 701-707).
import test from "node:test";
import assert from "node:assert/strict";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { blue, BlueResMan } from "../../npm/dist/blue/index.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/geometry/index.js";
import { EveChildInstancedMeshes, EveUpdateContext, Tr2Effect } from "../../npm/dist/trinity/index.js";
import { Tr2EffectStateManager } from "../../npm/dist/trinity/shader/Tr2EffectStateManager.js";

const UNKNOWN = Tr2EffectStateManager.Unknown;

const DECL = [ { usage: "Position", usageIndex: 0, type: "Float32", elementCount: 3, offset: 0 } ];

const MESH = {
  decl: DECL,
  vertex: { position: [ 0, 0, 0, 1, 0, 0, 1, 1, 0 ] },
  indices: [ { faces: [ 0, 1, 2 ] } ],
  areas: [ { firstElement: 0, elementCount: 1 } ],
  minBounds: [ 0, 0, 0 ],
  maxBounds: [ 1, 1, 0 ]
};

/** A geometry whose load the test finishes itself. */
class TestGeometry extends TriGeometryRes
{
  ready = false;

  IsPrepared() { return this.ready; }

  IsGood(owner)
  {
    if (owner && !blue.resMan.notify.KeepAlive(owner, this)) throw new Error("the owner has no link");
    return this.ready;
  }

  IsLoading() { return !this.ready; }

  Finish()
  {
    this.ReadCMFFile({ meshes: [ MESH ] });
    this.ready = true;
    this._SetGood(true);
    for (const { owner } of blue.resMan.notify.GetByResource(this)) owner.RebuildCachedData(this);
  }
}

/** Serves one geometry per path and records what was asked for. */
function UseResources(t)
{
  const previous = blue.resMan;
  blue.resMan = new BlueResMan();
  t.after(() => { blue.resMan = previous; });
  const byPath = new Map(), asked = [];
  t.mock.method(blue.resMan, "GetResource", path =>
  {
    asked.push(path);
    if (!byPath.has(path)) byPath.set(path, new TestGeometry());
    return byPath.get(path);
  });
  return { byPath, asked };
}

function Effect(path)
{
  const effect = new Tr2Effect();
  effect.effectFilePath = path;
  return effect;
}

function AddMesh(child, path, effect, partTag = 0)
{
  child.AddMesh(path, false, 0, 0, [ { effect: Effect(effect), batchType: 0, areaIndex: 0, areaCount: 1 } ], [ mat4.create() ], "", "", partTag);
}

const links = child => blue.resMan.notify.GetByOwner(child).length;

test("AddMesh loads the geometry, and its completion builds the declaration (cpp:637-645, 773-811)", t =>
{
  const { byPath, asked } = UseResources(t);
  const child = new EveChildInstancedMeshes();
  AddMesh(child, "res:/part.gr2", "a.fx");
  assert.deepEqual(asked, [ "res:/part.gr2" ]);
  const geometry = byPath.get("res:/part.gr2"), mesh = child.meshes[0];
  assert.equal(mesh.GetGeometryResource(), geometry);
  assert.equal(links(child), 1);
  assert.equal(mesh.combinedVertexDeclaration, UNKNOWN);

  geometry.Finish();
  assert.notEqual(mesh.combinedVertexDeclaration, UNKNOWN);
});

test("a mesh sharing a loaded geometry takes its declaration and adds no second link (cpp:640-648)", t =>
{
  const { byPath } = UseResources(t);
  const child = new EveChildInstancedMeshes();
  AddMesh(child, "res:/part.gr2", "a.fx");
  byPath.get("res:/part.gr2").Finish();
  AddMesh(child, "res:/part.gr2", "b.fx");
  assert.equal(child.meshes.length, 2);
  assert.equal(child.meshes[1].combinedVertexDeclaration, child.meshes[0].combinedVertexDeclaration);
  assert.notEqual(child.meshes[1].combinedVertexDeclaration, UNKNOWN);
  assert.equal(links(child), 1);
});

test("the link goes with the last mesh using the geometry, and with the child (cpp:34-44, 701-707)", t =>
{
  UseResources(t);
  const child = new EveChildInstancedMeshes();
  AddMesh(child, "res:/part.gr2", "a.fx", 1);
  AddMesh(child, "res:/part.gr2", "b.fx", 2);
  AddMesh(child, "res:/other.gr2", "a.fx", 3);
  assert.equal(links(child), 2);
  child.RemoveInstancesByPartTag(1);
  assert.equal(links(child), 2, "part 2 still uses the geometry");
  child.RemoveInstancesByPartTag(2);
  assert.equal(links(child), 1);

  const peer = new EveChildInstancedMeshes();
  AddMesh(peer, "res:/other.gr2", "a.fx");
  child.Destruct();
  assert.equal(links(child), 0);
  assert.equal(links(peer), 1);
});

test("an expired geometry is let go of, and the next update loads it again", t =>
{
  const { byPath, asked } = UseResources(t);
  const child = new EveChildInstancedMeshes();
  AddMesh(child, "res:/part.gr2", "a.fx");
  AddMesh(child, "res:/part.gr2", "b.fx");
  AddMesh(child, "res:/other.gr2", "a.fx");
  const geometry = byPath.get("res:/part.gr2"), other = byPath.get("res:/other.gr2");
  geometry.Finish();

  child.RemoveCachedData(geometry);
  for (const mesh of child.meshes.slice(0, 2))
  {
    assert.equal(mesh.GetGeometryResource(), null);
    assert.equal(mesh.combinedVertexDeclaration, UNKNOWN);
  }
  assert.equal(child.meshes[2].GetGeometryResource(), other);
  assert.equal(links(child), 1);

  asked.length = 0;
  child.UpdateAsyncronous(new EveUpdateContext(), {});
  assert.deepEqual(asked, [ "res:/part.gr2", "res:/part.gr2" ]);
  assert.equal(links(child), 2);
  for (const mesh of child.meshes.slice(0, 2))
  {
    assert.equal(mesh.GetGeometryResource(), geometry);
    assert.notEqual(mesh.combinedVertexDeclaration, UNKNOWN);
  }
});
