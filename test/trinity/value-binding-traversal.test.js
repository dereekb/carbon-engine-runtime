import assert from "node:assert/strict";
import test from "node:test";
import { TriValueBinding } from "../../npm/dist/trinity/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";

const ALL = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

// A blue traversal plan follows a row only when the row's edge kind is one of its edges (CjsBlueTraversalPlan
// _FollowedRows), and no plan follows refWeak (runtime 6b97aea36), so no blue traversal walk reaches a binding's source
// or destination. (GetResources is not a plan and follows refWeak by design.) Whether a binding is the only holder of
// its target is a separate audit of bindings. The walks are covered in test/global/cjs-blue-traversal.test.js.
test("a value binding's source and destination rows, attribute and property, are all refWeak, which no traversal plan follows", () =>
{
  const rows = ClassInfo.findNearest(TriValueBinding).GetAllObjectMembers(ALL);
  for (const key of [ "_sourceObject", "sourceObject", "_destinationObject", "destinationObject" ])
  {
    const row = rows.find(candidate => candidate.key === key);
    assert.ok(row, `${key} is an object row`);
    assert.equal(row.edgeKind, "refWeak", key);
  }
});
