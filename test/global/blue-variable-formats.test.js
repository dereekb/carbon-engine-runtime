import assert from "node:assert/strict";
import { test } from "node:test";
import "../../src/blue/exposure/IRoot.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";
import { memberFacts } from "../../src/global/blueexposure/type.js";
import { BlueVariable } from "../../src/global/blueexposure/BlueVariable.js";
import { VARTYPE } from "../../src/global/consts/blue.js";

// Each variable has three named pairs. The native form (ConvertFromCarbon/ConvertToCarbon) is what Black and Red
// decode; values (ConvertFromValues/ConvertToValues) are Carbon's Python form as JavaScript data, not JSON-safe; JSON
// (ConvertFromJSON/ConvertToJSON) is values with a float's non-finite number as text, and containers apply the JSON pair to each item.

/** The row a typed field of a type makes. */
const row = type => VarEntry.create__TypedMember(Object, "value", { role: "member", ...memberFacts({ kind: type }, "value") });

test("a non-finite float is the number itself in values and text only in JSON; a file's float array reads one as 0", () =>
{
  for (const kind of [ "float32", "float64" ])
  {
    const entry = row(kind), holder = {};
    assert.equal(entry.variable.ConvertFromValues(entry, holder, "value", NaN), true);
    assert.ok(Number.isNaN(holder.value));
    assert.equal(entry.variable.ConvertFromValues(entry, holder, "value", "NaN"), false, "values take no text (BlueExtractFloat)");
    assert.equal(entry.variable.ConvertToValues(entry, -Infinity), -Infinity);
    assert.equal(entry.variable.ConvertToCarbon(entry, -Infinity), -Infinity);

    assert.equal(entry.variable.ConvertFromJSON(entry, holder, "value", "Infinity"), true);
    assert.equal(holder.value, Infinity);
    assert.equal(entry.variable.ConvertFromJSON(entry, holder, "value", 2), true);
    assert.equal(holder.value, 2);
    assert.equal(entry.variable.ConvertFromJSON(entry, holder, "value", "nan"), false, "JSON takes only String's texts");
    assert.equal(entry.variable.ConvertToJSON(entry, -Infinity), "-Infinity");
    assert.equal(entry.variable.ConvertToJSON(entry, 1.5), 1.5);
  }

  const vec = row("vec3"), storage = new Float32Array(3), holder = { value: storage };
  assert.equal(vec.variable.ConvertFromCarbon(vec, holder, "value", new Float32Array([ 1, NaN, 3 ])), true);
  assert.equal(holder.value, storage, "the member's storage is filled in place");
  assert.deepEqual(Array.from(storage), [ 1, 0, 3 ], "a non-finite number in a file is an authoring error, read as 0");
  assert.equal(vec.variable.ConvertFromValues(vec, holder, "value", [ 1, NaN, 3 ]), true);
  assert.deepEqual(vec.variable.ConvertToValues(vec, storage), [ 1, NaN, 3 ]);
  assert.deepEqual(vec.variable.ConvertToJSON(vec, storage), [ 1, "NaN", 3 ]);
  assert.equal(vec.variable.ConvertToCarbon(vec, storage), storage);

  assert.equal(vec.variable.ConvertFromValues(vec, holder, "value", [ 0, "Infinity", 0 ]), false, "values elements are numbers");
  assert.equal(vec.variable.ConvertFromJSON(vec, holder, "value", [ 0, "Infinity", 0 ]), true);
  assert.equal(storage[1], Infinity);
  assert.equal(vec.variable.ConvertFromJSON(vec, holder, "value", [ 0, "inf", 0 ]), false);
});

test("a type with no JSON conversion of its own converts JSON as values", () =>
{
  const entry = row("int32"), holder = {};
  assert.equal(entry.variable.ConvertFromJSON(entry, holder, "value", 7), true);
  assert.equal(holder.value, 7);

  const text = row("string");
  assert.equal(text.variable.ConvertFromJSON(text, holder, "value", "NaN"), true);
  assert.equal(holder.value, "NaN");
  assert.equal(text.variable.ConvertToJSON(text, "a"), "a");
});

test("a 64-bit integer's JSON form is its [high, low] words, and no other", () =>
{
  const entry = row("int64"), holder = {};
  assert.deepEqual(entry.variable.ConvertToJSON(entry, 2n ** 60n + 5n), [ 2 ** 28, 5 ]);
  assert.deepEqual(entry.variable.ConvertToJSON(entry, -1), [ 0xFFFFFFFF, 0xFFFFFFFF ]);
  assert.equal(entry.variable.ConvertFromJSON(entry, holder, "value", [ 0, 5 ]), true);
  assert.equal(holder.value, 5, "a safe integer is stored as a number, as a native read stores it");
  assert.equal(entry.variable.ConvertFromJSON(entry, holder, "value", [ 0xFFFFFFFF, 0xFFFFFFFF ]), true);
  assert.equal(holder.value, -1);
  for (const value of [ "7", 7, 7n, null ]) assert.equal(entry.variable.ConvertFromJSON(entry, holder, "value", value), false);
});

test("a 64-bit integer read natively is a number while exact; values keep the form given", () =>
{
  const entry = row("int64"), holder = {};
  assert.equal(entry.variable.ConvertFromCarbon(entry, holder, "value", 5n), true);
  assert.equal(holder.value, 5);
  assert.equal(entry.variable.ConvertFromCarbon(entry, holder, "value", 2n ** 60n), true);
  assert.equal(holder.value, 2n ** 60n);
  assert.equal(entry.variable.ConvertFromValues(entry, holder, "value", 5n), true);
  assert.equal(holder.value, 5n);
  assert.equal(entry.variable.ConvertFromValues(entry, holder, "value", "7"), true, "values carry decimal text");
  assert.equal(holder.value, 7n);
});

test("a null string is stored natively and refused by values; a null wide string keeps the member", () =>
{
  const entry = row("string"), holder = { value: "old" };
  assert.equal(entry.variable.ConvertFromValues(entry, holder, "value", null), false);
  assert.equal(entry.variable.ConvertFromCarbon(entry, holder, "value", null), true);
  assert.equal(holder.value, null);

  const wide = row("wstring");
  holder.value = "old";
  assert.equal(wide.variable.ConvertFromCarbon(wide, holder, "value", null), true);
  assert.equal(holder.value, "old", "HandlePropertyStdWString skips a null string (IRootReader.cpp:260-268)");
});

test("a bool is written natively as its byte and kept a boolean in values; a C string is written natively as stored", () =>
{
  const entry = row("boolean");
  assert.equal(entry.variable.ConvertToCarbon(entry, true), 1);
  assert.equal(entry.variable.ConvertToCarbon(entry, false), 0);
  assert.equal(entry.variable.ConvertToValues(entry, true), true);

  const text = row("cstring");
  assert.equal(text.variable.ConvertToCarbon(text, "a\0b"), "a\0b", "each writer reads the char* up to its NUL");
});

test("a wrapped variable copies the eight operations, and floats, 64-bit integers, value containers and PyObject* have a JSON pair of their own", () =>
{
  const wrapped = BlueVariable.getWrappedVariable(VARTYPE.FLOATARRAY);
  const source = BlueVariable.getBlueVariableFromVarType(VARTYPE.FLOATARRAY);
  const copied = [ "ConvertFromValues", "ConvertToValues", "Copy", "ConvertFromCarbon", "ConvertToCarbon", "ConvertFromJSON",
    "ConvertToJSON" ];
  for (const name of copied) assert.ok(wrapped[name] === source[name], name);
  assert.ok(wrapped.AreEqual === BlueVariable.areEqual__IROOT, "a wrapped member compares as Carbon's embedded object");

  // PYOBJECTPTR's pair, like its other six operations, only throws.
  const jsonTypes = new Set([ VARTYPE.FLOAT, VARTYPE.DOUBLE, VARTYPE.INT64, VARTYPE.UINT64, VARTYPE.FLOATARRAY,
    VARTYPE.DOUBLEARRAY, VARTYPE.STD_VECTOR, VARTYPE.VALUES, VARTYPE.PYOBJECTPTR ]);
  const types = Array.from(new Set(Object.values(VARTYPE)))
    .filter(type => BlueVariable.getBlueVariableFromVarType(type) !== null);
  assert.ok(types.includes(VARTYPE.FLOAT));
  for (const type of types)
  {
    const variable = BlueVariable.getBlueVariableFromVarType(type), shared = !jsonTypes.has(type);
    // A shared one is the method, which calls the values one; a type's own is a field over it.
    assert.equal(Object.hasOwn(variable, "ConvertFromJSON"), !shared, `ConvertFromJSON of VARTYPE ${type}`);
    assert.equal(Object.hasOwn(variable, "ConvertToJSON"), !shared, `ConvertToJSON of VARTYPE ${type}`);
  }
});
