import assert from "node:assert/strict";
import { test } from "node:test";
import "../../src/blue/exposure/IRoot.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";
import { memberFacts } from "../../src/global/blueexposure/type.js";
import { BLUE_FORMAT } from "../../src/global/consts/blue.js";

// Each variable converts once per direction and format (BlueVariable.ConvertFrom/ConvertTo). The native form (CARBON) is
// what Black and Red decode; values (VALUES) are JSON-safe. They differ only where JSON cannot carry the native value.

/** The row a typed field of a type makes. */
const row = type => VarEntry.create__TypedMember(Object, "value", { role: "member", ...memberFacts({ kind: type }, "value") });

const { CARBON, VALUES } = BLUE_FORMAT;

test("a non-finite float is text in values and the number itself natively", () =>
{
  const entry = row("float32"), holder = {};
  assert.equal(entry.variable.ConvertFrom(VALUES, entry, holder, "value", "NaN"), true);
  assert.ok(Number.isNaN(holder.value));
  assert.equal(entry.variable.ConvertTo(VALUES, entry, -Infinity), "-Infinity");
  assert.equal(entry.variable.ConvertTo(CARBON, entry, -Infinity), -Infinity);

  const vec = row("vec3"), storage = new Float32Array(3);
  holder.value = storage;
  assert.equal(vec.variable.ConvertFrom(CARBON, vec, holder, "value", new Float32Array([ 1, NaN, 3 ])), true);
  assert.equal(holder.value, storage, "the member's storage is filled in place");
  assert.deepEqual(vec.variable.ConvertTo(VALUES, vec, storage), [ 1, "NaN", 3 ]);
  assert.equal(vec.variable.ConvertTo(CARBON, vec, storage), storage);
});

test("a 64-bit integer read natively is a number while exact; values keep the form given", () =>
{
  const entry = row("int64"), holder = {};
  assert.equal(entry.variable.ConvertFrom(CARBON, entry, holder, "value", 5n), true);
  assert.equal(holder.value, 5);
  assert.equal(entry.variable.ConvertFrom(CARBON, entry, holder, "value", 2n ** 60n), true);
  assert.equal(holder.value, 2n ** 60n);
  assert.equal(entry.variable.ConvertFrom(VALUES, entry, holder, "value", 5n), true);
  assert.equal(holder.value, 5n);
  assert.equal(entry.variable.ConvertFrom(VALUES, entry, holder, "value", "7"), true, "values carry decimal text");
  assert.equal(holder.value, 7n);
});

test("a null string is stored natively and refused by values; a null wide string keeps the member", () =>
{
  const entry = row("string"), holder = { value: "old" };
  assert.equal(entry.variable.ConvertFrom(VALUES, entry, holder, "value", null), false);
  assert.equal(entry.variable.ConvertFrom(CARBON, entry, holder, "value", null), true);
  assert.equal(holder.value, null);

  const wide = row("wstring");
  holder.value = "old";
  assert.equal(wide.variable.ConvertFrom(CARBON, wide, holder, "value", null), true);
  assert.equal(holder.value, "old", "HandlePropertyStdWString skips a null string (IRootReader.cpp:260-268)");
});

test("ConvertFromValues and ConvertToValues are the values pair", () =>
{
  const entry = row("float32"), holder = {};
  assert.equal(entry.variable.ConvertFromValues(entry, holder, "value", "Infinity"), true);
  assert.equal(holder.value, Infinity);
  assert.equal(entry.variable.ConvertToValues(entry, NaN), "NaN");
});

test("a bool is written natively as its byte and kept a boolean in values; a C string is written natively as stored", () =>
{
  const entry = row("boolean");
  assert.equal(entry.variable.ConvertTo(CARBON, entry, true), 1);
  assert.equal(entry.variable.ConvertTo(CARBON, entry, false), 0);
  assert.equal(entry.variable.ConvertTo(VALUES, entry, true), true);

  const text = row("cstring");
  assert.equal(text.variable.ConvertTo(CARBON, text, "a\0b"), "a\0b", "each writer reads the char* up to its NUL");
});
