import test from "node:test";
import assert from "node:assert/strict";
import { EveChildRef } from "../../npm/dist/trinity/index.js";
import { assertChildOwnerDestruct } from "../support/childOwnerDestruct.js";
import { blue } from "../../npm/dist/blue/index.js";

test("child-ref teardown detaches its retained child", () =>
{
  const owner = new EveChildRef();
  assert.equal(blue.desMan.FinalDelete(new EveChildRef()), true, "a fresh one ends");
  assertChildOwnerDestruct(owner, "child");
});
