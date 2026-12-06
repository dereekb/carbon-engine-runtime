import assert from "node:assert/strict";
import test from "node:test";
import { EveTacticalOverlay, Tr2Effect, Tr2VariableStore } from "../../npm/dist/trinity/index.js";
import { blue } from "../../npm/dist/blue/index.js";

test("tactical-overlay teardown detaches its local store from retained effects", () =>
{
  const owner = new EveTacticalOverlay(), peer = new EveTacticalOverlay();
  const effects = [new Tr2Effect(), new Tr2Effect(), new Tr2Effect()];
  [owner.anchorEffect, owner.connectorEffect, owner.velocityEffect] = effects;
  peer.anchorEffect = new Tr2Effect();
  owner.Initialize();
  peer.Initialize();
  const peerStore = peer._variableStore;
  for (const effect of effects) assert.equal(effect.GetVariableStore(), owner._variableStore);
  blue.desMan.FinalDelete(owner);
  blue.desMan.FinalDelete(owner);
  assert.equal(owner._variableStore, null);
  for (const effect of effects)
  {
    assert.equal(effect.variableStore, null);
    assert.equal(effect.GetVariableStore(), Tr2VariableStore.globalStore());
  }
  assert.equal(owner.anchorEffect, null, "member release lets go of the effects");
  assert.equal(owner.connectorEffect, null);
  assert.equal(owner.velocityEffect, null);
  for (const effect of effects) assert.equal(effect.IsPendingDestruct(), true, "each waits for the claims pass");
  assert.equal(peer.anchorEffect.GetVariableStore(), peerStore);
  blue.desMan.FinalDelete(peer);
});
