// A reader that finds an object already in a member releases it before it stores the file's, as Carbon unlocks it
// (IRootReader.cpp:192-197). That object is the default the holder's constructor made.
import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { IRootReaderBase } from "../../npm/dist/blue/format/IRootReaderBase.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import "../../npm/dist/audio/index.js";
import { EveSmartLightQuad, Tr2Effect } from "../../npm/dist/trinity/index.js";

/** Reads `effect` into a new quad's effect member, as a file that authors one does. */
function readEffectInto(quad, effect)
{
  const row = ClassInfo.exposeToBlue(EveSmartLightQuad).GetAllObjectMembers(ClassInfo.RowMask.BLUE).find(entry => entry.key === "effect");
  const reader = Object.create(IRootReaderBase.prototype);
  reader._ReadIRootClass = () => effect;
  reader._HandlePropertyIRootPtr(quad, "effect", row);
}

test("a constructor's default that a file replaces ends at the next pass, with no claims walk due", async () =>
{
  await blue.desMan.Initialize(blue);
  const quad = new EveSmartLightQuad(), authored = new Tr2Effect(), fallback = quad.effect;
  assert.equal(fallback.constructor, Tr2Effect, "the constructor makes an effect");
  const waiting = blue.desMan.GetClaimsWaiting();
  readEffectInto(quad, authored);
  assert.equal(quad.effect, authored);
  assert.equal(blue.desMan.GetClaimsWaiting(), waiting);
  blue.desMan.ProcessPendingDeletes();
  assert.equal(fallback.IsDestructed(), true);
  assert.equal(authored.IsDestructed(), false);
  assert.equal(quad.IsDestructed(), false);
});

test("an object the holder still has after the read lives on", async () =>
{
  await blue.desMan.Initialize(blue);
  const quad = new EveSmartLightQuad(), shared = quad.effect;
  readEffectInto(quad, shared);
  blue.desMan.ProcessPendingDeletes();
  assert.equal(quad.effect, shared);
  assert.equal(shared.IsDestructed(), false);
});
