import assert from "node:assert/strict";
import test from "node:test";
import { Tr2EffectLibraryParameters } from "../../npm/dist/trinity/shader/material/Tr2EffectLibraryParameters.js";
import { Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import { ShaderType } from "../../npm/dist/global/consts/renderContext/index.js";
import { blue } from "../../npm/dist/blue/index.js";

test("library teardown releases both stage buffers and its static bindings", () =>
{
  const context = new Tr2RenderContext();
  context.GetRenderContextAL().CreateDevice();
  const library = new Tr2EffectLibraryParameters();
  const local = library.localInput, global = library.globalInput, bindings = library.globalStaticBindings;
  local.constantBuffer.Create__Size(16, context);
  global.constantBuffer.Create__Size(16, context);
  const sampler = context.GetRenderContextAL().CreateSamplerState({ minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 1, addressV: 1, addressW: 1 });
  assert.equal(library.globalStaticBindings.SetSampler(ShaderType.PIXEL_SHADER, 2, sampler), true);
  assert.equal(library.globalStaticBindings.IsEmpty(), false);
  assert.equal(local.constantBuffer.IsValid(), true);
  assert.equal(global.constantBuffer.IsValid(), true);
  try
  {
    assert.equal(blue.desMan.FinalDelete(library), true);
    assert.equal(blue.desMan.FinalDelete(library), false, "an ended library is not ended again");
    assert.equal(local.constantBuffer.IsValid(), false);
    assert.equal(global.constantBuffer.IsValid(), false);
    assert.equal(bindings.IsEmpty(), true);
    assert.equal(sampler.IsValid(), true, "the caller still owns its sampler");
    assert.equal(library.localInput, null, "member release clears the embedded members");
    assert.equal(library.globalInput, null);
    assert.equal(library.globalStaticBindings, null);
  }
  finally
  {
    sampler.Destroy();
    context.GetRenderContextAL().Destroy();
  }
});
