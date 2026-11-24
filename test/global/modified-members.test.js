import { IsMatch } from "#blue";
import assert from "node:assert/strict";
import { test } from "node:test";

test("IsMatch compares the one modified member", () =>
{
  assert.equal(IsMatch("a", "a"), true);
  assert.equal(IsMatch("b", "a"), false);
  assert.equal(IsMatch(null, "a"), false);
});
