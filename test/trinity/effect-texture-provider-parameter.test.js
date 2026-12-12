import assert from "node:assert/strict";
import test from "node:test";
import { Tr2Effect, Tr2TextureReference } from "../../npm/dist/trinity/index.js";

// Tr2Effect::SetParameter( name, ITr2TextureProvider*, uavMipLevel ) (Tr2Effect.cpp:2113-2131): an existing slot
// takes the provider and mip level in place; only a new slot rebuilds, through its BELIST_INSERTED (cpp:918-926).
// Tr2SSAO sets its lookup table this way every frame (ComputeCORTAO, Tr2SSAO.cpp:669).
test("a texture provider set on an existing slot is written in place, without rebuilding the effect", t =>
{
  const effect = new Tr2Effect();
  const rebuild = t.mock.method(effect, "RebuildCachedDataInternal");
  const first = new Tr2TextureReference(), second = new Tr2TextureReference();

  effect.SetParameter__TextureProvider("LookupTable", first);
  assert.equal(rebuild.mock.callCount(), 1, "a new slot rebuilds once, from its insertion");
  const slot = effect.GetResourceByName("LookupTable");
  assert.equal(slot.GetTextureProvider(), first);

  for (let frame = 0; frame < 3; frame++) effect.SetParameter__TextureProvider("LookupTable", frame % 2 ? first : second, 2);
  assert.equal(rebuild.mock.callCount(), 1, "an existing slot never rebuilds");
  assert.equal(effect.GetResourceByName("LookupTable"), slot);
  assert.equal(slot.GetTextureProvider(), second);
  assert.equal(slot.uavMipLevel, 2);

  effect.SetParameter__TextureProvider("Empty", null);
  assert.equal(rebuild.mock.callCount(), 2, "a null texture still adds its slot (cpp:2124-2130)");
  assert.equal(effect.GetResourceByName("Empty").GetTextureProvider(), null);
  effect.Destruct();
});
