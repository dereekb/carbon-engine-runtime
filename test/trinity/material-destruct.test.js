import assert from "node:assert/strict";
import test from "node:test";
import { Tr2Material } from "../../npm/dist/trinity/shader/index.js";
import { Tr2EffectTechniqueInputs } from "../../npm/dist/trinity/shader/material/Tr2EffectTechniqueInputs.js";
import { Tr2EffectPassParameters } from "../../npm/dist/trinity/shader/material/Tr2EffectPassParameters.js";
import { Tr2EffectLibraryParameters } from "../../npm/dist/trinity/shader/material/Tr2EffectLibraryParameters.js";
import { Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import { blue } from "../../npm/dist/blue/index.js";

test("material teardown ends both technique vectors' values and empties them", () =>
{
  const context = new Tr2RenderContext();
  context.GetRenderContextAL().CreateDevice();
  const material = new Tr2Material();
  const passes = new Tr2EffectTechniqueInputs(), libraries = new Tr2EffectTechniqueInputs();
  const pass = new Tr2EffectPassParameters(), library = new Tr2EffectLibraryParameters();
  passes.passes.push(pass);
  libraries.libraries.push(library);
  material.parametersForPasses.push(passes);
  material.parametersForLibraries.push(libraries);
  const buffers = [pass.stageInput[0].constantBuffer, library.localInput.constantBuffer, library.globalInput.constantBuffer];
  for (const buffer of buffers)
  {
    buffer.Create__Size(16, context);
    assert.equal(buffer.IsValid(), true);
  }
  assert.equal(blue.desMan.FinalDelete(material), true);
  assert.equal(blue.desMan.FinalDelete(material), false, "an ended material is not ended again");
  for (const buffer of buffers) assert.equal(buffer.IsValid(), false);
  assert.deepEqual(material.parametersForPasses, []);
  assert.deepEqual(material.parametersForLibraries, []);
  assert.deepEqual(passes.passes, [], "each technique ended with the material");
  assert.deepEqual(libraries.libraries, []);
});
