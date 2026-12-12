import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { Tr2Effect, TriTextureParameter, Tr2Vector4Parameter } from "../../npm/dist/trinity/shader/index.js";
import { Tr2EffectTechniqueInputs } from "../../npm/dist/trinity/shader/material/Tr2EffectTechniqueInputs.js";
import { Tr2EffectPassParameters } from "../../npm/dist/trinity/shader/material/Tr2EffectPassParameters.js";
import { Tr2EffectParam } from "../../npm/dist/trinity/shader/material/Tr2EffectParam.js";
import { TriValueBinding } from "../../npm/dist/trinity/core/binding/TriValueBinding.js";

// A pass binding borrows the values it reads: the effect's parameter lists, or the variable store, own them
// (Tr2Material.h:20, :140, :142; Tr2Effect.cpp:1930-1936). Rebuilding the bindings must not hand them to the desMan:
// an effect a manager holds, outside every scene, is never walked, so nothing would claim them back.

await blue.desMan.Initialize(blue);

test("an effect outside every scene keeps its parameters when it rebuilds its pass bindings", t =>
{
  const manager = blue.desMan;
  t.after(() => manager.ProcessAllPendingDeletes());

  const effect = new Tr2Effect();
  const texture = new TriTextureParameter(), constant = new Tr2Vector4Parameter();
  effect.resources.Append(texture);
  effect.parameters.Append(constant);

  const technique = new Tr2EffectTechniqueInputs(), pass = new Tr2EffectPassParameters();
  const textureBinding = new Tr2EffectParam(), constantBinding = new Tr2EffectParam();
  textureBinding.sourceValue = texture;
  constantBinding.sourceValue = constant;
  pass.stageInput[0].textures.push(textureBinding);
  pass.stageInput[0].shaderParameters.push(constantBinding);
  pass.usedResources.push(texture);
  pass.reroutedParameters.push(constant);
  technique.passes.push(pass);
  effect.parametersForPasses.push(technique);

  // What RebuildCachedDataInternal does first: the old bindings end.
  effect._ClearPassBindings();

  manager.ProcessClaims();
  manager.ProcessPendingDeletes();
  for (const parameter of [ texture, constant ])
  {
    assert.equal(parameter.IsPendingDestruct(), false, parameter.constructor.name);
    assert.equal(parameter.IsDestructed(), false, parameter.constructor.name);
  }
  assert.deepEqual([ ...effect.resources ], [ texture ]);
  assert.deepEqual([ ...effect.parameters ], [ constant ]);
});

test("a value binding that ends leaves the source and destination it points at", t =>
{
  const manager = blue.desMan;
  t.after(() => manager.ProcessAllPendingDeletes());

  const source = new Tr2Vector4Parameter(), destination = new Tr2Vector4Parameter(), binding = new TriValueBinding();
  binding._sourceObject = source;
  binding._destinationObject = destination;
  manager.FinalDelete(binding);

  manager.ProcessClaims();
  manager.ProcessPendingDeletes();
  for (const object of [ source, destination ])
  {
    assert.equal(object.IsPendingDestruct(), false);
    assert.equal(object.IsDestructed(), false);
  }
});
