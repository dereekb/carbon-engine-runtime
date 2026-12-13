// The fresh Blue readers and writers: Carbon's base 64 (Base64.cpp), which Red's binary blocks use.
import assert from "node:assert/strict";
import test from "node:test";
import { Base64 } from "../../src/blue/format/Base64.js";

const text = bytes => new TextDecoder().decode(bytes);

test("toBase64 encodes three bytes as four characters, padding the last group", () =>
{
  for (const [ input, expected ] of [ [ [ 77, 97, 110 ], "TWFu" ], [ [ 77, 97 ], "TWE=" ], [ [ 77 ], "TQ==" ], [ [], "" ] ])
  {
    const out = new Uint8Array(8);
    const count = Base64.toBase64(new Uint8Array(input), input.length, out, out.length);
    assert.equal(text(out.subarray(0, count)), expected);
  }
  assert.equal(Base64.toBase64(new Uint8Array([ 1, 2, 3 ]), 3, new Uint8Array(3), 3), 0);
});

test("fromBase64 decodes to the padding, and round-trips every byte value", () =>
{
  const bytes = new Uint8Array(256).map((_, i) => i);
  const chars = new Uint8Array(344);
  const length = Base64.toBase64(bytes, bytes.length, chars, chars.length);
  const back = new Uint8Array(256);
  assert.equal(Base64.fromBase64(chars, length, back, back.length), 256);
  assert.deepEqual(back, bytes);

  const two = new Uint8Array(4);
  assert.equal(Base64.fromBase64(new TextEncoder().encode("TWE="), 4, two, two.length), 2);
  assert.deepEqual(Array.from(two.subarray(0, 2)), [ 77, 97 ]);
});

test("fromBase64 keeps Carbon's defects: 0xFF is past the table and decodes as 0 (CE-268)", () =>
{
  // LookupDigits has 255 entries (Base64.cpp:7-28); the port reads past it as 0. The fourth byte is not written.
  const out = new Uint8Array([ 7, 7, 7, 7 ]);
  assert.equal(Base64.fromBase64(new Uint8Array([ 0xff, 0xff, 0xff, 0xff ]), 4, out, out.length), 3);
  assert.deepEqual(Array.from(out), [ 0, 0, 0, 7 ]);
});

test("fromBase64 reads four characters for each group, past a length that is not a multiple of 4 (CE-268)", () =>
{
  // Base64.cpp:93-100: j < nLenSrc starts a group, which reads four characters. Past nLenSrc, in the buffer, they are
  // read as they are: "TWE=" from a length of 6.
  const out = new Uint8Array(8).fill(0xaa);
  assert.equal(Base64.fromBase64(new TextEncoder().encode("TWFuTWE="), 6, out, out.length), 5);
  assert.deepEqual(Array.from(out), [ 77, 97, 110, 77, 97, 0xaa, 0xaa, 0xaa ]);

  // Past the buffer's end the port reads undefined, which decodes as 0: "TQ" gives three bytes, not one.
  out.fill(0xaa);
  assert.equal(Base64.fromBase64(new TextEncoder().encode("TWFuTQ"), 6, out, out.length), 6);
  assert.deepEqual(Array.from(out), [ 77, 97, 110, 77, 0, 0, 0xaa, 0xaa ]);
});

test("fromBase64 checks the size before each group, so it writes and counts up to three bytes past nLenDst (CE-268)", () =>
{
  // Base64.cpp:94-96: nLenOut > nLenDst, before a group of three writes.
  const chars = new TextEncoder().encode("TWFuTWFu");
  const out = new Uint8Array(8).fill(0xaa);
  assert.equal(Base64.fromBase64(chars, 8, out, 3), 6);
  assert.deepEqual(Array.from(out), [ 77, 97, 110, 77, 97, 110, 0xaa, 0xaa ]);

  out.fill(0xaa);
  assert.equal(Base64.fromBase64(chars, 4, out, 0), 3);
  assert.deepEqual(Array.from(out), [ 77, 97, 110, 0xaa, 0xaa, 0xaa, 0xaa, 0xaa ]);

  // A buffer of nLenDst bytes: a Uint8Array drops the writes past its end, and the count includes them.
  const exact = new Uint8Array(3);
  assert.equal(Base64.fromBase64(chars, 8, exact, exact.length), 6);
  assert.deepEqual(Array.from(exact), [ 77, 97, 110 ]);
});

test("fromBase64 returns 0 for a buffer too small, after writing the groups before (CE-268)", () =>
{
  // Base64.cpp:94-96: the first group is written, then 3 > 2 returns 0.
  const out = new Uint8Array(8).fill(0xaa);
  assert.equal(Base64.fromBase64(new TextEncoder().encode("TWFuTWFu"), 8, out, 2), 0);
  assert.deepEqual(Array.from(out), [ 77, 97, 110, 0xaa, 0xaa, 0xaa, 0xaa, 0xaa ]);
});
