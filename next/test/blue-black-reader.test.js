// The fresh Blue readers and writers, step 4: BlackReader, reading Black bytes into real Carbon classes of the library.
// The bytes come from the library's BlackWriter, or are built by hand where a case needs exact bytes; the library's own
// BlackReader reads the same bytes as a second opinion.
import assert from "node:assert/strict";
import test, { before, after } from "node:test";
import { BlackReader } from "../blue/BlackReader.js";
import { BlueStructureList } from "../blue/BlueStructureList.js";
import "../blue/MemStream.js";
import "../blue/BlueDict.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import "../../npm/dist/blue/exposure/BlueClasses.js";
import { IRootReader } from "../../npm/dist/blue/format/IRootReader.js";
import { IBlueObjectBuilder } from "../../npm/dist/blue/interfaces/IBlueObjectBuilder.js";
import { ICacheable } from "../../npm/dist/blue/interfaces/ICacheable.js";
import { blue } from "../../npm/dist/blue/blue.js";
import { CjsBlueResFileSystemCallback } from "../../npm/dist/blue/io/CjsBlueResFileSystemCallback.js";
import "../../npm/dist/blue/services/BlueObjectProxy.js";
import "../../npm/dist/blue/formats/black/BlackReader.js";
import "../../npm/dist/blue/formats/black/BlackWriter.js";
import "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
import "../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import "../../npm/dist/trinity/curves/TriCurveSet.js";
import "../../npm/dist/trinity/curves/curve/Tr2CurveScalar.js";
import "../../npm/dist/trinity/curves/curve/Tr2CurveVector3.js";
import "../../npm/dist/trinity/curves/curve/Tr2DistanceTracker.js";
import "../../npm/dist/trinity/curves/curve/TriColorSequencer.js";
import "../../npm/dist/trinity/core/animation/TriRigidOrientation.js";
import "../../npm/dist/trinity/eve/locator/EveLocatorSets.js";
import "../../npm/dist/trinity/shader/Tr2Effect.js";
import { Tr2CurveScalarKey } from "../../npm/dist/trinity/curves/key/Tr2CurveScalarKey.js";
import { ClassInfoCompile } from "../../npm/dist/global/blueexposure/ClassInfoCompile.js";
import { BLUELISTEVENT } from "../../npm/dist/global/consts/blue.js";
import "../../npm/dist/sof/shared/EveSOFDataDecalIndexBuffer.js";
// The interiors' Trinity classes are the character layer's.
import "../../npm/dist/trinity/index.js";
import "../../npm/dist/character/index.js";
// Client files come through tools-core's service, never committed; the test that reads them skips without it.
import { clientResources } from "../../test/support/clientResources.js";

const resources = await clientResources();

/** The library's BlackReader registration, kept to make a second opinion and to restore it. */
const library = BeClasses.GetClassRegistration("BlackReader");

before(() =>
{
  BeClasses.UnregisterClasses([ { name: "BlackReader" } ]);
  BeClasses.RegisterClasses([ { name: "BlackReader", type: BlackReader } ]);
});

after(() =>
{
  BeClasses.UnregisterClasses([ { name: "BlackReader" } ]);
  BeClasses.RegisterClasses([ library ]);
});

/** A fresh reader, through Blue's class factory. */
function freshReader()
{
  return BeClasses.CreateInstance("BlackReader");
}

/** The library's reader, through its registration's factory. */
function libraryReader()
{
  return library.createFn();
}

/** An object written by the library's BlackWriter, as a file's bytes. */
function write(root)
{
  const writer = BeClasses.CreateInstance("BlackWriter");
  const stream = BeClasses.CreateInstance("MemStream");
  writer.WriteObjectToStream(root, stream);
  const bytes = stream.LockData(0).slice(0, stream.GetSize());
  stream.UnlockData();
  return bytes;
}

/** A tree of Carbon classes with lists, floats, vectors, booleans, narrow and wide strings, a double, a structure list
 * and shared references. */
function buildTree()
{
  const root = BeClasses.CreateInstance("EveTransform");
  root.name = "rööt";
  root.visibilityThreshold = 2.5;
  root.hideOnLowQuality = true;
  root.display = false;
  root.translation.set([ 1, 2, 3 ]);
  root.rotation.set([ 0, 0, 0.6, 0.8 ]);
  root.scaling.set([ 2, 4, 8 ]);
  root.overrideBoundsMin.set([ -1, -2, -3 ]);

  // A shared reference: one mesh in two members.
  const mesh = BeClasses.CreateInstance("Tr2Mesh");
  root.mesh = mesh;
  root.meshLod = mesh;

  for (const name of [ "a", "b" ])
  {
    const child = BeClasses.CreateInstance("EveTransform");
    child.name = name;
    root.children.Append(child);
  }

  const curveSet = BeClasses.CreateInstance("TriCurveSet");
  curveSet.name = "set";

  const curve = BeClasses.CreateInstance("Tr2CurveScalar");
  curve.name = "curve";
  for (const [ time, value, id ] of [ [ 0, 1, 1 ], [ 1.5, -2.25, 2 ], [ 3, 4, 3 ] ])
  {
    const key = BeClasses.CreateInstance("Tr2CurveScalarKey");
    key.time = time;
    key.value = value;
    key.leftTangent = 0.5;
    key.rightTangent = -0.5;
    key.id = id;
    curve.keys.Append(key);
  }

  // A second shared reference, through a NOTIFY member of an INotify class.
  const vector = BeClasses.CreateInstance("Tr2CurveVector3");
  vector.name = "vector";
  const tracker = BeClasses.CreateInstance("Tr2DistanceTracker");
  tracker.name = "tracker, wide";
  tracker.sourceObject = vector;
  tracker.signedDistance = true;

  const orientation = BeClasses.CreateInstance("TriRigidOrientation");
  orientation.name = "wïde ñame";
  orientation.start = 1.0000000001;
  orientation.drag = 0.75;

  // An int64.
  const sequencer = BeClasses.CreateInstance("TriColorSequencer");
  sequencer.start = 2 ** 40 + 1;

  curveSet.curves.Append(curve);
  curveSet.curves.Append(vector);
  curveSet.curves.Append(tracker);
  curveSet.curves.Append(orientation);
  curveSet.curves.Append(sequencer);
  root.curveSets.Append(curveSet);
  return root;
}

// Black bytes built by hand, little-endian.
const u16 = value => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, value, true); return Array.from(b); };
const i32 = value => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, value, true); return Array.from(b); };
const u32 = value => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, value, true); return Array.from(b); };
const f32 = value => { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, value, true); return Array.from(b); };

/** A Black file: the header, the string tables, then the data. */
function blackFile(strings, wstrings, data, version = 1)
{
  const table = [ ...u16(strings.length) ];
  for (const s of strings) table.push(...new TextEncoder().encode(s), 0);
  const wtable = [ ...u16(wstrings.length) ];
  for (const s of wstrings)
  {
    for (let i = 0; i < s.length; i++) wtable.push(...u16(s.charCodeAt(i)));
    wtable.push(0, 0);
  }
  return new Uint8Array([ ...u32(0xb1acf11e), ...i32(version), ...u32(table.length), ...table, ...u32(wtable.length),
    ...wtable, ...data ]);
}

/** An object in a Black file: its reference index, its size, its class name's index, then its members. */
function blackObject(referenceIx, typeIndex, members)
{
  return [ ...i32(referenceIx), ...u32(2 + members.length), ...u16(typeIndex), ...members ];
}

/** An EveLocatorSets file whose two locators are `recordSize` bytes each, cut from Locator's 48. */
function locatorFile(recordSize)
{
  const records = [
    [ ...[ 1, 2, 3 ].flatMap(f32), ...[ 0, 0, 0, 1 ].flatMap(f32), ...[ 1, 1, 1 ].flatMap(f32), ...i32(5), ...u32(9) ],
    [ ...[ 4, 5, 6 ].flatMap(f32), ...[ 0, 1, 0, 0 ].flatMap(f32), ...[ 2, 2, 2 ].flatMap(f32), ...i32(7), ...u32(9) ]
  ].flatMap(record => record.slice(0, recordSize));
  // 0 EveLocatorSets, 1 name, 2 locators, 3 the set's name
  return blackFile([ "EveLocatorSets", "name", "locators", "sets" ], [],
    blackObject(1, 0, [ ...u16(1), ...u16(3), ...u16(2), ...i32(2), ...u16(recordSize), ...records ]));
}

/** The bytes with one string of the string table replaced by another of the same length. */
function renameString(bytes, from, to)
{
  const out = bytes.slice();
  const needle = new TextEncoder().encode(from + "\0");
  for (let i = 0; i < out.length; i++)
  {
    if (needle.every((b, j) => out[i + j] === b))
    {
      out.set(new TextEncoder().encode(to), i);
      return out;
    }
  }
  throw new Error("no string " + from);
}

test("BlackReader reads the library's Black bytes into Carbon classes, and they write back to the same bytes", () =>
{
  const bytes = write(buildTree());
  const reader = freshReader();
  const root = reader.ReadFromStream(bytes);

  assert.equal(reader.GetErrorMessage(), "");
  assert.equal(root.ClassType().classId, "EveTransform");
  assert.equal(root.name, "rööt");
  assert.equal(root.visibilityThreshold, 2.5);
  assert.equal(root.hideOnLowQuality, true);
  assert.equal(root.display, false);
  assert.deepEqual(Array.from(root.translation), [ 1, 2, 3 ]);
  assert.deepEqual(Array.from(root.rotation), [ 0, 0, Math.fround(0.6), Math.fround(0.8) ]);
  assert.deepEqual(Array.from(root.scaling), [ 2, 4, 8 ]);
  assert.deepEqual(Array.from(root.overrideBoundsMin), [ -1, -2, -3 ]);
  assert.equal(root.mesh.ClassType().classId, "Tr2Mesh");
  assert.equal(root.meshLod, root.mesh, "a shared reference reads as one object");
  assert.deepEqual(root.children.map(child => child.name), [ "a", "b" ]);

  const curveSet = root.curveSets[0];
  assert.equal(curveSet.name, "set");
  const [ curve, vector, tracker, orientation, sequencer ] = curveSet.curves;
  assert.equal(sequencer.start, 2 ** 40 + 1);
  assert.equal(curve.name, "curve");
  assert.deepEqual(Array.from(curve.keys, key => [ key.time, key.value, key.leftTangent, key.rightTangent, key.id ]), [
    [ 0, 1, 0.5, -0.5, 1 ], [ 1.5, -2.25, 0.5, -0.5, 2 ], [ 3, 4, 0.5, -0.5, 3 ]
  ]);
  assert.equal(tracker.name, "tracker, wide");
  assert.equal(tracker.signedDistance, true);
  assert.equal(tracker.sourceObject, vector, "a shared reference reads as one object");
  assert.equal(orientation.name, "wïde ñame");
  assert.equal(orientation.start, 1.0000000001);
  assert.equal(orientation.drag, 0.75);

  assert.deepEqual(write(root), bytes);
});

test("BlackReader keeps the file after ReadForCachingFromStream, and CreateObject builds its root from it each time", () =>
{
  const bytes = write(buildTree());
  const reader = freshReader();

  assert.equal(reader.ReadForCachingFromStream(bytes), true);
  const first = reader.CreateObject(0, null);
  const second = reader.CreateObjectWithYield(0, null);
  assert.notEqual(first, second);
  assert.deepEqual(write(first), bytes);
  assert.deepEqual(write(second), bytes);

  // The data and the string tables; Carbon adds sizeof( this ), a pointer (CE-272).
  assert.equal(reader.IsMemoryUsageKnown(), true);
  assert.equal(reader.GetMemoryUsage(), bytes.length - 20 + 8);
});

test("BlackReader gives a proxy itself as the builder of its object, and builds it when the proxy asks", () =>
{
  const proxied = BeClasses.CreateInstance("EveTransform");
  proxied.name = "proxied";
  const proxy = BeClasses.CreateInstance("BlueObjectProxy");
  proxy.SetObject(proxied);
  const bytes = write(proxy);

  const reader = freshReader();
  const read = reader.ReadFromStream(bytes);
  assert.equal(read.ClassType().classId, "BlueObjectProxy");
  assert.equal(read.builder, reader);
  assert.equal(read.objectMarker, 1);
  assert.equal(read.IsResident(), false);

  const object = read.GetObject();
  assert.equal(object.ClassType().classId, "EveTransform");
  assert.equal(object.name, "proxied");
  assert.notEqual(reader.CreateObject(1, read), object, "each CreateObject builds a new object");
});

test("BlackReader refuses a file without Black's header or version, and a broken string table", () =>
{
  const bytes = write(buildTree());
  const badMagic = bytes.slice();
  badMagic[0] ^= 1;
  const version2 = bytes.slice();
  version2[4] = 2;

  for (const file of [ badMagic, version2, new Uint8Array(3) ])
  {
    const reader = freshReader();
    assert.equal(reader.IsHeaderValid(file), false);
    assert.equal(reader.ReadFromStream(file), null);
    assert.equal(reader.GetErrorMessage(), "Invalid file");
    assert.throws(() => reader.CreateObjectFromStream(file), error => error.message === "Invalid file");
  }

  // A string table counting one string more than it holds.
  const tooMany = bytes.slice();
  new DataView(tooMany.buffer).setUint16(12, new DataView(bytes.buffer).getUint16(12, true) + 1, true);
  const reader = freshReader();
  assert.equal(reader.ReadFromStream(tooMany), null);
  assert.equal(reader.GetErrorMessage(), "String table is invalid");

  // A string table one byte short: its last string is unterminated, which Carbon accepts (BlackReader.cpp:706-720),
  // and the wide table's size is then read one byte early.
  const shortTable = bytes.slice();
  new DataView(shortTable.buffer).setUint32(8, new DataView(bytes.buffer).getUint32(8, true) - 1, true);
  assert.equal(reader.ReadFromStream(shortTable), null);
  assert.equal(reader.GetErrorMessage(), "Wide string table is invalid");

  assert.deepEqual(reader._GetVersionsSupported(), [ 1 ]);
});

test("BlackReader fails a file naming a member the class does not persist, as Carbon's HandleAttribute throws", () =>
{
  const bytes = renameString(write(buildTree()), "hideOnLowQuality", "hideOnLowQualitX");
  const reader = freshReader();
  assert.equal(reader.ReadFromStream(bytes), null);
  assert.equal(reader.GetErrorMessage(), "Invalid attribute: hideOnLowQualitX");
});

test("BlackReader reads a null root as null, with no error, and an unknown class as an error", () =>
{
  const nullRoot = blackFile([], [], i32(0));
  const reader = freshReader();
  assert.equal(reader.ReadFromStream(nullRoot), null);
  assert.equal(reader.GetErrorMessage(), "");
  assert.equal(reader.CreateObjectFromStream(nullRoot), null);

  const unknown = blackFile([ "NoSuchClass" ], [], blackObject(1, 0, []));
  assert.equal(reader.ReadFromStream(unknown), null);
  assert.equal(reader.GetErrorMessage(), "Failed to create an instance of NoSuchClass");
});

test("BlackReader reads short locator records, as Carbon wrote them before partTag (registered), and no other size", () =>
{
  const constructed = BeClasses.CreateInstance("Locator");

  const full = freshReader().ReadFromStream(locatorFile(48));
  assert.equal(full.name, "sets");
  assert.deepEqual(Array.from(full.locators, l => [ Array.from(l.position), Array.from(l.direction), l.boneIndex, l.partTag ]), [
    [ [ 1, 2, 3 ], [ 0, 0, 0, 1 ], 5, 9 ], [ [ 4, 5, 6 ], [ 0, 1, 0, 0 ], 7, 9 ]
  ]);

  // 44 bytes: build 3503375's locators, before trinity a9a60056 appended partTag.
  const short = freshReader().ReadFromStream(locatorFile(44));
  assert.deepEqual(Array.from(short.locators, l => [ Array.from(l.position), Array.from(l.scale), l.boneIndex, l.partTag ]), [
    [ [ 1, 2, 3 ], [ 1, 1, 1 ], 5, constructed.partTag ], [ [ 4, 5, 6 ], [ 2, 2, 2 ], 7, constructed.partTag ]
  ]);

  // 40 bytes also ends on a member (scale).
  const shorter = freshReader().ReadFromStream(locatorFile(40));
  assert.deepEqual(Array.from(shorter.locators, l => [ l.boneIndex, l.partTag ]), [
    [ constructed.boneIndex, constructed.partTag ], [ constructed.boneIndex, constructed.partTag ]
  ]);

  for (const size of [ 46, 52 ])
  {
    const reader = freshReader();
    assert.equal(reader.ReadFromStream(locatorFile(size)), null);
    assert.equal(reader.GetErrorMessage(), "locators: Structure is not compatible with data in file");
  }
});

test("BlackReader stores each structure record member through its layout field's BlueVariable", () =>
{
  const fields = ClassInfoCompile.structureLayout("Locator").fields;
  const calls = [];
  // The variables are shared by every row of their type; each records only the layout's fields, then forwards. Black
  // stores in the native form, so each variable's ConvertFromCarbon is patched, and put back after.
  const originals = new Map(fields.map(field => [ field.variable, field.variable.ConvertFromCarbon ]));
  for (const [ variable, original ] of originals)
  {
    variable.ConvertFromCarbon = function(entry, holder, key, value)
    {
      if (fields.includes(entry)) calls.push([ entry.name, key, Array.isArray(value) ? value.length : value ]);
      return original.call(this, entry, holder, key, value);
    };
  }
  try
  {
    freshReader().ReadFromStream(locatorFile(44));
  }
  finally
  {
    for (const [ variable, original ] of originals) variable.ConvertFromCarbon = original;
  }
  // Two records of four members each: partTag is past the 44-byte record, so it is not stored.
  assert.deepEqual(calls.slice(0, 4), [
    [ "position", "position", 3 ], [ "direction", "direction", 4 ],
    [ "scale", "scale", 3 ], [ "boneIndex", "boneIndex", 5 ]
  ]);
  assert.equal(calls.length, 8);
});

test("BlackReader reads a non-finite float in a structure record as 0 (registered)", () =>
{
  const file = locatorFile(48);
  // The first locator's position.y, after the header, the tables and the object's head and members up to its records.
  const at = file.length - 2 * 48 + 4;
  new DataView(file.buffer).setFloat32(at, NaN, true);
  const read = freshReader().ReadFromStream(file);
  assert.deepEqual(Array.from(read.locators[0].position), [ 1, 0, 3 ]);
});

test("BlackReader patches the shared strings of a structure list from the string table", () =>
{
  const effect = BeClasses.CreateInstance("Tr2Effect");
  effect.name = "effect";
  for (const [ name, value ] of [ [ "Color", [ 1, 0.5, 0.25, 1 ] ], [ "Glow", [ 2, 0, 0, 0 ] ] ])
  {
    const parameter = BeClasses.CreateInstance("Tr2ConstantEffectParameter");
    parameter.name = name;
    parameter.value.set(value);
    effect.constParameters.Append(parameter);
  }
  const bytes = write(effect);

  const reader = freshReader();
  reader.SetDoInitialize(false);
  const read = reader.ReadFromStream(bytes);
  assert.deepEqual(Array.from(read.constParameters, p => [ p.name, Array.from(p.value) ]), [
    [ "Color", [ 1, 0.5, 0.25, 1 ] ], [ "Glow", [ 2, 0, 0, 0 ] ]
  ]);
  assert.deepEqual(write(read), bytes);
});

test("BlackReader reads a structure list through IBlueStructureList alone: the fresh BlueStructureList too", () =>
{
  const curve = BeClasses.CreateInstance("Tr2CurveScalar");
  curve.name = "curve";
  for (const [ time, value ] of [ [ 0, 1 ], [ 2, 3 ] ])
  {
    const key = BeClasses.CreateInstance("Tr2CurveScalarKey");
    key.time = time;
    key.value = value;
    curve.keys.Append(key);
  }
  const bytes = write(curve);

  // The owner's list is the library's; an embedded read (ReadIRoot) into an owner given the fresh list reaches it.
  const reader = freshReader();
  assert.equal(reader.ReadForCachingFromStream(bytes), true);
  const owner = BeClasses.CreateInstance("Tr2CurveScalar");
  const keys = new BlueStructureList(Tr2CurveScalarKey);
  owner.keys = keys;
  reader._curData = 4;
  reader._ReadIRoot(owner);
  assert.equal(owner.name, "curve");
  assert.equal(owner.keys, keys);
  assert.deepEqual(Array.from(owner.keys, key => [ key.time, key.value, key.interpolation ]),
    Array.from(curve.keys, key => [ key.time, key.value, key.interpolation ]));
});

test("BlackReader reads a wrapped math member as its wrapper's record, which readWrapped puts in place (TriMatrix)", () =>
{
  const placeable = BeClasses.CreateInstance("Tr2InteriorPlaceable");
  placeable.name = "placeable";
  // Elements equal to the identity's are left out of the TriMatrix record the writer writes, and keep their value.
  placeable.transform.set([ 0.5, 0, -2, 0, 0, 1, 0, 0, 3.25, 0, 0.5, 0, 10, -20, 30.5, 1 ]);
  const bytes = write(placeable);

  const reader = freshReader();
  reader.SetDoInitialize(false);
  const read = reader.ReadFromStream(bytes);
  assert.equal(reader.GetErrorMessage(), "");
  assert.deepEqual(Array.from(read.transform), [ 0.5, 0, -2, 0, 0, 1, 0, 0, 3.25, 0, 0.5, 0, 10, -20, 30.5, 1 ]);
  assert.deepEqual(write(read), bytes);

  const second = libraryReader();
  second.SetDoInitialize(false);
  assert.deepEqual(write(second.ReadFromStream(bytes)), bytes);

  // A member the wrapper does not persist fails the read, named under the wrapped member, as HandleAttribute nests.
  const unknown = freshReader();
  unknown.SetDoInitialize(false);
  assert.equal(unknown.ReadFromStream(renameString(bytes, "_41", "_49")), null);
  assert.equal(unknown.GetErrorMessage(), "transform: Invalid attribute: _49");
});

test("BlackReader reads the client's interior planes, whose placeables hold a wrapped TriMatrix, as the library's does",
  { skip: resources.skip ?? false }, async () =>
{
  for (const path of [ "floor", "floor1", "floor2", "plane" ].map(name => `res:/graphics/interior/charactercreation/plane/${name}.black`))
  {
    const bytes = await resources.Read(path);
    const reader = freshReader();
    reader.SetDoInitialize(false);
    const root = reader.ReadFromStream(bytes);
    assert.notEqual(root, null, path + ": " + reader.GetErrorMessage());
    assert.ok(write(root).length > 0);

    const second = libraryReader();
    second.SetDoInitialize(false);
    assert.deepEqual(write(root), write(second.ReadFromStream(bytes)), path);
  }
});

test("BlackReader initializes objects only when doInitialize is set", () =>
{
  // EveTransform's Initialize moves meshLod to mesh when it has none.
  const root = BeClasses.CreateInstance("EveTransform");
  root.meshLod = BeClasses.CreateInstance("Tr2Mesh");
  const bytes = write(root);

  const initialized = freshReader().ReadFromStream(bytes);
  assert.equal(initialized.mesh.ClassType().classId, "Tr2Mesh");
  assert.equal(initialized.meshLod, null);

  const reader = freshReader();
  reader.SetDoInitialize(false);
  const plain = reader.ReadFromStream(bytes);
  assert.equal(plain.mesh, null);
  assert.equal(plain.meshLod.ClassType().classId, "Tr2Mesh");
});

test("BlackReader.CreateObjectFromFile reads the file Blue's paths supply", async () =>
{
  const bytes = write(buildTree());
  const fileSystem = new CjsBlueResFileSystemCallback(path => path === "res:/next/tree.black" ? bytes : null);
  blue.paths.RegisterFileSystem(fileSystem);
  try
  {
    const reader = freshReader();
    const root = await reader.CreateObjectFromFile("res:/next/tree.black");
    assert.equal(root.name, "rööt");
    assert.equal(reader._filename, "res:/next/tree.black");
    await assert.rejects(reader.CreateObjectFromFile("res:/next/none.black"),
      error => error.message === "Couldn't open file res:/next/none.black");
  }
  finally
  {
    blue.paths.UnregisterFileSystem(fileSystem);
  }
});

test("BlackReader answers its interfaces as BlackReader_Blue.cpp maps them", () =>
{
  const reader = freshReader();
  assert.equal(reader.ClassType().classId, "BlackReader");
  for (const Interface of [ BlackReader, IRootReader, IBlueObjectBuilder, ICacheable ])
  {
    assert.equal(reader.QueryInterface(Interface), reader);
  }
});

test("BlackReader.ReadDict reads a count, then each entry's name and object, and leaves a null entry out", () =>
{
  // BlackReader.cpp:513-533, into Carbon's Dict. "b" is null; "c" is the object of "a", by its reference index.
  // 0 a, 1 b, 2 c, 3 EveTransform, 4 name, 5 first
  const file = blackFile([ "a", "b", "c", "EveTransform", "name", "first" ], [], [
    ...i32(3),
    ...u16(0), ...blackObject(1, 3, [ ...u16(4), ...u16(5) ]),
    ...u16(1), ...i32(0),
    ...u16(2), ...i32(1)
  ]);
  const reader = freshReader();
  assert.equal(reader.ReadForCachingFromStream(file), true);
  const dict = BeClasses.CreateInstance("Dict");
  reader._ReadDict(dict);

  assert.equal(reader._curData, reader._dataSize);
  assert.equal(dict.GetLength(), 2);
  assert.equal(dict.Subscript("a").name, "first");
  assert.equal(dict.Subscript("c"), dict.Subscript("a"));
  assert.equal(dict.Subscript("b"), null);
});

test("BlackReader reads a dictionary member of a class, Tr2MaterialParameterStore's parameters", {
  todo: "the library's Tr2MaterialParameterStore.parameters is a Map, where Carbon's is a BlueDict " +
    "(Tr2MaterialParameterStore.h:55): HandlePropertyIRoot's casts (IRootReader.cpp:161-188) all fail, so ReadDict " +
    "is not reached and ReadIRoot throws a TypeError on the Map"
}, () =>
{
  // 0 Tr2MaterialParameterStore, 1 parameters, 2 Glow, 3 Tr2FloatParameter, 4 name, 5 value
  const file = blackFile([ "Tr2MaterialParameterStore", "parameters", "Glow", "Tr2FloatParameter", "name", "value" ], [],
    blackObject(1, 0, [ ...u16(1), ...i32(1),
      ...u16(2), ...blackObject(2, 3, [ ...u16(4), ...u16(2), ...u16(5), ...f32(2.5) ]) ]));
  const reader = freshReader();
  reader.SetDoInitialize(false);
  const store = reader.ReadFromStream(file);
  assert.equal(reader.GetErrorMessage(), "");
  const parameter = store.FindParameter("Glow");
  assert.equal(parameter.ClassType().classId, "Tr2FloatParameter");
  assert.equal(parameter.value, 2.5);
});

test("BlackReader hands a binary block to the object's ICustomPersist, and reads on from its end", () =>
{
  // BlackReader.cpp:600-614, from IRootReader.cpp:78-89: the block's size, then its bytes, which
  // EveSOFDataDecalIndexBuffer keeps as uint32 indices (EveSOFData.cpp:973-984).
  // 0 EveSOFDataDecalIndexBuffer, 1 indexBuffer
  const file = blackFile([ "EveSOFDataDecalIndexBuffer", "indexBuffer" ], [],
    blackObject(1, 0, [ ...u16(1), ...i32(12), ...u32(3), ...u32(1), ...u32(0x10002) ]));
  const reader = freshReader();
  const read = reader.ReadFromStream(file);
  assert.equal(reader.GetErrorMessage(), "");
  assert.deepEqual(read.GetIndices(), [ 3, 1, 0x10002 ]);
  assert.equal(reader._curData, reader._dataSize);
});

test("BlackReader fails a string index past its table: a class name, a member name, a narrow and a wide value", () =>
{
  // BlackReader.cpp:449-481. HandleAttribute names the member for a value's (IRootReader.cpp:106-112).
  const reader = freshReader();
  const wide = reader.ReadFromStream(blackFile([ "TriVectorSequencer", "name" ], [ "seq" ], blackObject(1, 0, [ ...u16(1), ...u16(0) ])));
  assert.equal(wide.name, "seq");

  for (const [ file, message ] of [
    [ blackFile([ "EveTransform" ], [], blackObject(1, 1, [])), "Invalid string index" ],
    [ blackFile([ "EveTransform" ], [], blackObject(1, 0, [ ...u16(1) ])), "Invalid string index" ],
    [ blackFile([ "EveTransform", "name" ], [], blackObject(1, 0, [ ...u16(1), ...u16(2) ])), "name: Invalid string index" ],
    [ blackFile([ "TriVectorSequencer", "name" ], [ "seq" ], blackObject(1, 0, [ ...u16(1), ...u16(1) ])), "name: Invalid string index" ]
  ])
  {
    assert.equal(reader.ReadFromStream(file), null);
    assert.equal(reader.GetErrorMessage(), message);
  }
});

test("BlackReader fails a value that runs past the data: Reading out of bounds", () =>
{
  // BlackReader.cpp:142-150: a reference index of 2 bytes, then a float member of 2, named by HandleAttribute.
  const reader = freshReader();
  assert.equal(reader.ReadFromStream(blackFile([], [], [ 1, 0 ])), null);
  assert.equal(reader.GetErrorMessage(), "Reading out of bounds");

  // 0 EveTransform, 1 visibilityThreshold
  assert.equal(reader.ReadFromStream(blackFile([ "EveTransform", "visibilityThreshold" ], [],
    blackObject(1, 0, [ ...u16(1), 0, 0 ]))), null);
  assert.equal(reader.GetErrorMessage(), "visibilityThreshold: Reading out of bounds");
});

test("BlackReader fails a proxy that holds a member other than its object, and reads an empty one", () =>
{
  // BlackReader.cpp:358-389: a proxy's record holds "object", or nothing.
  const reader = freshReader();
  assert.equal(reader.ReadFromStream(blackFile([ "BlueObjectProxy", "name" ], [], blackObject(1, 0, [ ...u16(1) ]))), null);
  assert.equal(reader.GetErrorMessage(), "Invalid property: name");

  const empty = reader.ReadFromStream(blackFile([ "BlueObjectProxy" ], [], blackObject(1, 0, [])));
  assert.equal(reader.GetErrorMessage(), "");
  assert.equal(empty.ClassType().classId, "BlueObjectProxy");
  assert.equal(empty.builder, null);
});

test("BlackReader fills a list without telling its observer, then tells it once: LOADFINISHED", () =>
{
  // BlackReader.cpp:483-511. Tr2Mesh observes its area lists (Tr2MeshBase.cpp:31-42); the null entry is left out.
  // 0 Tr2Mesh, 1 opaqueAreas, 2 Tr2MeshArea, 3 name, 4 a, 5 b
  const file = blackFile([ "Tr2Mesh", "opaqueAreas", "Tr2MeshArea", "name", "a", "b" ], [],
    blackObject(1, 0, [ ...u16(1), ...i32(3),
      ...blackObject(2, 2, [ ...u16(3), ...u16(4) ]), ...i32(0), ...blackObject(3, 2, [ ...u16(3), ...u16(5) ]) ]));

  // Each notification, with the observer and the list's size then.
  let owner = BeClasses.GetClassRegistration("Tr2Mesh").type.prototype;
  while (!Object.hasOwn(owner, "OnListModified")) owner = Object.getPrototypeOf(owner);
  const original = owner.OnListModified;
  const calls = [];
  owner.OnListModified = function(event, key, key2, value, list)
  {
    calls.push([ this, event, key, key2, value, list, list.GetSize() ]);
    return original.call(this, event, key, key2, value, list);
  };
  try
  {
    const reader = freshReader();
    reader.SetDoInitialize(false);
    const mesh = reader.ReadFromStream(file);
    assert.deepEqual(Array.from(mesh.opaqueAreas, area => area.name), [ "a", "b" ]);
    assert.deepEqual(calls.map(([ self, event, key, key2, value, list, size ]) =>
      [ self === mesh, event, key, key2, value, list === mesh.opaqueAreas, size ]),
    [ [ true, BLUELISTEVENT.BELIST_LOADFINISHED, 0, 0, null, true, 2 ] ]);
    const info = {};
    mesh.opaqueAreas.GetInfo(info);
    assert.equal(info.notify, mesh);

    // Into a mesh whose list holds an area: Remove( -1 ) runs before SetNotify( NULL ), so the mesh is told of it.
    const existing = BeClasses.CreateInstance("Tr2Mesh");
    existing.opaqueAreas.Append(BeClasses.CreateInstance("Tr2MeshArea"));
    calls.length = 0;
    const embedded = freshReader();
    embedded.SetDoInitialize(false);
    assert.equal(embedded.ReadForCachingFromStream(file), true);
    embedded._curData = 4;
    embedded._ReadIRoot(existing);
    assert.deepEqual(calls.map(([ , event, , , , , size ]) => [ event, size ]), [
      [ BLUELISTEVENT.BELIST_UNLOADSTART, 1 ], [ BLUELISTEVENT.BELIST_LOADFINISHED, 2 ]
    ]);
  }
  finally
  {
    owner.OnListModified = original;
  }
});

test("BlackReader and the library's BlackReader read the same bytes to the same objects and the same failures, case by case", () =>
{
  const differences = [];

  // The tree: both write back to the original bytes.
  const tree = write(buildTree());
  assert.deepEqual(write(freshReader().ReadFromStream(tree)), tree);
  assert.deepEqual(write(libraryReader().ReadFromStream(tree)), tree);

  // Short records: both read them, to the same objects.
  for (const size of [ 48, 44, 40 ])
  {
    const file = locatorFile(size);
    assert.deepEqual(write(freshReader().ReadFromStream(file)), write(libraryReader().ReadFromStream(file)));
  }

  // Cases where they may differ: each outcome, compared.
  const cases = {
    "unknown member": renameString(tree, "hideOnLowQuality", "hideOnLowQualitX"),
    "record of 46 bytes": locatorFile(46),
    "null root": blackFile([], [], i32(0)),
    "unknown class": blackFile([ "NoSuchClass" ], [], blackObject(1, 0, [])),
    "bad magic": blackFile([], [], i32(0), 1).map((b, i) => i === 0 ? b ^ 1 : b)
  };
  for (const [ name, file ] of Object.entries(cases))
  {
    const outcome = reader =>
    {
      try
      {
        const root = reader.ReadFromStream(file);
        return { root: root === null ? null : Array.from(write(root)), error: reader.GetErrorMessage() };
      }
      catch (error)
      {
        return { threw: error.message };
      }
    };
    const fresh = outcome(freshReader());
    const lib = outcome(libraryReader());
    if (JSON.stringify(fresh) !== JSON.stringify(lib))
    {
      differences.push({ name, fresh, library: lib });
    }
  }

  assert.deepEqual(differences, []);
});
