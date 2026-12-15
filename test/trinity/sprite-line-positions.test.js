import test from "node:test";
import assert from "node:assert/strict";
import { EveSpriteLineSetItem } from "../../npm/dist/trinity/index.js";

// EveSpriteLineSetItem::GetPositions (EveSpriteLineSetItem.cpp:52-95) works in float: the circle's angle accumulates
// TRI_2PI / spacing, TRI_2PI being the float literal 6.283185307f (TriMath.h:245), and the line's position accumulates
// spacing * dir. The expected positions below follow that arithmetic, each float operation rounded, for items with no
// rotation, whose matrix leaves every value as it is.

const f = Math.fround;
const TRI_2PI = f(6.283185307);

/**
 * Carbon's circle positions for an unrotated item.
 *
 * @param {number[]} position The item's position.
 * @param {number[]} scaling The item's scaling.
 * @param {number} spacing The item's spacing, its sprite count.
 * @returns {number[][]} The positions.
 */
function CarbonCircle(position, scaling, spacing)
{
  const positions = [];
  let alpha = 0;
  for (let i = 0; i < Math.trunc(spacing); ++i)
  {
    positions.push([ f(position[0] + f(scaling[0] * f(Math.sin(alpha)))), f(position[1]), f(position[2] + f(scaling[1] * f(Math.cos(alpha)))) ]);
    alpha = f(alpha + f(TRI_2PI / spacing));
  }
  return positions;
}

/**
 * Carbon's line positions for an unrotated item: along X.
 *
 * @param {number[]} position The item's position.
 * @param {number[]} scaling The item's scaling, whose x is its sprite count.
 * @param {number} spacing The item's spacing.
 * @returns {number[][]} The positions.
 */
function CarbonLine(position, scaling, spacing)
{
  const positions = [];
  const pos = Array.from(position, f);
  for (let i = 0; i < Math.trunc(scaling[0]); ++i)
  {
    positions.push(pos.slice());
    pos[0] = f(pos[0] + f(spacing));
  }
  return positions;
}

/**
 * An item with the given fields.
 *
 * @param {object} fields The fields.
 * @returns {EveSpriteLineSetItem} The item.
 */
function Item({ isCircle, position, scaling, spacing })
{
  const item = new EveSpriteLineSetItem();
  item.isCircle = isCircle;
  item.position.set(position);
  item.scaling.set(scaling);
  item.spacing = Math.fround(spacing);
  return item;
}

const ITEMS = [
  { isCircle: true, position: [ 1, 2, 3 ], scaling: [ 10, 20, 1 ], spacing: 7 },
  { isCircle: true, position: [ 0, 0, 0 ], scaling: [ 1000, 1000, 1 ], spacing: 100 },
  { isCircle: false, position: [ 0.1, 0, 0 ], scaling: [ 100, 1, 1 ], spacing: 0.1 },
  { isCircle: false, position: [ 0, 0, 0 ], scaling: [ 40.9, 1, 1 ], spacing: 37.3 }
];

test("EveSpriteLineSetItem.GetPositions gives Carbon's float positions: TRI_2PI, an accumulated angle and an accumulated line step", () =>
{
  for (const fields of ITEMS)
  {
    const item = Item(fields);
    const expected = fields.isCircle
      ? CarbonCircle(item.position, item.scaling, item.spacing)
      : CarbonLine(item.position, item.scaling, item.spacing);
    assert.deepEqual(item.GetPositions().map(position => Array.from(position)), expected, JSON.stringify(fields));
  }
});

/**
 * Carbon's line bounds for an unrotated item (EveSpriteLineSetItem.cpp:30-38): the sphere halfway along
 * numOfSprites * spacing, as the box around it.
 *
 * @param {ArrayLike<number>} position The item's position.
 * @param {ArrayLike<number>} scaling The item's scaling, whose x is its sprite count.
 * @param {number} spacing The item's spacing.
 * @returns {number[]} The box: minimum, then maximum.
 */
function CarbonLineBounds(position, scaling, spacing)
{
  const numOfSprites = Math.trunc(scaling[0]);
  const dir = [ 1, 0, 0 ];
  const center = [ 0, 1, 2 ].map(k => f(f(position[k] + f(position[k] + f(f(spacing * dir[k]) * numOfSprites))) * 0.5));
  const radius = f(f(numOfSprites * spacing) * 0.5);
  return [ ...center.map(c => f(c - radius)), ...center.map(c => f(c + radius)) ];
}

test("EveSpriteLineSetItem.GetBounds gives Carbon's float bounds: a truncated count and the sphere halfway along the line", () =>
{
  for (const fields of ITEMS.filter(item => !item.isCircle))
  {
    const item = Item(fields);
    assert.deepEqual(Array.from(item.GetBounds(new Float32Array(6))), CarbonLineBounds(item.position, item.scaling, item.spacing), JSON.stringify(fields));
  }
  const circle = Item(ITEMS[0]);
  assert.deepEqual(Array.from(circle.GetBounds(new Float32Array(6))), [ 1 - 20, 2 - 20, 3 - 20, 1 + 20, 2 + 20, 3 + 20 ], "a circle's sphere is at its position, the larger radius");
});
