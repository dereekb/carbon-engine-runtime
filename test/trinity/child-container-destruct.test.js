import assert from "node:assert/strict";
import test from "node:test";
import { EveChildContainer } from "../../npm/dist/trinity/index.js";
import { assertControllerDestruct } from "../support/controllerDestruct.js";
import { blue } from "../../npm/dist/blue/index.js";

test("EveChildContainer teardown unlinks controllers and detaches retained children", () =>
{
  const owner = new EveChildContainer(), peer = new EveChildContainer();
  const child = new EveChildContainer(), peerChild = new EveChildContainer();
  owner.SetOwner(owner);
  peer.SetOwner(peer);
  owner.objects.push(child);
  peer.objects.push(peerChild);
  owner.RegisterChildren(owner.objects);
  peer.RegisterChildren(peer.objects);
  assert.equal(child.GetParent(), owner);
  assert.equal(child.GetOwner(), owner);
  assertControllerDestruct(owner);
  assert.equal(child.GetParent(), null);
  assert.equal(child.GetOwner(), null);
  assert.equal(peerChild.GetParent(), peer);
  assert.equal(peerChild.GetOwner(), peer);
  assert.deepEqual(Array.from(owner.objects), [child]);
  blue.desMan.FinalDelete(peer);
});
