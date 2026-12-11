import assert from "node:assert/strict";
import test from "node:test";
import { blue, CjsBlue } from "../../npm/dist/blue/index.js";
import { CjsBlueDesMan } from "../../npm/dist/blue/exposure/CjsBlueDesMan.js";
import { CjsBlueTraversal } from "../../npm/dist/blue/services/CjsBlueTraversal.js";

test("Blue composition supplies destruction services without starting the frame pump", () =>
{
  assert.throws(() => new CjsBlue(), /singleton/);
  assert.deepEqual(Array.from(blue.scenes), []);
  assert.equal(blue.desMan.constructor, CjsBlueDesMan);
  assert.equal(blue.traversal.constructor, CjsBlueTraversal);
  assert.equal(blue.desMan._traversal, null);
  assert.equal(blue.desMan._scenes, null);
  assert.equal(blue.desMan._claimsPlan, null);
  assert.equal(blue.os.GetInfo().pumpTicksTotal, 0);
  assert.equal(blue.os.IsRegisteredForTicks(blue.desMan), false);
});
