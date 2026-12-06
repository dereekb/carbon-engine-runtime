import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsLibrary, cjs } from "../../../npm/dist/core/index.js";
import * as CjsCoreModule from "../../../npm/dist/core/index.js";

// Service startup, rollback and shutdown contracts are exercised in
// test/blue/blue-services.test.js; this test preserves the public root identity.

test("the core package exports the one library, cjs, with no default", () =>
{
  assert.equal(typeof CjsLibrary, "function");
  assert.equal("default" in CjsCoreModule, false);
  assert.equal(cjs instanceof CjsLibrary, true);
  assert.equal(CjsLibrary.instance, cjs);
  assert.throws(() => new CjsLibrary(), /singleton/);
});
