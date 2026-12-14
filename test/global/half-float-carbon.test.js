// num.fromHalfFloat and num.toHalfFloat are Carbon's Float_16 (math/src/Float16.cpp:83-207), checked over all 65,536
// half words against the formulas written out directly, and against BlueStructureList's port of Blue's identical
// copy (blueexposure/BlueStructureList.cpp:530-652).
import test from "node:test";
import assert from "node:assert/strict";
import { num } from "../../npm/dist/global/math/num.js";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";

/** Float16To32 (Float16.cpp:179-207) as written: float32 arithmetic, only magnitude 0x7fff NaN. */
function decode(word)
{
  const s = word & 0x8000, e = (word & 0x7c00) >> 10, m = word & 0x3ff;
  const sgn = s ? -1 : 1;
  if ((word & ~0x8000) === 0x7fff) return NaN;
  if (e === 0) return m === 0 ? sgn * 0 : Math.fround(sgn * Math.fround(2 ** -14) * Math.fround(m / 1024));
  return Math.fround(sgn * Math.fround(2 ** (e - 15)) * Math.fround(1 + Math.fround(m / 1024)));
}

const floats = new Float32Array(1);
const bits = new Uint32Array(floats.buffer);

/** The float32 one step from `value` away from zero (+1) or towards it (-1). */
function step(value, direction)
{
  floats[0] = value;
  bits[0] += direction;
  return floats[0];
}

test("every half word decodes as Carbon's formula does, and encodes back to itself", () =>
{
  for (let word = 0; word < 0x10000; word++)
  {
    const value = num.fromHalfFloat(word);
    if ((word & 0x7fff) === 0x7fff)
    {
      assert.ok(Number.isNaN(value), word.toString(16));
      assert.equal(num.toHalfFloat(value) & 0x7fff, 0x7fff, word.toString(16));
      continue;
    }
    assert.ok(Object.is(value, decode(word)), word.toString(16));
    assert.equal(num.toHalfFloat(value), word, word.toString(16));
  }
});

test("encoding matches Blue's copy at every half and on both sides of every rounding boundary", () =>
{
  for (let word = 0; word < 0x7ffe; word++)
  {
    const low = num.fromHalfFloat(word), high = num.fromHalfFloat(word + 1);
    const middle = Math.fround((low + high) / 2);
    for (const value of [ low, middle, step(middle, -1), step(middle, 1) ])
      for (const signed of [ value, -value ])
        assert.equal(num.toHalfFloat(signed), BlueStructureList.blueFloat32To16(signed), `${word.toString(16)} ${signed}`);
  }
  for (let word = 0; word < 0x10000; word++)
    assert.ok(Object.is(num.fromHalfFloat(word), BlueStructureList.blueFloat16To32(word)) ||
      (Number.isNaN(num.fromHalfFloat(word)) && Number.isNaN(BlueStructureList.blueFloat16To32(word))), word.toString(16));
});

test("Carbon's half has no infinity (CE-266)", () =>
{
  assert.equal(num.fromHalfFloat(0x7c00), 65536);
  assert.equal(num.fromHalfFloat(0xfc00), -65536);
  assert.equal(num.toHalfFloat(65520), 0x7c00);
  assert.equal(num.toHalfFloat(131008), 0x7fff);
  assert.equal(num.toHalfFloat(Infinity), 0x7fff);
  assert.equal(num.toHalfFloat(-Infinity), 0xffff);
  assert.equal(num.toHalfFloat(1e10), 0x7fff);
});
