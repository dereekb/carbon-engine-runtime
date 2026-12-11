// Bounded synthetic selections from next/test/blue-black-reader.test.js; case bodies unchanged.
import assert from "node:assert/strict";
import test from "node:test";
import "../../npm/dist/blue/index.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import { IRootReader } from "../../npm/dist/blue/format/IRootReader.js";
import { IBlueObjectBuilder } from "../../npm/dist/blue/interfaces/IBlueObjectBuilder.js";
import { ICacheable } from "../../npm/dist/blue/interfaces/ICacheable.js";
import { BeObjectMetadata } from "../../npm/dist/blue/services/BlueObjectMetadata.js";
import { EveTransform } from "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
import "../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import "../../npm/dist/trinity/curves/curve/Tr2CurveScalar.js";
import "../../npm/dist/trinity/curves/curve/TriVectorSequencer.js";
import "../../npm/dist/trinity/eve/locator/EveLocatorSets.js";
import "../../npm/dist/sof/shared/EveSOFDataDecalIndexBuffer.js";
import "../../npm/dist/blue/services/BlueObjectProxy.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";
const utf8 = new TextEncoder();
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";
const u16 = value =>
{
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, value, true);
  return Array.from(b);
};

const i32 = value =>
{
  const b = new Uint8Array(4);
  new DataView(b.buffer).setInt32(0, value, true);
  return Array.from(b);
};

const u32 = value =>
{
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, value, true);
  return Array.from(b);
};

const f32 = value =>
{
  const b = new Uint8Array(4);
  new DataView(b.buffer).setFloat32(0, value, true);
  return Array.from(b);
};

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

function blackObject(referenceIx, typeIndex, members)
{
  return [ ...i32(referenceIx), ...u32(2 + members.length), ...u16(typeIndex), ...members ];
}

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

function freshReader()
{
    return BeClasses.CreateInstance("BlackReader");
}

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

test("BlackReader answers its interfaces as BlackReader_Blue.cpp maps them", () =>
{
  const reader = freshReader();
  assert.equal(reader.ClassType().classId, "BlackReader");
  for (const Interface of [ BlackReader, IRootReader, IBlueObjectBuilder, ICacheable ])
  {
    assert.equal(reader.QueryInterface(Interface), reader);
  }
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
