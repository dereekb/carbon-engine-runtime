import { IsMatch } from "../../npm/dist/blue/index.js";
import assert from "node:assert/strict";
import { test } from "node:test";

test("IsMatch compares the one modified member", () =>
{
  assert.equal(IsMatch("a", "a"), true);
  assert.equal(IsMatch("b", "a"), false);
  assert.equal(IsMatch(null, "a"), false);
});
