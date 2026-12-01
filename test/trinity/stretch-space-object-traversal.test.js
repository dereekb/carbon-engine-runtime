import assert from "node:assert/strict";
import test from "node:test";
import { EveStretch3 } from "../../npm/dist/trinity/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";

const ALL = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

// Carbon exposes the space objects only as MAP_PROPERTY rows over getters returning IEveSpaceObject2*, so the rows are
// IROOTPTR (EveStretch3_Blue.cpp:74-84); the BlueWeakRef members behind them (EveStretch3.h:169-170) are unexposed.
// IROOTPTR that does not own is `type.object.ref.weak`, the refWeak edge. A traversal plan follows a row only on one of
// its edges (CjsBlueTraversalPlan._FollowedRows), and the default edges are embed and ref, which CreateClaimsPlan in
// CjsBlueTraversal.js keeps, so no plan follows these rows. GetResources never sees them: it reads the compiled
// members, which leave out a property that is not PERSIST. The walk itself is covered in
// test/global/cjs-blue-traversal.test.js.
test("a stretch's source and destination space objects are refWeak property rows, and their holders are no rows", () =>
{
  const rows = ClassInfo.findNearest(EveStretch3).GetAllObjectMembers(ALL);
  for (const key of [ "sourceSpaceObject", "destSpaceObject" ])
  {
    const row = rows.find(candidate => candidate.key === key);
    assert.ok(row, `${key} is an object row`);
    assert.equal(row.edgeKind, "refWeak", key);
  }
  for (const key of [ "_sourceSpaceObject", "_destSpaceObject" ])
    assert.ok(!rows.some(row => row.key === key), `the holder ${key} should have no object row`);
});
