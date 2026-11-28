// The fresh Blue readers and writers, step 2: BlueDict (blueexposure/include/BlueDict.h), Carbon's dictionary of
// objects by name, registered as Dict. EveTransform stands for the objects it holds.
import assert from "node:assert/strict";
import test from "node:test";
import { BlueDict } from "../blue/BlueDict.js";
import { IBlueDict } from "../blue/IBlueDict.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { ICopierCustomAssignment } from "../../npm/dist/blue/exposure/ICopierCustomAssignment.js";
import "../../npm/dist/blue/exposure/Copier.js";
import "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";

const BEQI_SILENT = BlueClasses.BLUEQIOPT.BEQI_SILENT;

/** An EveTransform told apart by its visibility threshold. */
function transform(threshold)
{
  const object = BeClasses.CreateInstance("EveTransform");
  object.visibilityThreshold = threshold;
  return object;
}

test("Dict is registered at load, created by name, and answers IBlueDict and ICopierCustomAssignment", () =>
{
  const dict = BeClasses.CreateInstance("Dict");
  assert.equal(dict.constructor, BlueDict);
  assert.equal(dict.ClassType().classId, "Dict");

  assert.equal(BeClasses.QueryThisInterface(dict, IBlueDict, dict.constructor, BEQI_SILENT), dict);
  assert.equal(BeClasses.QueryThisInterface(dict, ICopierCustomAssignment, dict.constructor, BEQI_SILENT), dict);
  assert.equal(BeClasses.QueryThisInterface(dict, IRoot, dict.constructor, BEQI_SILENT), dict);

  const other = transform(1);
  assert.equal(BeClasses.QueryThisInterface(other, IBlueDict, other.constructor, BEQI_SILENT), null);

  // MAP_METHOD rows, in Carbon's order, each on Carbon's Python thunk (BlueDict.h:287-325).
  assert.deepEqual(dict.ClassType().pyMethodTable.map(method => [ method.name, method.key ]), [
    [ "clear", "PyClear" ], [ "iterkeys", "PyIterKeys" ], [ "get", "PyGet" ],
    [ "items", "PyItems" ], [ "keys", "PyKeys" ], [ "values", "PyValues" ]
  ]);
});

test("AssignSubscript inserts, replaces, and removes with null; Subscript and GetLength read it", () =>
{
  const dict = BeClasses.CreateInstance("Dict");
  const a = transform(1);
  const b = transform(2);

  assert.equal(dict.GetLength(), 0);
  assert.equal(dict.empty(), true);
  assert.equal(dict.AssignSubscript("a", a), true);
  assert.equal(dict.GetLength(), 1);
  assert.equal(dict.size(), 1);
  assert.equal(dict.Subscript("a"), a);
  assert.equal(dict.Get("a"), a);
  assert.equal(dict.Subscript("missing"), null);
  assert.equal(dict.GetLength(), 1, "Subscript adds nothing for a missing name");

  assert.equal(dict.AssignSubscript("a", b), true);
  assert.equal(dict.GetLength(), 1);
  assert.equal(dict.Subscript("a"), b);

  assert.equal(dict.AssignSubscript("a", null), true);
  assert.equal(dict.GetLength(), 0);
  assert.equal(dict.Subscript("a"), null);

  // Carbon erases end() here, which is undefined behaviour (BlueDict.h:117-134); nothing is removed.
  dict.AssignSubscript("b", b);
  assert.equal(dict.AssignSubscript("absent", null), true);
  assert.equal(dict.GetLength(), 1);
});

test("find and insert keep std::unordered_map's results; insert adds only a missing key", () =>
{
  const dict = BeClasses.CreateInstance("Dict");
  const a = transform(1);
  const b = transform(2);

  assert.equal(dict.find("a"), dict.end());
  assert.deepEqual(dict.insert([ "a", a ]), [ [ "a", a ], true ]);
  const [ entry, inserted ] = dict.insert([ "a", b ]);
  assert.equal(inserted, false);
  assert.equal(entry[1], a);
  assert.equal(dict.Subscript("a"), a);
  assert.deepEqual(dict.find("a"), [ "a", a ]);
  assert.deepEqual(Array.from(dict.begin()), [ [ "a", a ] ]);
});

test("GetKey gives the keys in insertion order from a cache that AssignSubscript and clear drop", () =>
{
  const dict = BeClasses.CreateInstance("Dict");
  for (const key of [ "x", "y", "z" ]) dict.AssignSubscript(key, transform(0));

  assert.equal(dict._iteratorsValid, false);
  assert.deepEqual([ 0, 1, 2, 3 ].map(i => dict.GetKey(i)), [ "x", "y", "z", null ]);
  assert.equal(dict._iteratorsValid, true);
  assert.equal(dict._iterators.length, 3);

  // insert leaves the cache, so GetKey does not see the new key until something drops it.
  dict.insert([ "w", transform(0) ]);
  assert.equal(dict.GetLength(), 4);
  assert.equal(dict.GetKey(3), null);

  // Replacing a value keeps its place; removing and adding again moves it to the end.
  dict.AssignSubscript("x", transform(5));
  assert.equal(dict._iteratorsValid, false);
  assert.equal(dict._iterators.length, 0);
  assert.deepEqual([ 0, 1, 2, 3 ].map(i => dict.GetKey(i)), [ "x", "y", "z", "w" ]);
  dict.AssignSubscript("y", null);
  dict.AssignSubscript("y", transform(0));
  assert.deepEqual([ 0, 1, 2, 3 ].map(i => dict.GetKey(i)), [ "x", "z", "w", "y" ]);

  dict.clear();
  assert.equal(dict.GetLength(), 0);
  assert.equal(dict._iteratorsValid, false);
  assert.equal(dict.GetKey(0), null);
});

test("Destruct runs ~BlueDict, which clears", () =>
{
  const dict = BeClasses.CreateInstance("Dict");
  dict.AssignSubscript("a", transform(1));
  dict.GetKey(0);
  assert.equal(dict.Destruct(), true);
  assert.equal(dict.GetLength(), 0);
  assert.equal(dict._iteratorsValid, false);
});

test("AssignTo gives the destination a copy of every object, through Blue's copier", () =>
{
  const shared = transform(1);
  const source = BeClasses.CreateInstance("Dict");
  source.AssignSubscript("a", shared);
  source.AssignSubscript("b", transform(2));
  source.AssignSubscript("c", shared);

  const copy = BeClasses.CopyTo(source, null);
  assert.equal(copy.constructor, BlueDict);
  assert.notEqual(copy, source);
  assert.deepEqual(copy.PyKeys(), [ "a", "b", "c" ]);
  assert.notEqual(copy.Subscript("a"), shared);
  assert.deepEqual(copy.PyValues().map(value => value.visibilityThreshold), [ 1, 2, 1 ]);
  // One copy keeps the topology: an object under two names is copied once (Copier.cpp:72-94).
  assert.equal(copy.Subscript("c"), copy.Subscript("a"));

  // Straight through ICopierCustomAssignment: the destination's own entries go first.
  const dest = BeClasses.CreateInstance("Dict");
  dest.AssignSubscript("old", transform(9));
  dest.GetKey(0);
  assert.equal(source.AssignTo(dest, BeClasses.CreateInstance("Copier")), true);
  assert.deepEqual(dest.PyKeys(), [ "a", "b", "c" ]);
  assert.equal(dest.Subscript("old"), null);
});

test("The Python methods take and give plain JavaScript values", () =>
{
  const dict = BeClasses.CreateInstance("Dict");
  const a = transform(1);
  const b = transform(2);
  dict.AssignSubscript("a", a);
  dict.AssignSubscript("b", b);

  assert.deepEqual(dict.PyKeys(), [ "a", "b" ]);
  assert.deepEqual(dict.PyValues(), [ a, b ]);
  assert.deepEqual(dict.PyItems(), [ [ "a", a ], [ "b", b ] ]);
  assert.deepEqual(Array.from(dict.PyIterKeys()), [ "a", "b" ]);

  assert.equal(dict.PyGet("a"), a);
  assert.equal(dict.PyGet("a", 5), a);
  assert.equal(dict.PyGet("missing"), null);
  assert.equal(dict.PyGet("missing", 5), 5);
  assert.throws(() => dict.PyGet(1), TypeError);
  assert.throws(() => dict.PyGet("a\0b"), RangeError);

  assert.equal(dict.PyClear(), null);
  assert.equal(dict.GetLength(), 0);
  assert.deepEqual(dict.PyItems(), []);
  assert.deepEqual(Array.from(dict.PyIterKeys()), []);
});
