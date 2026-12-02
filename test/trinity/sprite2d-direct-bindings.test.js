import assert from "node:assert/strict";
import test from "node:test";
import { Tr2Effect, Tr2Sprite2dScene, Tr2Sprite2dDisplayListEntry } from "../../npm/dist/trinity/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../npm/dist/trinity/core/context/Tr2RenderContext.js";
import { Tr2RenderUtils } from "../../npm/dist/trinity/core/Tr2RenderUtils.js";
import { ShaderType, Tr2ColorSpace } from "../../npm/dist/global/consts/renderContext/index.js";

function fixture(t)
{
  const calls = [];
  const main = Tr2RenderContext_GetMainThreadRenderContext();
  const esm = { ApplyIndexBuffer() {}, ApplyStreamSource() {} };
  t.mock.method(main, "GetEffectStateManager", () => esm);
  t.mock.method(main, "GetRenderContextAL", () => ({ AddGpuMarker() {} }));
  t.mock.method(main, "SetSrv__TextureAL", (stage, register, texture, colorSpace) =>
  {
    calls.push([ "texture", stage, register, texture, colorSpace ]);
    return 0;
  });
  t.mock.method(main, "SetTopology", () => 0);
  t.mock.method(main, "DrawIndexedPrimitive", () => { calls.push([ "draw" ]); return 0; });
  t.mock.method(Tr2RenderUtils, "fillAndSetConstants", () => true);
  const effect = {
    IsGood: () => true,
    GetShaderStateInterface: () => ({
      GetPassCount: () => 2,
      ApplyAllStateForPass(_technique, pass) { calls.push([ "pipeline", pass ]); }
    }),
    ApplyMaterialDataForPass(_technique, pass) { calls.push([ "material", pass ]); },
    Render: Tr2Effect.prototype.Render
  };
  const scene = new Tr2Sprite2dScene();
  scene._effect = effect;
  scene._SelectEffect = () => true;
  scene._textureRegisters[0] = 4;
  scene._textureRegisters[1] = 7;
  scene._useLinearColorSpace = true;
  scene._indexBuffer = { GetBuffer: () => null };
  return { scene, effect, calls };
}

function expected(texture0, texture1)
{
  const calls = [];
  for (let pass = 0; pass < 2; pass++)
  {
    calls.push([ "pipeline", pass ], [ "material", pass ],
      [ "texture", ShaderType.PIXEL_SHADER, 4, texture0, Tr2ColorSpace.COLOR_SPACE_SRGB ],
      [ "texture", ShaderType.PIXEL_SHADER, 7, texture1, Tr2ColorSpace.COLOR_SPACE_SRGB ], [ "draw" ]);
  }
  return calls;
}

test("caller-owned sprite buffers bind current textures after each effect pass", t =>
{
  const { scene, calls } = fixture(t);
  const renderTarget = {};
  scene._texture[0] = { GetTexture: () => null, GetRenderTarget: () => renderTarget };
  scene._texture[1] = null;
  scene._IssueDrawCall = () => {};
  scene.RenderTriangleVerts__Tr2BufferAL({}, 3, {}, 3);
  assert.deepEqual(calls, expected(renderTarget, null));
});

test("ring sprite submission binds textures inside SubmitGeometry, after material application", t =>
{
  const { scene, calls } = fixture(t);
  const texture = {};
  scene._texture[0] = { GetTexture: () => texture };
  scene._texture[1] = null;
  scene._vertexCount = 3;
  scene._indexCount = 3;
  scene._vertexBuffer = { PutData: () => ({ result: 0, offset: 0 }), GetBuffer: () => null, DoneUsingData() {} };
  scene._indexBuffer = { PutData: () => ({ result: 0, offset: 0 }), GetBuffer: () => null, DoneUsingData() {} };
  scene._IssueDrawCall();
  assert.deepEqual(calls, expected(texture, null));
});

test("captured sprites bind after the effect and retain native no-render-target-fallback behavior", t =>
{
  const { scene, effect, calls } = fixture(t);
  scene._IssueDrawCall = () => {};
  const texture = {};
  const entry = new Tr2Sprite2dDisplayListEntry();
  entry.effect = effect;
  entry.texture0 = { GetTexture: () => null, GetRenderTarget() { assert.fail("CE-134 remains native: replay has no render-target fallback"); } };
  entry.texture1 = { GetTexture: () => texture };
  entry.numVertices = 3;
  entry.primitiveCount = 1;
  scene.ReplayCapture({ vertexBuffer: { IsValid: () => true }, indexBuffer: { IsValid: () => true }, entries: [ entry ] });
  assert.deepEqual(calls, expected(null, texture));
});
