// The fresh Blue readers and writers, step 2: BlueStructureList, over a real item class of the library
// (Tr2CurveQuaternionKey) and its owner (Tr2CurveQuaternion), whose own list is the library's.
import assert from "node:assert/strict";
import test from "node:test";
import { BlueStructureList } from "../blue/BlueStructureList.js";
import { install } from "../blue/install.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
import { IBlueStructureList } from "../../npm/dist/blue/exposure/IBlueStructureList.js";
import { IBlueStructureListNotify } from "../../npm/dist/blue/exposure/IBlueStructureListNotify.js";
import { ICopierCustomAssignment } from "../../npm/dist/blue/exposure/ICopierCustomAssignment.js";
import { BlueStructureDefinition } from "../../npm/dist/global/blueexposure/BlueStructureDefinition.js";
import { BlueStructureDataType } from "../../npm/dist/global/consts/blue.js";
import { Tr2CurveQuaternionKey } from "../../npm/dist/trinity/curves/key/Tr2CurveQuaternionKey.js";
import "../../npm/dist/trinity/curves/curve/Tr2CurveQuaternion.js";
import "../../npm/dist/trinity/curves/key/Tr2CurveScalarKey.js";
import "../../npm/dist/trinity/controllers/timeline/Tr2TimelineEntry.js";
import "../../npm/dist/trinity/core/device/Tr2UpscalingTechniqueInfo.js";
import "../../npm/dist/trinity/eve/attachment/banner/EveBannerItem.js";
import "../../npm/dist/trinity/shader/parameter/Tr2ConstantEffectParameter.js";

const BEQI_SILENT = BlueClasses.BLUEQIOPT.BEQI_SILENT;
const Event = IBlueStructureListNotify.Event;
const notConverted = error => error instanceof TypeError && error.message === "value can not be converted to structure";
const outOfRange = error => error instanceof TypeError && error.message === "value out of range for structure element";

/** A list of the item class registered under the name. */
function listOf(name)
{
  return new BlueStructureList(BeClasses.GetClassRegistration(name).type);
}

/** An item's members for Python, as Carbon's StructurePyObject gives them. */
function pyItem(list, ix)
{
  return BlueStructureList.blueStructureList_StructurePyObject(list, list.GetAt(ix));
}

/** A key with these members. */
function makeKey(time, value, id, interpolation)
{
  const key = BeClasses.CreateInstance("Tr2CurveQuaternionKey");
  key.time = time;
  key.value.set(value);
  key.id = id;
  key.interpolation = interpolation;
  return key;
}

/** A key's members, as plain values. */
function members(key)
{
  return [ key.time, Array.from(key.value), key.id, key.interpolation ];
}

/** An observer that records what it is told. */
function recorder()
{
  const events = [];
  return { events, OnStructureListModified: (event, item, index, list) => events.push([ event, item, index, list ]) };
}

test("BlueStructureList takes its definition and size from the item class, as the owner's library list does", () =>
{
  const list = new BlueStructureList(Tr2CurveQuaternionKey);
  const owner = BeClasses.CreateInstance("Tr2CurveQuaternion");
  const shape = sd => sd.map(record => [ record.name, record.key, record.dataType, record.offset, record.chooser ]);

  assert.deepEqual(shape(list.GetStructureDefinition()), shape(owner.keys.GetStructureDefinition()));
  assert.deepEqual(shape(list.GetStructureDefinition()), [
    [ "time", "time", BlueStructureDataType.FLOAT32_1, 0, null ],
    [ "value", "value", BlueStructureDataType.FLOAT32_4, 4, null ],
    [ "id", "id", BlueStructureDataType.USHORT_1, 20, null ],
    [ "interpolation", "interpolation", BlueStructureDataType.USHORT_1, 22, null ]
  ]);
  assert.equal(list.GetMemberCount(), 4);
  assert.equal(list.GetStructureSize(), 24);
  assert.equal(list.GetStructureSize(), owner.keys.GetStructureSize());
  assert.equal(list.GetSize(), 0);
  assert.equal(list.empty(), true);
  assert.equal(list.GetDefaultValue(), null);

  // The record: Carbon's six MAP_METHOD lines (BlueStructureList.h:383-424), in order.
  assert.deepEqual(list.ClassType().pyMethodTable.map(method => [ method.name, method.key ]), [
    [ "clear", "PyClear" ], [ "append", "PyAppend" ], [ "insert", "PyInsert" ], [ "removeAt", "PyRemoveAt" ],
    [ "GetStructureDefinition", "PyGetStructureDefinition" ], [ "GetDefaultValue", "PyGetDefaultValue" ]
  ]);
});

test("BlueStructureList.Append and Insert copy the item by value and tell the observer with the caller's item", () =>
{
  const list = new BlueStructureList(Tr2CurveQuaternionKey);
  const notify = recorder();
  assert.equal(list.SetNotify(notify), null);

  const first = makeKey(0.5, [ 0, 0, 0, 1 ], 7, 2);
  assert.equal(list.Append(first), true);
  assert.notEqual(list.GetAt(0), first);
  assert.notEqual(list.GetAt(0).value, first.value);
  assert.deepEqual(members(list.GetAt(0)), [ 0.5, [ 0, 0, 0, 1 ], 7, 2 ]);

  // The copy keeps its members when the caller's item changes.
  first.time = 9;
  first.value[0] = 1;
  assert.deepEqual(members(list.GetAt(0)), [ 0.5, [ 0, 0, 0, 1 ], 7, 2 ]);

  const second = makeKey(0.25, [ 1, 0, 0, 0 ], 3, 1);
  assert.equal(list.Insert(0, second), true);
  assert.notEqual(list.GetAt(0), second);
  assert.deepEqual(members(list.GetAt(0)), [ 0.25, [ 1, 0, 0, 0 ], 3, 1 ]);
  assert.equal(list.size(), 2);

  assert.deepEqual(notify.events, [
    [ Event.BLUE_STRUCTURE_LIST_INSERTED, first, 0, list ],
    [ Event.BLUE_STRUCTURE_LIST_INSERTED, second, 0, list ]
  ]);
});

test("BlueStructureList.Remove, ItemChanged, Clear and clear tell the observer; Resize does not", () =>
{
  const list = new BlueStructureList(Tr2CurveQuaternionKey);
  list.Append(makeKey(1, [ 0, 0, 0, 1 ], 1, 0));
  list.Append(makeKey(2, [ 0, 0, 0, 1 ], 2, 0));
  const notify = recorder();
  list.SetNotify(notify);

  const stored = list.GetAt(0);
  assert.equal(list.Remove(0), true);
  assert.equal(list.GetSize(), 1);
  assert.equal(list.GetAt(0).time, 2);

  list.ItemChanged(0);
  list.Clear();
  assert.equal(list.GetSize(), 0);

  list.Resize(3);
  assert.equal(list.GetSize(), 3);
  assert.deepEqual(members(list.GetAt(2)), members(BeClasses.CreateInstance("Tr2CurveQuaternionKey")));
  assert.notEqual(list.GetAt(1), list.GetAt(2));
  list.Resize(1);
  assert.equal(list.GetSize(), 1);

  list.clear();
  assert.equal(list.empty(), true);

  assert.deepEqual(notify.events.map(([ event, item, index ]) => [ event, item, index ]), [
    [ Event.BLUE_STRUCTURE_LIST_REMOVED, stored, 0 ],
    [ Event.BLUE_STRUCTURE_LIST_ITEM_CHANGED, notify.events[1][1], 0 ],
    [ Event.BLUE_STRUCTURE_LIST_CLEARED, null, 0 ],
    [ Event.BLUE_STRUCTURE_LIST_CLEARED, null, 0 ]
  ]);
  assert.equal(notify.events[1][1].time, 2);
  assert.equal(list.SetNotify(null), notify);
});

test("BlueStructureList.AssignTo gives the other list a copy of each item, without telling its observer", () =>
{
  const source = new BlueStructureList(Tr2CurveQuaternionKey);
  source.Append(makeKey(1, [ 0, 0, 0, 1 ], 1, 0));
  source.Append(makeKey(2, [ 0, 1, 0, 0 ], 2, 1));

  const dest = new BlueStructureList(Tr2CurveQuaternionKey);
  dest.Append(makeKey(5, [ 0, 0, 0, 1 ], 5, 0));
  const notify = recorder();
  dest.SetNotify(notify);

  assert.equal(source.AssignTo(dest, null), true);
  assert.equal(dest.GetSize(), 2);
  assert.notEqual(dest.GetAt(0), source.GetAt(0));
  assert.notEqual(dest.GetAt(1).value, source.GetAt(1).value);
  assert.deepEqual(dest.map(members), source.map(members));
  assert.deepEqual(notify.events, []);
});

test("BlueStructureList's Array methods make plain arrays", () =>
{
  const list = new BlueStructureList(Tr2CurveQuaternionKey);
  list.Append(makeKey(1, [ 0, 0, 0, 1 ], 1, 0));
  for (const made of [ list.map(key => key.time), list.slice(), list.filter(() => true), list.concat([]) ])
  {
    assert.equal(made.constructor, Array);
  }
  assert.deepEqual(list.map(key => key.time), [ 1 ]);
});

test("BlueStructureList's Python methods take and give plain values", () =>
{
  const list = new BlueStructureList(Tr2CurveQuaternionKey);
  const notify = recorder();
  list.SetNotify(notify);

  assert.equal(list.PyAppend([ 0.1, [ 0, 0, 0, 1 ], 3, 1 ]), null);
  assert.equal(list.PyInsert(0, [ 0.5, [ 1, 0, 0, 0 ], 4, 0 ]), null);
  assert.equal(list.PyInsert(10, [ 0.75, [ 0, 1, 0, 0 ], 5, 2 ]), null);
  assert.deepEqual(list.map(members), [
    [ 0.5, [ 1, 0, 0, 0 ], 4, 0 ],
    [ Math.fround(0.1), [ 0, 0, 0, 1 ], 3, 1 ],
    [ 0.75, [ 0, 1, 0, 0 ], 5, 2 ]
  ]);
  assert.deepEqual(notify.events.map(([ event, , index ]) => [ event, index ]), [
    [ Event.BLUE_STRUCTURE_LIST_INSERTED, 0 ], [ Event.BLUE_STRUCTURE_LIST_INSERTED, 0 ],
    [ Event.BLUE_STRUCTURE_LIST_INSERTED, 2 ]
  ]);

  assert.equal(list.PyRemoveAt(1), null);
  assert.equal(list.GetSize(), 2);
  assert.throws(() => list.PyRemoveAt(2),
    error => error instanceof RangeError && error.message === "Structure list removeAt index 2 out of range");
  assert.throws(() => list.PyRemoveAt(-1), RangeError);

  assert.deepEqual(list.PyGetStructureDefinition(), [
    [ "time", BlueStructureDataType.FLOAT32_1, 0, null ],
    [ "value", BlueStructureDataType.FLOAT32_4, 4, null ],
    [ "id", BlueStructureDataType.USHORT_1, 20, null ],
    [ "interpolation", BlueStructureDataType.USHORT_1, 22, null ]
  ]);

  assert.equal(list.PyGetDefaultValue(), null);
  list.SetDefaultValue(makeKey(0, [ 0, 0, 0, 1 ], 0, 1));
  assert.deepEqual(list.PyGetDefaultValue(), [ 0, [ 0, 0, 0, 1 ], 0, 1 ]);

  assert.equal(list.PyClear(), null);
  assert.equal(list.GetSize(), 0);
  assert.equal(notify.events.at(-1)[0], Event.BLUE_STRUCTURE_LIST_CLEARED);
});

test("BlueStructureList's Python methods raise a TypeError for a value that does not convert, as Carbon's", () =>
{
  const list = new BlueStructureList(Tr2CurveQuaternionKey);

  assert.throws(() => list.PyAppend(5), notConverted);
  assert.throws(() => list.PyAppend([ 0, [ 0, 0, 0, 1 ], 0 ]), notConverted);
  assert.throws(() => list.PyAppend([ 0, [ 0, 0, 1 ], 0, 0 ]), notConverted);
  assert.throws(() => list.PyAppend([ "a", [ 0, 0, 0, 1 ], 0, 0 ]), notConverted);
  assert.throws(() => list.PyAppend([ 0, [ 0, 0, 0, 1 ], 1.5, 0 ]), notConverted);
  // An unsigned member refuses a negative int before the range check (PyLong_AsUnsignedLong).
  assert.throws(() => list.PyAppend([ 0, [ 0, 0, 0, 1 ], -1, 0 ]), notConverted);
  assert.throws(() => list.PyAppend([ 0, [ 0, 0, 0, 1 ], 0x10000, 0 ]), outOfRange);
  assert.throws(() => list.PyAppend([ 1e39, [ 0, 0, 0, 1 ], 0, 0 ]), outOfRange);
  assert.throws(() => list.PyInsert(0, [ 0, [ 0, 0, 0, 1 ], 0, 0x10000 ]), outOfRange);
  assert.equal(list.GetSize(), 0);

  // A Python bool is an int.
  list.PyAppend([ 0, [ 0, 0, 0, 1 ], true, false ]);
  assert.deepEqual(members(list.GetAt(0)), [ 0, [ 0, 0, 0, 1 ], 1, 0 ]);
});

test("Each layout field type stores and reads through its variable with Carbon's ranges and values", () =>
{
  // LONG (bone), FLOATARRAY of 3 and 4, FLOAT. A bool is an int; a NaN float reads back as the number, not the
  // FLOAT variable's text.
  const banner = listOf("EveBannerItem");
  banner.PyAppend([ -5, [ 1, 2, NaN ], [ 0, 0, 0, 1 ], [ 1, 1, 1 ], 0.5, NaN ]);
  banner.PyAppend([ true, [ 0, 0, 0 ], [ 0, 0, 0, 1 ], [ 1, 1, 1 ], 0, 0 ]);
  const read = pyItem(banner, 0);
  assert.deepEqual(read.slice(0, 5), [ -5, [ 1, 2, NaN ], [ 0, 0, 0, 1 ], [ 1, 1, 1 ], 0.5 ]);
  assert.ok(Number.isNaN(read[1][2]) && Number.isNaN(read[5]));
  assert.equal(pyItem(banner, 1)[0], 1);
  assert.throws(() => banner.PyAppend([ 2 ** 31, [ 0, 0, 0 ], [ 0, 0, 0, 1 ], [ 1, 1, 1 ], 0, 0 ]), outOfRange);

  // BYTE and SHORT (uint8 interpolation, uint16 id): Carbon refuses what the truncating variables would wrap.
  const scalar = listOf("Tr2CurveScalarKey");
  scalar.PyAppend([ 0, 1, 2, 3, 65535, 255, 1 ]);
  assert.deepEqual(pyItem(scalar, 0), [ 0, 1, 2, 3, 65535, 255, 1 ]);
  assert.throws(() => scalar.PyAppend([ 0, 0, 0, 0, 0, 256, 0 ]), outOfRange);
  assert.throws(() => scalar.PyAppend([ 0, 0, 0, 0, 0, -1, 0 ]), notConverted);
  assert.throws(() => scalar.PyAppend([ 0, 0, 0, 0, 0x10000, 0, 0 ]), outOfRange);

  // ULONG (trackID).
  const timeline = listOf("Tr2TimelineEntry");
  timeline.PyAppend([ 0, 1, 0xffffffff ]);
  assert.deepEqual(pyItem(timeline, 0), [ 0, 1, 0xffffffff ]);
  assert.throws(() => timeline.PyAppend([ 0, 1, 2 ** 32 ]), outOfRange);
  assert.throws(() => timeline.PyAppend([ 0, 1, -1 ]), notConverted);

  // BOOL (framegeneration): only a bool, where the BOOL variable takes an int.
  const upscaling = listOf("Tr2UpscalingTechniqueInfo");
  upscaling.PyAppend([ 1, 2, true ]);
  assert.deepEqual(pyItem(upscaling, 0), [ 1, 2, true ]);
  assert.throws(() => upscaling.PyAppend([ 1, 2, 1 ]), notConverted);

  // STDSTRING (a SHAREDSTRING_1 member) and FLOATARRAY of 4: a C string ends at its first NUL, which the STDSTRING
  // variable keeps; a float's text is not a float, and an infinity is out of range, which the FLOAT variable takes.
  const parameters = listOf("Tr2ConstantEffectParameter");
  parameters.PyAppend([ "ab\0cd", [ 1, 2, 3, 4 ] ]);
  assert.deepEqual(pyItem(parameters, 0), [ "ab", [ 1, 2, 3, 4 ] ]);
  assert.equal(parameters.GetAt(0).name, "ab");
  parameters.GetAt(0).name = "x\0y";
  assert.equal(pyItem(parameters, 0)[0], "x");
  assert.throws(() => parameters.PyAppend([ 5, [ 1, 2, 3, 4 ] ]), notConverted);
  assert.throws(() => parameters.PyAppend([ "a", [ "NaN", 0, 0, 0 ] ]), notConverted);
  assert.throws(() => parameters.PyAppend([ "a", [ Infinity, 0, 0, 0 ] ]), outOfRange);
  assert.equal(parameters.GetSize(), 1);
});

test("BlueStructureList_PyObjectToStructure writes a member's components in turn, as Carbon does", () =>
{
  const list = new BlueStructureList(Tr2CurveQuaternionKey);
  const item = makeKey(9, [ 9, 9, 9, 9 ], 9, 0);

  // The third component fails: the first member and the value's first two components are written.
  assert.throws(() => BlueStructureList.blueStructureList_PyObjectToStructure(list, [ 0.5, [ 1, 2, "x", 4 ], 1, 0 ], item),
    error => error.message === "value can not be converted to structure");
  assert.deepEqual(members(item), [ 0.5, [ 1, 2, 9, 9 ], 9, 0 ]);
});

test("BlueStructureList.PyInsert folds a negative index as Carbon does (registered quirk)", () =>
{
  const list = new BlueStructureList(Tr2CurveQuaternionKey);
  for (let i = 0; i < 5; i++) list.PyAppend([ i, [ 0, 0, 0, 1 ], i, 0 ]);
  const notify = recorder();
  list.SetNotify(notify);

  // (2^64 - 1) % 5 is 0: -1 appends.
  list.PyInsert(-1, [ 5, [ 0, 0, 0, 1 ], 5, 0 ]);
  assert.equal(list.GetAt(5).time, 5);
  // (2^64 - 1) % 6 is 3: -1 gives 9, past the end; the item is appended and the observer told 9.
  list.PyInsert(-1, [ 6, [ 0, 0, 0, 1 ], 6, 0 ]);
  assert.equal(list.GetAt(6).time, 6);
  assert.deepEqual(notify.events.map(([ , , index ]) => index), [ 5, 9 ]);

  // An empty list divides by zero.
  assert.throws(() => new BlueStructureList(Tr2CurveQuaternionKey).PyInsert(-1, [ 0, [ 0, 0, 0, 1 ], 0, 0 ]), RangeError);
});

test("BlueFloat32To16 and BlueFloat16To32 round-trip every half float but NaN, with Carbon's quirks", () =>
{
  const { blueFloat32To16, blueFloat16To32 } = BlueStructureList;

  assert.equal(blueFloat32To16(1), 0x3c00);
  assert.equal(blueFloat32To16(-2), 0xc000);
  assert.equal(blueFloat32To16(0.5), 0x3800);
  assert.equal(blueFloat32To16(65504), 0x7bff);
  assert.equal(blueFloat32To16(2 ** -24), 0x0001);
  assert.equal(blueFloat32To16(2 ** -26), 0x0000);
  assert.equal(blueFloat32To16(0), 0x0000);
  assert.equal(blueFloat32To16(-0), 0x8000);
  assert.equal(blueFloat32To16(1 / 3), 0x3555);

  // Infinity, NaN and a number from 131008 up are 0x7fff, which reads back as NaN (BlueStructureList.cpp:568-575,
  // 615-619); from 65520 a number takes the all-ones exponent.
  assert.equal(blueFloat32To16(Infinity), 0x7fff);
  assert.equal(blueFloat32To16(-Infinity), 0xffff);
  assert.equal(blueFloat32To16(NaN), 0x7fff);
  assert.equal(blueFloat32To16(1e6), 0x7fff);
  assert.equal(blueFloat32To16(131008), 0x7fff);
  assert.equal(blueFloat32To16(65520), 0x7c00);
  assert.ok(Number.isNaN(blueFloat16To32(0x7fff)));
  assert.ok(Number.isNaN(blueFloat16To32(0xffff)));
  // No infinity: an all-ones exponent is a number (BlueStructureList.cpp:537-540).
  assert.equal(blueFloat16To32(0x7c00), 65536);
  assert.ok(Object.is(blueFloat16To32(0x8000), -0));

  for (let bits = 0; bits <= 0xffff; bits++)
  {
    if ((bits & 0x7fff) === 0x7fff) continue;
    assert.equal(blueFloat32To16(blueFloat16To32(bits)), bits, "0x" + bits.toString(16));
  }
});

test("BlueStructureList's Python conversion stores a FLOAT16 member's bits and reads them back as floats", () =>
{
  const list = new BlueStructureList(Tr2CurveQuaternionKey);
  list.SetStructureDefinition([ BlueStructureDefinition.create__AllFields("half", BlueStructureDataType.FLOAT16_2, 0) ]);
  const item = { half: [ 0, 0 ] };

  BlueStructureList.blueStructureList_PyObjectToStructure(list, [ 1, -2.5 ], item);
  assert.deepEqual(item.half, [ 0x3c00, 0xc100 ]);
  assert.deepEqual(BlueStructureList.blueStructureList_StructurePyObject(list, item), [ 1, -2.5 ]);
});

test("BlueStructureList's IRoot methods reach IRoot's, and the cast to the library's IBlueStructureList works once installed", () =>
{
  const before = new BlueStructureList(Tr2CurveQuaternionKey);
  assert.equal(before.GetRootObject(), before);
  // The name holds the library's class until the install.
  assert.equal(before.QueryInterface(BlueStructureList, BEQI_SILENT), null);

  const library = BeClasses.GetClassRegistration("BlueStructureList").type;
  const restore = install();
  try
  {
    const list = new BlueStructureList(Tr2CurveQuaternionKey);
    assert.equal(BeClasses.GetClassRegistration("BlueStructureList").type, BlueStructureList);
    assert.equal(list.QueryInterface(IBlueStructureList), list);
    assert.equal(BeClasses.QueryThisInterface(list, IBlueStructureList, list.constructor, BEQI_SILENT), list);
    assert.equal(list.QueryInterface(ICopierCustomAssignment), list);
    assert.equal(list.QueryInterface(BlueStructureList), list);
    assert.equal(list.ClassType().classId, "BlueStructureList");
  }
  finally
  {
    restore();
  }
  assert.equal(BeClasses.GetClassRegistration("BlueStructureList").type, library);

  assert.equal(before.IsDestructed(), false);
  assert.equal(before.Destruct(), true);
  assert.equal(before.IsDestructed(), true);
});
