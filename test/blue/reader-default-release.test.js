import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { IRootReaderBase } from "../../npm/dist/blue/format/IRootReaderBase.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import "../../npm/dist/audio/index.js";
import { EveChildQuad, Tr2Effect } from "../../npm/dist/trinity/index.js";

/** Reads `effect` into a new quad's effect member, as a file that authors one does. */
function readEffectInto(quad, effect)
{
  const row = ClassInfo.exposeToBlue(EveChildQuad).GetAllObjectMembers(ClassInfo.RowMask.BLUE).find(entry => entry.key === "effect");
  const reader = Object.create(IRootReaderBase.prototype);
  reader._ReadIRootClass = () => effect;
  reader._HandlePropertyIRootPtr(quad, "effect", row);
}

test("a constructor's default that a file replaces ends at the next pass, with no claims walk due", async () =>
{
  await blue.desMan.Initialize(blue);
  const quad = new EveChildQuad(), authored = new Tr2Effect(), fallback = quad.effect ?? (quad.effect = new Tr2Effect());
  const waiting = blue.desMan.GetClaimsWaiting();
  readEffectInto(quad, authored);
  assert.equal(quad.effect, authored);
  assert.equal(blue.desMan.GetClaimsWaiting(), waiting);
  blue.desMan.ProcessPendingDeletes();
  assert.equal(fallback.IsDestructed(), true);
  assert.equal(authored.IsDestructed(), false);
  assert.equal(quad.IsDestructed(), false);
});

test("a default the holder keeps in another member lives on", async () =>
{
  await blue.desMan.Initialize(blue);
  const quad = new EveChildQuad(), shared = quad.effect ?? (quad.effect = new Tr2Effect());
  readEffectInto(quad, shared);
  blue.desMan.ProcessPendingDeletes();
  assert.equal(quad.effect, shared);
  assert.equal(shared.IsDestructed(), false);
});
