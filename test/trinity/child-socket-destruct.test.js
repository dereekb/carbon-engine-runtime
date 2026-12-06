import test from "node:test";
import assert from "node:assert/strict";
import { EveChildSocket, EveChildPlug } from "../../npm/dist/trinity/index.js";
import { assertChildOwnerDestruct } from "../support/childOwnerDestruct.js";
import { blue } from "../../npm/dist/blue/index.js";

test("socket teardown detaches its retained plug", () =>
{
  const owner = new EveChildSocket();
  assert.equal(blue.desMan.FinalDelete(new EveChildSocket()), true, "a fresh one ends");
  assertChildOwnerDestruct(owner, "plug", new EveChildPlug());
});
