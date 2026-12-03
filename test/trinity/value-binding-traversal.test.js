import assert from "node:assert/strict";
import test from "node:test";
import { TriValueBinding } from "../../npm/dist/trinity/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";

const ALL = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

// Binding endpoints remain native IROOTPTR rows. Their notOwned flag excludes them from our recursive
// traversal and resource collection; native enumeration is separate. Walk coverage lives in
// test/global/cjs-blue-traversal.test.js.
test("a value binding's source and destination rows, attribute and property, are notOwned refs, which our walks skip", () =>
{
  const rows = ClassInfo.findNearest(TriValueBinding).GetAllObjectMembers(ALL);
  for (const key of [ "_sourceObject", "sourceObject", "_destinationObject", "destinationObject" ])
  {
    const row = rows.find(candidate => candidate.key === key);
    assert.ok(row, `${key} is an object row`);
    assert.equal(row.edgeKind, "ref", key);
    assert.equal(row.notOwned, true, key);
  }
});
