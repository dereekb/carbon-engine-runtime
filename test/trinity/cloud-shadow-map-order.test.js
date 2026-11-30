// Upstream trinity cb0c05e7: EveChildCloud2::PrepareCloudShadowMap makes depth writable before it clears the
// shadow map (EveChildCloud2.cpp:800-803, trinity a0d47196).
import test from "node:test";
import assert from "node:assert/strict";
import { EveChildCloud2, Tr2RenderContext, Tr2RenderContext_GetMainThreadRenderContext } from "../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";


test("PrepareCloudShadowMap sets read-only depth off before the depth clear (cpp:800-803)", t =>
{
  const main = Tr2RenderContext_GetMainThreadRenderContext();
  const prior = main.GetRenderContextAL();
  const mainAL = new Tr2RenderContextALStub();
  mainAL.CreateDevice();
  mainAL.BeginScene();
  main.SetRenderContextAL(mainAL);

  const cloud = new EveChildCloud2();
  t.after(() =>
  {
    cloud.shadowMapDS?.Destroy();
    cloud.Destruct();
    main.SetRenderContextAL(prior);
  });
  cloud.PrepareResources();
  cloud.receiveShadows = true;

  const al = new Tr2RenderContextALStub();
  al.CreateDevice({ mode: { width: 64, height: 64 } });
  al.BeginScene();
  const context = new Tr2RenderContext();
  context.SetRenderContextAL(al);
  const calls = [];
  t.mock.method(al, "SetReadOnlyDepth", enable => { calls.push([ "SetReadOnlyDepth", enable ]); });
  t.mock.method(al, "Clear", options => { calls.push([ "Clear", options.clearDepth ]); });

  assert.equal(cloud.PrepareCloudShadowMap(context), true);
  assert.deepEqual(calls, [ [ "SetReadOnlyDepth", false ], [ "Clear", true ] ]);
});
