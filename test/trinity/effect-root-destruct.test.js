import assert from "node:assert/strict";
import test from "node:test";
import { EveEffectRoot2, EveChildContainer } from "../../npm/dist/trinity/index.js";
import { assertControllerDestruct } from "../support/controllerDestruct.js";
import { blue } from "../../npm/dist/blue/index.js";

test("effect-root teardown detaches retained effect children and controllers", () =>
{
  const owner = new EveEffectRoot2(), peer = new EveEffectRoot2();
  const child = new EveChildContainer(), peerChild = new EveChildContainer();
  owner.effectChildren.push(child);
  peer.effectChildren.push(peerChild);
  child.SetOwner(owner);
  peerChild.SetOwner(peer);
  assertControllerDestruct(owner);
  assert.equal(child.GetOwner(), null);
  assert.equal(peerChild.GetOwner(), peer);
  assert.deepEqual(Array.from(owner.effectChildren), [child]);
  blue.desMan.FinalDelete(peer);
});
