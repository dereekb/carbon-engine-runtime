import assert from "node:assert/strict";
import { test } from "node:test";

import { Tr2Effect, TriTextureParameter, ResourceFlags } from "../../npm/dist/trinity/shader/index.js";
import { ShaderStageType } from "../../npm/dist/resource/shader/index.js";
import { Tr2ColorSpace } from "../../npm/dist/global/consts/renderContext/index.js";

// Ours: a pass's register map depends only on its stage signatures, and nothing writes a map after its constructor,
// so every effect on one pass shares one map (Tr2Effect's sharedPassRegisterMap). One map per effect instance, 18
// small typed arrays each, was the largest V8-heap holder in scene-director's long Afterlife runs.

const { VERTEX_SHADER, PIXEL_SHADER } = ShaderStageType;

/** A reflected stage whose signature maps the given [registerType, registerIndex] pairs. */
function stage(...registers)
{
  return {
    exists: true,
    constants: [],
    resources: new Map(),
    uavs: new Map(),
    samplers: new Map(),
    constantValues: new Uint8Array(0),
    GetConstantBufferSize: () => 0,
    signature: { registers: registers.map(([ registerType, registerIndex ]) => ({ registerType, registerIndex })) }
  };
}

/** A shader-shaped object over one technique of one pass, as Tr2EffectRes.GetShader hands every effect on it. */
function shaderWith(stages)
{
  const stageInputs = [];
  for (const [ stageType, value ] of Object.entries(stages)) stageInputs[Number(stageType)] = value;
  const pass = { stageInputs, resourceSetDesc: null, renderStateValues: [], stageOrder: [] };
  const effect = { techniques: [ { passes: [ pass ] } ] };
  return { pass, GetEffect: () => effect, ProcessEffect() {} };
}

/** An effect with a resolved shader, bypassing the resource chain. */
function effectWith(shader)
{
  const effect = new Tr2Effect();
  effect.shader = shader;
  effect.RebuildCachedData();
  return effect;
}

const descriptionOf = effect => effect.parametersForPasses[0].passes[0].resourceSetDesc;

test("two effects on one pass share its register map, and each binds its own resources", () =>
{
  const shader = shaderWith({ [VERTEX_SHADER]: stage([ 36, 0 ]), [PIXEL_SHADER]: stage([ 36, 3 ], [ 1, 2 ]) });
  const first = effectWith(shader), second = effectWith(shader);
  const a = descriptionOf(first), b = descriptionOf(second);

  assert.notEqual(a, b, "each effect has its own description");
  assert.equal(a._registerMap, b._registerMap, "one map for the pass");
  assert.equal(a._registerMap.srvCount, 2);
  assert.equal(a._registerMap.samplerCount, 1);
  assert.equal(a._registerMap.srvs[PIXEL_SHADER][3], 1, "the vertex stage's register maps first");
  assert.notEqual(a._srv, b._srv, "the records are each description's own");

  // A texture parameter binds through the shared map into its own effect's description.
  const linear = new TriTextureParameter(), srgb = new TriTextureParameter();
  assert.equal(linear.CopyToResourceSet(a, PIXEL_SHADER, 3, 0), true);
  assert.equal(srgb.CopyToResourceSet(b, PIXEL_SHADER, 3, ResourceFlags.RESOURCE_FLAG_SRGB), true);
  assert.equal(a._srv[1].colorSpace, Tr2ColorSpace.COLOR_SPACE_LINEAR);
  assert.equal(b._srv[1].colorSpace, Tr2ColorSpace.COLOR_SPACE_SRGB);
  assert.equal(a._srv[0].colorSpace, 0, "the vertex slot is untouched");
  assert.equal(a.SetSrv__TextureAL(PIXEL_SHADER, 4, null), false, "an unmapped register still refuses");

  // Rebuilding keeps the pass's map; the descriptions are new.
  first.RebuildCachedData();
  assert.notEqual(descriptionOf(first), a);
  assert.equal(descriptionOf(first)._registerMap, b._registerMap);
});

test("another pass, or a pass whose signatures changed, gets its own map", () =>
{
  const shader = shaderWith({ [PIXEL_SHADER]: stage([ 36, 3 ]) });
  const twin = shaderWith({ [PIXEL_SHADER]: stage([ 36, 3 ]) });
  const map = descriptionOf(effectWith(shader))._registerMap;
  const twinMap = descriptionOf(effectWith(twin))._registerMap;
  assert.notEqual(twinMap, map, "keyed on the pass object");
  assert.equal(twinMap.equals(map), true);

  shader.pass.stageInputs[PIXEL_SHADER] = stage([ 36, 3 ], [ 36, 5 ]);
  const remapped = descriptionOf(effectWith(shader))._registerMap;
  assert.notEqual(remapped, map);
  assert.equal(remapped.srvCount, 2);
  assert.equal(map.srvCount, 1, "the old map is left as it was");
});
