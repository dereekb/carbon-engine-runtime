// The background's own mip bias: ours, not Carbon's. scene-director sets EveSpaceScene.SetBackgroundMipLodBias so the
// background effect's colour draw (the star map's textureSampleBias) reads its own SceneMipLodBias; every other draw,
// and the reflection pass, keep the frame's.
import test from "node:test";
import assert from "node:assert/strict";
import { EveSpaceScene, Tr2Renderer, Tr2RenderContext_GetMainThreadRenderContext } from "../../npm/dist/trinity/index.js";
import { Tr2RenderUtils } from "../../npm/dist/trinity/core/Tr2RenderUtils.js";
import { PER_FRAME_PS } from "../../npm/dist/trinity/core/Tr2Renderer.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";

const { COLOR, REFLECTION } = {
  COLOR: EveSpaceScene.BackgroundRenderingReason.BACKGROUND_RENDER_COLOR,
  REFLECTION: EveSpaceScene.BackgroundRenderingReason.BACKGROUND_RENDER_REFLECTION
};

function Setup(t, frameBias = -1)
{
  const context = Tr2RenderContext_GetMainThreadRenderContext();
  const prior = context.GetRenderContextAL();
  const al = new Tr2RenderContextALStub();
  context.SetRenderContextAL(al);
  al.CreateDevice();
  al.BeginScene();
  t.after(() => context.SetRenderContextAL(prior));

  const scene = new EveSpaceScene();
  const shader = { GetTechniqueIndex: () => 0, GetPassCount: () => 1, GetShaderTypeMask: () => 3, ApplyAllStateForPass() {} };
  scene.backgroundEffect = { GetShaderStateInterface: () => shader, IsGood: () => true, ApplyMaterialDataForPass() {} };
  scene._perFramePS.Set("SceneMipLodBias", frameBias);

  const drawn = [];
  t.mock.method(Tr2Renderer, "drawCameraSpaceScreenQuad", () => drawn.push(scene._perFramePS.Get("SceneMipLodBias")[0]));
  const fills = [];
  const fill = Tr2RenderUtils.fillAndSetConstants;
  t.mock.method(Tr2RenderUtils, "fillAndSetConstants", (buffer, data, size, mask, register, renderContext) =>
  {
    if (register === PER_FRAME_PS) fills.push(new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4).slice());
    return fill.call(Tr2RenderUtils, buffer, data, size, mask, register, renderContext);
  });
  return { context, scene, drawn, fills };
}

test("without a background bias the background draws at the frame's bias and nothing is refilled", (t) =>
{
  const { context, scene, drawn, fills } = Setup(t);
  assert.equal(scene.GetBackgroundMipLodBias(), null);
  scene.RenderBackgroundPassObjects(null, null, context, null, COLOR);
  assert.deepEqual(drawn, [ -1 ]);
  assert.equal(fills.length, 0);
});

test("a background bias holds for the colour draw only, then the frame's is filled back", (t) =>
{
  const { context, scene, drawn, fills } = Setup(t);
  scene.SetBackgroundMipLodBias(0.75);
  assert.equal(scene.GetBackgroundMipLodBias(), 0.75);
  scene.RenderBackgroundPassObjects(null, null, context, null, COLOR);
  assert.deepEqual(drawn, [ 0.75 ]);
  assert.equal(scene._perFramePS.Get("SceneMipLodBias")[0], -1);
  // Two PS fills, the bias and the restore, each its own upload.
  assert.equal(fills.length, 2);
  const bias = scene._perFramePS.Get("SceneMipLodBias");
  const lane = bias.byteOffset / 4;
  assert.equal(fills[0][lane], 0.75);
  assert.equal(fills[1][lane], -1);
});

test("the reflection pass keeps the frame's bias", (t) =>
{
  const { context, scene, drawn, fills } = Setup(t);
  scene.SetBackgroundMipLodBias(0.75);
  scene.RenderBackgroundPassObjects(null, null, context, null, REFLECTION);
  assert.deepEqual(drawn, [ -1 ]);
  assert.equal(fills.length, 0);
});

test("a bias equal to the frame's refills nothing; null and non-finite values clear it", (t) =>
{
  const { context, scene, drawn, fills } = Setup(t, 0.5);
  scene.SetBackgroundMipLodBias(0.5);
  scene.RenderBackgroundPassObjects(null, null, context, null, COLOR);
  assert.deepEqual(drawn, [ 0.5 ]);
  assert.equal(fills.length, 0);
  scene.SetBackgroundMipLodBias(Number.NaN);
  assert.equal(scene.GetBackgroundMipLodBias(), null);
  scene.SetBackgroundMipLodBias(1);
  scene.SetBackgroundMipLodBias(null);
  assert.equal(scene.GetBackgroundMipLodBias(), null);
});

test("a background that is not good draws nothing and refills nothing", (t) =>
{
  const { context, scene, drawn, fills } = Setup(t);
  scene.backgroundEffect.IsGood = () => false;
  scene.SetBackgroundMipLodBias(0.75);
  scene.RenderBackgroundPassObjects(null, null, context, null, COLOR);
  assert.deepEqual(drawn, []);
  assert.equal(fills.length, 0);
});
