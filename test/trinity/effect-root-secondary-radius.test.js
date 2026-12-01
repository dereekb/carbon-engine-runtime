import assert from "node:assert/strict";
import test from "node:test";
import { EveEffectRoot2, EveUpdateContext } from "../../npm/dist/trinity/index.js";

// Carbon EveEffectRoot2::UpdateSyncronous averages the absolute scaling for the secondary-light radius
// (EveEffectRoot2.cpp:205), so a mirrored axis does not shrink it.

test("a mirrored root's secondary-light radius averages the absolute scaling", () =>
{
  const root = new EveEffectRoot2();
  root.secondaryLightingSphereRadius = 3;
  root.scaling.set([ -2, 2, 2 ]);
  root.UpdateSyncronous(new EveUpdateContext());
  assert.equal(root._secondaryLightingSphereRadiusWorld, 6);
});
