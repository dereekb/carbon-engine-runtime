import test from "node:test";
import assert from "node:assert/strict";
import { Tr2Effect, Tr2GpuParticleSystem } from "../../npm/dist/trinity/index.js";
import { assertOwnedConstantBufferDestruct } from "../support/ownedConstantBufferDestruct.js";

test("Tr2GpuParticleSystem public teardown releases owned constant-buffer shares once", () =>
{
  assertOwnedConstantBufferDestruct(new Tr2GpuParticleSystem(), ["_emitCB","_updateCB","_sortCB"]);
});

test("Tr2GpuParticleSystem public teardown detaches all nine authored effect stores without destroying effects", () =>
{
  const system = new Tr2GpuParticleSystem();
  const slots = ["emit", "update", "render", "clear", "setDrawParameters", "setSortParameters", "sort", "sortStep", "sortInner"];
  const store = system._variableStore, effects = new Map();
  for (const slot of slots)
  {
    system[slot] = new Tr2Effect();
    effects.set(slot, system[slot]);
    system.SetVariableStore(system[slot]);
    assert.equal(system[slot].variableStore, store, slot);
  }
  system.Destruct();
  system.Destruct();
  assert.equal(system._variableStore, null);
  for (const slot of slots)
  {
    // Member release lets go of each effect; it waits for the claims pass and is not ended.
    const effect = effects.get(slot);
    assert.equal(system[slot], null, slot);
    assert.equal(effect.IsPendingDestruct(), true, slot);
    assert.equal(effect.variableStore, null, slot);
    assert.equal(effect.IsDestructed(), false, slot);
    effect.SetVariableStore(store);
    assert.equal(effect.GetVariableStore(), store, `${slot} remains usable`);
    effect.Destruct();
  }
});
