import assert from "node:assert/strict";
import test from "node:test";
import { blue, CjsBlue } from "../../src/blue/index.js";
import { CjsBlueDesMan } from "../../src/blue/exposure/CjsBlueDesMan.js";
import { CjsBlueTraversal } from "../../src/blue/services/CjsBlueTraversal.js";

test("Blue composition supplies destruction services without starting the frame pump", () =>
{
  const holder = new CjsBlue();
  assert.equal(holder.desMan, null);
  assert.equal(holder.traversal, null);
  assert.deepEqual(Array.from(holder.scenes), []);
  assert.equal(blue.desMan.constructor, CjsBlueDesMan);
  assert.equal(blue.traversal.constructor, CjsBlueTraversal);
  assert.equal(blue.desMan._traversal, null);
  assert.equal(blue.desMan._scenes, null);
  assert.equal(blue.desMan._claimsPlan, null);
  assert.equal(blue.os.GetInfo().pumpTicksTotal, 0);
  assert.equal(blue.os.IsRegisteredForTicks(blue.desMan), false);
});
