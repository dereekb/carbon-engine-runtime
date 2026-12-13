import assert from "node:assert/strict";
import test from "node:test";
import { Tr2ScalarExprKey } from "../../npm/dist/trinity/index.js";

// Tr2ScalarExprKeyCurve.cpp:52-60, 195-217: a key's expressions parse against Carbon's functions, constants and
// variables only.
test("a curve key's pi is Carbon's float, and pi2 twice it", () =>
{
  const key = new Tr2ScalarExprKey();
  assert.equal(key.Evaluate("pi", 7), Math.fround(3.1415926));
  assert.equal(key.Evaluate("pi2", 7), Math.fround(2 * Math.fround(3.1415926)));
});

test("a curve key's random is Carbon's frandom over its range", () =>
{
  const key = new Tr2ScalarExprKey();
  assert.equal(key.Evaluate("random(2, 2)", 0), 2);
  const value = key.Evaluate("random(1, 3)", 0);
  assert.ok(value >= 1 && value <= 3);
});

test("a name outside Carbon's curve tables fails the parse, so the key keeps its value", () =>
{
  const key = new Tr2ScalarExprKey();
  key.time = 0.5;
  assert.equal(key.Evaluate("time + 1", 7), 1.5);
  assert.equal(key.Evaluate("clamp(time, 0, 1)", 7), 7, "a controller function");
  assert.equal(key.Evaluate("_e", 7), 7, "a controller constant");
  assert.equal(key.Evaluate("StateTime()", 7), 7);
});
