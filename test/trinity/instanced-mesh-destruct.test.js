import test from "node:test";
import assert from "node:assert/strict";
import { blue } from "../../npm/dist/blue/index.js";
import "../../npm/dist/audio/index.js";
import { EveChildMesh, EveEffectRoot2, EveSpaceScene, TriDevice, Tr2DirectInstanceData, Tr2InstancedMesh, Tr2MeshArea,
  Tr2RuntimeInstanceData, Tr2VertexDefinition, Tr2EffectStateManager,
  Tr2RenderContext_GetMainThreadRenderContext } from "../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";

test("instanced mesh destruction detaches providers without releasing a peer's instance buffer", t =>
{
  const context = Tr2RenderContext_GetMainThreadRenderContext();
  const previous = context.GetRenderContextAL();
  const al = new Tr2RenderContextALStub();
  al.CreateDevice();
  al.BeginScene();
  context.SetRenderContextAL(al);
  const provider = new Tr2DirectInstanceData(), loaded = new Tr2DirectInstanceData();
  const mesh = new Tr2InstancedMesh(), peer = new Tr2InstancedMesh();
  t.after(() =>
  {
    mesh.Destruct();
    peer.Destruct();
    provider.Destruct();
    loaded.Destruct();
    context.SetRenderContextAL(previous);
    al.Destroy();
  });
  const layout = new Tr2VertexDefinition();
  layout.Add("FLOAT32_3", "POSITION");
  for (const value of [provider, loaded])
  {
    value.SetLayout(layout);
    assert.ok(value.GetData(1));
    value.UpdateData();
  }
  mesh.SetInstanceGeometryRes(provider);
  peer.SetInstanceGeometryRes(provider);
  mesh._loadedGeometryResource = loaded;
  mesh.CreateVertexDeclaration();
  assert.notEqual(mesh._instanceDeclaration, Tr2EffectStateManager.Unknown);
  const area = new Tr2MeshArea();
  mesh.opaqueAreas.Append(area);
  peer.opaqueAreas.Append(area);
  mesh.Destruct();
  mesh.Destruct();
  assert.equal(mesh.GetInstanceGeometryResource(), null);
  assert.equal(mesh._loadedGeometryResource, null);
  assert.equal(mesh._vertexDeclaration, Tr2EffectStateManager.Unknown);
  assert.equal(mesh._instanceDeclaration, Tr2EffectStateManager.Unknown);
  assert.deepEqual(area.GetOwnerMeshes(), [peer]);
  assert.equal(peer.GetInstanceGeometryResource(), provider);
  for (const value of [provider, loaded])
  {
    assert.equal(value.IsInstanceDataReady(), true);
    assert.ok(value.GetData(1));
    value.UpdateData();
  }
});

/** An effect root holding one instanced mesh that draws the given provider. */
function rootWith(provider)
{
  const root = new EveEffectRoot2(), child = new EveChildMesh(), mesh = new Tr2InstancedMesh();
  mesh.SetInstanceGeometryRes(provider);
  child.mesh = mesh;
  root.effectChildren.Append(child);
  return { root, mesh };
}

/** How many runtime instance data the device holds registered. */
function registeredInstanceData()
{
  return TriDevice.GetResourcesRegistered().filter(value => value instanceof Tr2RuntimeInstanceData).length;
}

test("a mesh that ends with its scene root ends its provider and leaves none registered", async () =>
{
  await blue.desMan.Initialize(blue);
  const before = registeredInstanceData(), waiting = blue.desMan.GetClaimsWaiting();
  const scene = new EveSpaceScene(), provider = new Tr2RuntimeInstanceData();
  TriDevice.RegisterResource(provider);
  assert.equal(registeredInstanceData(), before + 1);
  const { root, mesh } = rootWith(provider);
  scene.objects.Append(root);
  scene.objects.DestructItem(scene.objects[0]);
  assert.equal(mesh.IsDestructed(), true);
  assert.equal(provider.IsDestructed(), true);
  assert.equal(mesh.GetInstanceGeometryResource(), null);
  assert.equal(registeredInstanceData(), before);
  assert.equal(blue.desMan.GetClaimsWaiting(), waiting);
});

test("a provider shared with a mesh still in a scene survives the claims walk after a plain Destruct", async t =>
{
  await blue.desMan.Initialize(blue);
  const scene = new EveSpaceScene(), provider = new Tr2RuntimeInstanceData();
  const { root, mesh: peer } = rootWith(provider), mesh = new Tr2InstancedMesh();
  scene.objects.Append(root);
  blue.scenes.Add(scene);
  t.after(() => blue.scenes.Remove(scene));
  mesh.SetInstanceGeometryRes(provider);
  mesh.Destruct();
  assert.equal(mesh.GetInstanceGeometryResource(), null);
  assert.equal(provider.IsPendingDestruct(), true);
  blue.desMan.ProcessClaims();
  blue.desMan.ProcessPendingDeletes();
  assert.equal(provider.IsPendingDestruct(), false);
  assert.equal(provider.IsDestructed(), false);
  assert.equal(peer.GetInstanceGeometryResource(), provider);
  scene.objects.DestructItem(scene.objects[0]);
  assert.equal(provider.IsDestructed(), true);
});
