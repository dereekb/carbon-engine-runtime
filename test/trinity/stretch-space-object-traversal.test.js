import assert from "node:assert/strict";
import test from "node:test";
import { EveStretch3 } from "../../npm/dist/trinity/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";

const ALL = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

// Carbon exposes the space objects only as MAP_PROPERTY rows over getters returning IEveSpaceObject2*, so the rows are
// IROOTPTR (EveStretch3_Blue.cpp:74-84); the BlueWeakRef members behind them (EveStretch3.h:169-170) are unexposed.
// These ref rows carry notOwned, so our walks skip them. The underlying unexposed holders are not object rows.
// The walk itself is covered in test/global/cjs-blue-traversal.test.js.
test("a stretch's source and destination space objects are notOwned ref property rows, and their holders are no rows", () =>
{
  const rows = ClassInfo.findNearest(EveStretch3).GetAllObjectMembers(ALL);
  for (const key of [ "sourceSpaceObject", "destSpaceObject" ])
  {
    const row = rows.find(candidate => candidate.key === key);
    assert.ok(row, `${key} is an object row`);
    assert.equal(row.edgeKind, "ref", key);
    assert.equal(row.notOwned, true, key);
  }
  for (const key of [ "_sourceSpaceObject", "_destSpaceObject" ])
    assert.ok(!rows.some(row => row.key === key), `the holder ${key} should have no object row`);
});
