import test from "node:test";
import assert from "node:assert/strict";
import { EveChildProceduralContainer } from "../../npm/dist/trinity/index.js";
import { assertChildOwnerDestruct } from "../support/childOwnerDestruct.js";
import { blue } from "../../npm/dist/blue/index.js";

test("procedural-container teardown detaches its retained selection", () =>
{
  const owner = new EveChildProceduralContainer();
  assert.equal(blue.desMan.FinalDelete(new EveChildProceduralContainer()), true, "a fresh one ends");
  assertChildOwnerDestruct(owner, "selectedObject");
});
