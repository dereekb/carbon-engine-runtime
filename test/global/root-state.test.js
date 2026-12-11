import assert from "node:assert/strict";
import test from "node:test";
import { IRoot } from "../../npm/dist/blue/index.js";
import { meta } from "../../npm/dist/global/blueexposure/index.js";
import { CjsBlueDesMan } from "../../npm/dist/blue/exposure/CjsBlueDesMan.js";

class StateRoot extends IRoot {}
meta.define({ name: "RootStateRoot" })(StateRoot);

test("root state queries observe the manager's pending, claim and ending transitions", () =>
{
  const manager = new CjsBlueDesMan(), child = new StateRoot();
  manager._QueueDelete(child, null);
  assert.equal(child.IsPendingDestruct(), true);
  assert.equal(child.IsDestructed(), false);
  const state = child.__cjs;
  manager.Claim(child);
  assert.equal(child.IsPendingDestruct(), false);
  manager._QueueDelete(child, null);
  manager.BeginClaimsWalk();
  manager.EndClaimsWalk();
  manager.ProcessPendingDeletes();
  assert.equal(child.__cjs, state);
  assert.equal(child.IsPendingDestruct(), false);
  assert.equal(child.IsDestructed(), true);
});
