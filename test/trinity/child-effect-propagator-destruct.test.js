import test from "node:test";
import assert from "node:assert/strict";
import { EveChildEffectPropagator, EveChildContainer, Tr2Controller } from "../../npm/dist/trinity/index.js";
import { assertChildOwnerDestruct } from "../support/childOwnerDestruct.js";
import { blue } from "../../npm/dist/blue/index.js";

test("effect-propagator teardown detaches its retained effect", () =>
{
  const owner = new EveChildEffectPropagator();
  assert.equal(blue.desMan.FinalDelete(new EveChildEffectPropagator()), true, "a fresh one ends");
  assertChildOwnerDestruct(owner, "_effect");
});

test("public propagator destruction runs its effect hook and inherited container cleanup", () =>
{
  const owner = new EveChildEffectPropagator();
  const effect = new EveChildContainer(), child = new EveChildContainer();
  const controller = new Tr2Controller();
  owner.SetOwner(owner);
  owner._effect = effect;
  owner.objects.push(child);
  owner.RegisterChild(effect);
  owner.RegisterChildren(owner.objects);
  owner.controllers.push(controller);
  controller.Link(owner);
  controller.Start();
  owner.Destruct();
  owner.Destruct();
  for (const held of [effect, child])
  {
    assert.equal(held.GetParent(), null);
    assert.equal(held.GetOwner(), null);
  }
  assert.equal(controller.IsLinked(), false);
  assert.equal(controller.isPlaying, true);
  assert.equal(owner._effect, null, "member release lets go of the effect and the list");
  assert.equal(owner.objects, null);
});
