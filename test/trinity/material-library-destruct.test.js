import assert from "node:assert/strict";
import test from "node:test";
import { Tr2EffectLibraryParameters } from "../../npm/dist/trinity/shader/material/Tr2EffectLibraryParameters.js";
import { Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import { ShaderType } from "../../npm/dist/global/consts/renderContext/index.js";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";

test("library teardown releases both stage buffers and its static bindings", () =>
{
  const context = new Tr2RenderContext();
  context.GetRenderContextAL().CreateDevice();
  const library = new Tr2EffectLibraryParameters();
  const local = library.localInput, global = library.globalInput;
  local.constantBuffer.Create__Size(16, context);
  global.constantBuffer.Create__Size(16, context);
  const sampler = context.GetRenderContextAL().CreateSamplerState({ minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 1, addressV: 1, addressW: 1 });
  assert.equal(library.globalStaticBindings.SetSampler(ShaderType.PIXEL_SHADER, 2, sampler), true);
  assert.equal(library.globalStaticBindings.IsEmpty(), false);
  assert.equal(local.constantBuffer.IsValid(), true);
  assert.equal(global.constantBuffer.IsValid(), true);
  try
  {
    CjsGraph.finalDelete(library);
    CjsGraph.finalDelete(library);
    assert.equal(local.constantBuffer.IsValid(), false);
    assert.equal(global.constantBuffer.IsValid(), false);
    assert.equal(library.globalStaticBindings.IsEmpty(), true);
    assert.equal(sampler.IsValid(), true, "the caller still owns its sampler");
    assert.equal(library.localInput, local);
    assert.equal(library.globalInput, global);
  }
  finally
  {
    sampler.Destroy();
    context.GetRenderContextAL().Destroy();
  }
});
