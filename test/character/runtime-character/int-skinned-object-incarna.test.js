// Tr2IntSkinnedObject members the Incarna donor had and current Carbon dropped: TestCellIntersectionAndAdd and
// IsShadowCaster (trinity 24d033fa~1, Interior/Tr2IntSkinnedObject.cpp:562-604, h:89), probeOffset and
// GetShProbePosition (trinity 40395591~1, Interior/Tr2IntSkinnedObject_Blue.cpp:29, cpp:222-228).
import assert from "node:assert/strict";
import { test } from "node:test";
import { ClassInfo } from "../../../npm/dist/global/blueexposure/ClassInfo.js";
import { Tr2IntSkinnedObject } from "../../../npm/dist/character/index.js";
import { Tr2InteriorCell } from "../../../npm/dist/character/incarna/index.js";
import { EDITFLAGS } from "../../../npm/dist/global/consts/blue.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";

/** An object whose world box is [min, max] through its explicit bounds, at the identity transform. */
function objectWithBounds(min, max)
{
  const object = new Tr2IntSkinnedObject();
  object.useExplicitBounds = true;
  vec3.copy(object.explicitMinBounds, min);
  vec3.copy(object.explicitMaxBounds, max);
  return object;
}

/** A cell with a reflection map and, unless unbounded, a ready box. */
function cellWith(reflectionMap, unbounded)
{
  const cell = new Tr2InteriorCell();
  cell.reflectionMap = reflectionMap;
  cell.isUnbounded = unbounded;
  if (!unbounded) cell.UpdateBoundingBox__Bounds([ -1, -1, -1 ], [ 1, 1, 1 ]);
  return cell;
}

test("TestCellIntersectionAndAdd joins an unbounded cell and takes its reflection map", () =>
{
  const object = objectWithBounds([ 0, 0, 0 ], [ 1, 1, 1 ]);
  const map = {}, cell = cellWith(map, true);

  assert.equal(object.TestCellIntersectionAndAdd(cell), true);
  assert.deepEqual(cell._dynamics, [ object ]);
  assert.deepEqual(cell._skinnedObjects, [ object ]);
  assert.deepEqual(object._cellReflectionMaps, [ map, map ]);
});

test("TestCellIntersectionAndAdd joins a bounded cell it intersects and leaves one it does not", () =>
{
  const object = objectWithBounds([ 0, 0, 0 ], [ 1, 1, 1 ]);
  const first = {}, second = {};
  const cell = cellWith(second, false);
  object._AddReflectionMap(first);

  // The cell's IntersectsAABB is not ported; each case answers it here and records what it was given.
  const given = [];
  cell.IntersectsAABB = (min, max) =>
  {
    given.push([ Array.from(min), Array.from(max) ]);
    return true;
  };
  assert.equal(object.TestCellIntersectionAndAdd(cell), true);
  assert.deepEqual(given, [ [ [ 0, 0, 0 ], [ 1, 1, 1 ] ] ], "the world box is tested");
  assert.deepEqual(cell._dynamics, [ object ]);
  assert.deepEqual(object._cellReflectionMaps, [ first, second ]);

  cell.IntersectsAABB = () => false;
  assert.equal(object.TestCellIntersectionAndAdd(cell), false);
  assert.deepEqual(cell._dynamics, []);
  assert.deepEqual(cell._skinnedObjects, []);
  // RemoveReflectionMap's quirk: the second map rotates to the front rather than being removed.
  assert.deepEqual(object._cellReflectionMaps, [ second, first ]);
});

test("TestCellIntersectionAndAdd reaches the cell's unported IntersectsAABB for a bounded cell", () =>
{
  const object = objectWithBounds([ 0, 0, 0 ], [ 1, 1, 1 ]);
  assert.throws(() => object.TestCellIntersectionAndAdd(cellWith({}, false)), /IntersectsAABB is not implemented/);
});

test("TestCellIntersectionAndAdd changes nothing without a cell or either box", () =>
{
  const object = objectWithBounds([ 0, 0, 0 ], [ 1, 1, 1 ]);
  assert.equal(object.TestCellIntersectionAndAdd(null), false);

  const notReady = new Tr2InteriorCell();
  notReady.reflectionMap = {};
  assert.equal(object.TestCellIntersectionAndAdd(notReady), false);
  assert.deepEqual(notReady._dynamics, []);

  const unboundedObject = new Tr2IntSkinnedObject(), cell = cellWith({}, true);
  assert.equal(unboundedObject.TestCellIntersectionAndAdd(cell), false);
  assert.deepEqual(cell._dynamics, []);
  assert.deepEqual(unboundedObject._cellReflectionMaps, [ null, null ]);
});

test("IsShadowCaster is always true", () =>
{
  assert.equal(new Tr2IntSkinnedObject().IsShadowCaster(), true);
});

test("probeOffset is a persisted row, zero by default, and GetShProbePosition adds it to the world box centre", () =>
{
  const row = ClassInfo.exposeToBlue(Tr2IntSkinnedObject).memberTable.find(row => row.name === "probeOffset");
  assert.ok(row);
  const expected = EDITFLAGS.READWRITE | EDITFLAGS.PERSIST;
  assert.equal(row.flags & expected, expected);

  const object = objectWithBounds([ 0, 2, 4 ], [ 2, 4, 8 ]);
  assert.deepEqual(Array.from(object.probeOffset), [ 0, 0, 0 ]);

  const position = vec3.create();
  assert.equal(object.GetShProbePosition(position), true);
  assert.deepEqual(Array.from(position), [ 1, 3, 6 ]);

  vec3.set(object.probeOffset, 0.5, -1, 2);
  object.SetPosition([ 10, 0, 0 ]);
  assert.equal(object.GetShProbePosition(position), true);
  assert.deepEqual(Array.from(position), [ 11.5, 2, 8 ]);
});

test("CE-300: GetShProbePosition answers true without bounds and uses the retained scratch values", () =>
{
  const object = new Tr2IntSkinnedObject(), position = vec3.create();
  vec3.set(Tr2IntSkinnedObject.scratch.vec3_0, 2, 4, 6);
  vec3.set(Tr2IntSkinnedObject.scratch.vec3_1, 8, 10, 12);
  vec3.set(object.probeOffset, 1, -2, 3);
  assert.equal(object.GetShProbePosition(position), true);
  assert.deepEqual(Array.from(position), [ 6, 5, 12 ]);
});
