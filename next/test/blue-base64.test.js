// The fresh Blue readers and writers: Carbon's base 64 (Base64.cpp), which Red's binary blocks use.
import assert from "node:assert/strict";
import test from "node:test";
import { toBase64, fromBase64 } from "../blue/Base64.js";

const text = bytes => new TextDecoder().decode(bytes);

test("toBase64 encodes three bytes as four characters, padding the last group", () =>
{
  for (const [ input, expected ] of [ [ [ 77, 97, 110 ], "TWFu" ], [ [ 77, 97 ], "TWE=" ], [ [ 77 ], "TQ==" ], [ [], "" ] ])
  {
    const out = new Uint8Array(8);
    const count = toBase64(new Uint8Array(input), input.length, out, out.length);
    assert.equal(text(out.subarray(0, count)), expected);
  }
  assert.equal(toBase64(new Uint8Array([ 1, 2, 3 ]), 3, new Uint8Array(3), 3), 0);
});

test("fromBase64 decodes to the padding, and round-trips every byte value", () =>
{
  const bytes = new Uint8Array(256).map((_, i) => i);
  const chars = new Uint8Array(344);
  const length = toBase64(bytes, bytes.length, chars, chars.length);
  const back = new Uint8Array(256);
  assert.equal(fromBase64(chars, length, back, back.length), 256);
  assert.deepEqual(back, bytes);

  const two = new Uint8Array(4);
  assert.equal(fromBase64(new TextEncoder().encode("TWE="), 4, two, two.length), 2);
  assert.deepEqual(Array.from(two.subarray(0, 2)), [ 77, 97 ]);
});

test("fromBase64 keeps Carbon's defects: 0xFF is past the table and decodes as 0 (CE pending)", () =>
{
  const out = new Uint8Array(3);
  fromBase64(new Uint8Array([ 0xff, 0xff, 0xff, 0xff ]), 4, out, out.length);
  assert.deepEqual(Array.from(out), [ 0, 0, 0 ]);
});
