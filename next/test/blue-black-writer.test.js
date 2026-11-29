// The fresh Blue readers and writers, step 4: BlackWriter, writing real Carbon classes of the built library. Each
// write is checked by hand against BlackWriter.cpp's layout where it is small, read back with the library's
// BlackReader, and compared byte for byte with the library's own BlackWriter writing the same objects.
import assert from "node:assert/strict";
import test from "node:test";
import { BlackWriter } from "../blue/BlackWriter.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import "../../npm/dist/blue/exposure/BlueClasses.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import "../../npm/dist/blue/formats/black/BlackWriter.js";
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";
import { blue } from "../../npm/dist/blue/blue.js";
import { CjsBlueResOutputMemory } from "../../npm/dist/blue/io/CjsBlueResOutputMemory.js";
import "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
import "../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import "../../npm/dist/trinity/curves/TriCurveSet.js";
import "../../npm/dist/trinity/curves/curve/Tr2CurveScalar.js";
import "../../npm/dist/trinity/curves/key/Tr2CurveScalarKey.js";
import "../../npm/dist/trinity/curves/curve/Tr2CurveQuaternion.js";
import "../../npm/dist/trinity/curves/curve/Tr2QuaternionLerpCurve.js";
import "../../npm/dist/trinity/curves/curve/TriEventCurve.js";
import "../../npm/dist/trinity/curves/key/TriEventKey.js";
import "../../npm/dist/trinity/curves/curve/TriVectorSequencer.js";
import "../../npm/dist/trinity/shader/Tr2Effect.js";
import "../../npm/dist/trinity/shader/parameter/Tr2ConstantEffectParameter.js";
import "../../npm/dist/trinity/shader/reflection/Tr2ShaderOption.js";
import "../../npm/dist/sof/shared/EveSOFDataDecalIndexBuffer.js";
import "../../npm/dist/character/trinity/interior/Tr2InteriorPlaceable.js";

/** Registers the fresh BlackWriter in place of the library's for `fn`, then puts the library's back. */
function withFreshWriter(fn)
{
  const fresh = [ { name: "BlackWriter", type: BlackWriter } ];
  const previous = [ BeClasses.GetClassRegistration("BlackWriter") ];
  BeClasses.UnregisterClasses(fresh);
  BeClasses.RegisterClasses(fresh);
  try
  {
    return fn();
  }
  finally
  {
    BeClasses.UnregisterClasses(fresh);
    BeClasses.RegisterClasses(previous);
  }
}

/** The fresh writer, from Blue's class factory. */
function freshWriter(skipDefaults = true)
{
  const writer = withFreshWriter(() => BeClasses.CreateInstance("BlackWriter"));
  assert.equal(writer.constructor, BlackWriter);
  writer._skipDefaults = skipDefaults;
  return writer;
}

/** The library's writer, from Blue's class factory. */
function libraryWriter(skipDefaults = true)
{
  const writer = BeClasses.CreateInstance("BlackWriter");
  assert.notEqual(writer.constructor, BlackWriter);
  writer._skipDefaults = skipDefaults;
  return writer;
}

/** What a writer writes for `root` into a fresh MemStream. */
function write(writer, root)
{
  const stream = BeClasses.CreateInstance("MemStream");
  const result = writer.WriteObjectToStream(root, stream);
  const size = stream.GetSize();
  const bytes = stream.LockData(size).slice(0, size);
  stream.UnlockData();
  return { result, bytes };
}

/** The byte ranges, `[start, end)`, where two files differ. */
function differences(a, b)
{
  const ranges = [];
  const length = Math.max(a.length, b.length);
  let start = -1;
  for (let i = 0; i <= length; i++)
  {
    const differs = i < length && a[i] !== b[i];
    if (differs && start === -1) start = i;
    if (!differs && start !== -1)
    {
      ranges.push([ start, i ]);
      start = -1;
    }
  }
  return ranges;
}

/** Writes `root` with both writers, asserts the fresh one succeeded, and returns both files and where they differ. */
function compare(root, skipDefaults = true)
{
  const fresh = write(freshWriter(skipDefaults), root);
  assert.equal(fresh.result, null);
  const library = write(libraryWriter(skipDefaults), root).bytes;
  return { bytes: fresh.bytes, library, ranges: differences(fresh.bytes, library) };
}

/** Reads a file with the library's BlackReader, without Initialize. */
function read(bytes)
{
  const reader = new BlackReader();
  reader.SetDoInitialize(false);
  const root = reader.ReadFromStream(bytes);
  assert.notEqual(root, null, reader.GetErrorMessage());
  return root;
}

/** A file's parts, as BlackWriter.cpp:72-104 lays them out. */
function parse(bytes)
{
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const stringTableDataSize = view.getInt32(8, true);
  const strings = decoder.decode(bytes.subarray(14, 12 + stringTableDataSize)).split("\0").slice(0, -1);
  assert.equal(strings.length, view.getUint16(12, true));
  const wideAt = 12 + stringTableDataSize;
  const wstringTableDataSize = view.getInt32(wideAt, true);
  const wstrings = [];
  let wstring = "";
  for (let at = wideAt + 6; at < wideAt + 4 + wstringTableDataSize; at += 2)
  {
    const unit = view.getUint16(at, true);
    if (unit === 0)
    {
      wstrings.push(wstring);
      wstring = "";
    }
    else wstring += String.fromCharCode(unit);
  }
  assert.equal(wstrings.length, view.getUint16(wideAt + 4, true));
  return {
    magic: view.getUint32(0, true),
    version: view.getInt32(4, true),
    strings,
    wstrings,
    data: bytes.subarray(wideAt + 4 + wstringTableDataSize)
  };
}

/** Little-endian bytes. */
function bytesOf(size, set)
{
  const b = new Uint8Array(size);
  set(new DataView(b.buffer));
  return [ ...b ];
}
const i16 = value => bytesOf(2, view => view.setInt16(0, value, true));
const i32 = value => bytesOf(4, view => view.setInt32(0, value, true));
const f32 = value => bytesOf(4, view => view.setFloat32(0, value, true));
const i64 = value => bytesOf(8, view => view.setBigInt64(0, value, true));
const f64 = value => bytesOf(8, view => view.setFloat64(0, value, true));

/** A Tr2CurveScalar with two keys. */
function scalarCurve()
{
  const curve = BeClasses.CreateInstance("Tr2CurveScalar");
  curve.name = "fade";
  for (const [ time, value, id, interpolation ] of [ [ 0, 1, 1, 1 ], [ 2.5, -0.5, 2, 2 ] ])
  {
    const key = BeClasses.CreateInstance("Tr2CurveScalarKey");
    key.time = time;
    key.value = value;
    key.leftTangent = 0.25;
    key.rightTangent = -0.25;
    key.id = id;
    key.interpolation = interpolation;
    key.tangentType = 1;
    curve.keys.Append(key);
  }
  return curve;
}

/** A Tr2Effect whose constParameters and options are structure lists of shared strings. */
function effect()
{
  const fx = BeClasses.CreateInstance("Tr2Effect");
  fx.name = "hull";
  fx.effectFilePath = "res:/graphics/effect/managed/space/spaceobject/v5/quad/quadv5.fx";
  for (const [ name, value ] of [ [ "GeneralGlowColor", [ 1, 0.5, 0.25, 1 ] ], [ "Mask", [ 0, 0, 0, 0 ] ] ])
  {
    const parameter = BeClasses.CreateInstance("Tr2ConstantEffectParameter");
    parameter.name = name;
    parameter.value.set(value);
    fx.constParameters.Append(parameter);
  }
  const option = BeClasses.CreateInstance("Tr2ShaderOption");
  option.name = "LIGHTING";
  option.value = "hull";
  fx.options.Append(option);
  return fx;
}

/** A TriCurveSet holding curves with a structure list, wide strings, an int64, a double and a shared reference. */
function curveSet()
{
  const set = BeClasses.CreateInstance("TriCurveSet");
  set.name = "curves";

  const events = BeClasses.CreateInstance("TriEventCurve");
  events.name = "events";
  events.value = "wide é";
  for (const [ time, value ] of [ [ 0.5, "start" ], [ 1.5, "wide é" ] ])
  {
    const key = BeClasses.CreateInstance("TriEventKey");
    key.time = time;
    key.value = value;
    events.keys.Append(key);
  }

  const sequencer = BeClasses.CreateInstance("TriVectorSequencer");
  sequencer.name = "seq";
  sequencer.start = 1234567890123;

  const rotation = BeClasses.CreateInstance("Tr2CurveQuaternion");
  rotation.name = "rotation";
  const lerp = BeClasses.CreateInstance("Tr2QuaternionLerpCurve");
  lerp.start = 1.0000001;
  lerp.length = 3;
  lerp.startCurve = rotation;
  lerp.endCurve = rotation;

  for (const curve of [ scalarCurve(), events, sequencer, rotation, lerp ])
  {
    assert.equal(set.curves.Append(curve), true);
  }
  return set;
}

/** An EveTransform with children, floats, vectors, booleans, strings, a shared mesh and curve sets. */
function transformGraph()
{
  const root = BeClasses.CreateInstance("EveTransform");
  root.name = "root";
  root.visibilityThreshold = 2.5;
  root.hideOnLowQuality = true;
  root.translation.set([ 1, 2, 3 ]);
  root.rotation.set([ 0, 0.7071067690849304, 0, 0.7071067690849304 ]);
  root.overrideBoundsMin.set([ -1, -2, -3 ]);

  const mesh = BeClasses.CreateInstance("Tr2Mesh");
  mesh.geometryResPath = "res:/dx9/model/ship/a.gr2";
  root.mesh = mesh;
  root.meshLod = mesh;
  root.curveSets.Append(curveSet());

  for (const name of [ "a", "b" ])
  {
    const child = BeClasses.CreateInstance("EveTransform");
    child.name = name;
    child.scaling.set([ 2, 2, 2 ]);
    child.display = false;
    child.mesh = mesh;
    root.children.Append(child);
  }
  return root;
}

test("BlackWriter comes from Blue's class factory once registered, with Carbon's exposure", () =>
{
  withFreshWriter(() =>
  {
    const writer = BeClasses.CreateInstance("BlackWriter");
    assert.equal(writer.constructor, BlackWriter);
    assert.equal(writer.ClassType().classId, "BlackWriter");
    assert.equal(writer.QueryInterface(BlackWriter), writer);
    assert.equal(writer.QueryInterface(IRoot), writer);
    assert.equal(writer.GetCurrentVersion(), 1);
    assert.equal(writer.currentVersion, 1);
    // BlackWriter_Blue.cpp:15-52: the four MAP_METHOD_AND_WRAP lines, in order.
    assert.deepEqual(writer.ClassType().pyMethodTable.map(method => method.name),
      [ "WriteObjectToStream", "WriteObjectToFile", "GetStrings", "GetWStrings" ]);
  });
  // The library's class is back.
  assert.notEqual(BeClasses.GetClassRegistration("BlackWriter").type, BlackWriter);
});

test("BlackWriter writes Carbon's header, string tables and record, byte for byte", () =>
{
  const transform = BeClasses.CreateInstance("EveTransform");
  transform.visibilityThreshold = 2.5;

  const writer = freshWriter();
  const { result, bytes } = write(writer, transform);
  assert.equal(result, null);

  const encode = s => [ ...new TextEncoder().encode(s), 0 ];
  const strings = [ ...i16(2), ...encode("EveTransform"), ...encode("visibilityThreshold") ];
  const record = [ ...i16(0), ...i16(1), ...f32(2.5) ];
  assert.deepEqual([ ...bytes ], [
    0x1e, 0xf1, 0xac, 0xb1, ...i32(1),
    ...i32(strings.length), ...strings,
    ...i32(2), ...i16(0),
    ...i32(1), ...i32(record.length), ...record
  ]);
  assert.deepEqual(writer.GetStrings(), [ "EveTransform", "visibilityThreshold" ]);
  assert.deepEqual(writer.GetWStrings(), []);

  // The tables are copies; the next write clears them, and the maps were cleared at the end of this one.
  writer.GetStrings().push("x");
  assert.deepEqual(writer.GetStrings(), [ "EveTransform", "visibilityThreshold" ]);
  assert.deepEqual([ ...write(writer, transform).bytes ], [ ...bytes ]);

  assert.deepEqual(differences(bytes, write(libraryWriter(), transform).bytes), []);
});

test("BlackWriter writes null as reference 0, and a string up to its first NUL", () =>
{
  const { bytes } = write(freshWriter(), null);
  assert.deepEqual([ ...parse(bytes).data ], i32(0));

  const transform = BeClasses.CreateInstance("EveTransform");
  transform.name = "abc\0def";
  const writer = freshWriter();
  const file = parse(write(writer, transform).bytes);
  assert.deepEqual(file.strings, [ "EveTransform", "name", "abc" ]);
  assert.equal(read(write(writer, transform).bytes).name, "abc");
});

test("BlackWriter writes 65537 strings with their count and the last one's index cut to 16 bits (CE-267)", () =>
{
  // BlackWriter.cpp:37 casts the count to int16_t, and :327 the index to uint16_t: 65537 is written as 1, and the
  // 65537th string, index 65536, as 0. The strings: Tr2Effect, constParameters, then 65535 parameter names.
  const fx = BeClasses.CreateInstance("Tr2Effect");
  for (let i = 0; i < 65535; i++)
  {
    const parameter = BeClasses.CreateInstance("Tr2ConstantEffectParameter");
    parameter.name = "p" + i;
    fx.constParameters.Append(parameter);
  }
  const writer = freshWriter();
  const { result, bytes } = write(writer, fx);
  assert.equal(result, null);
  const strings = writer.GetStrings();
  assert.equal(strings.length, 65537);
  assert.deepEqual([ strings[0], strings[1], strings[2], strings[65536] ], [ "Tr2Effect", "constParameters", "p0", "p65534" ]);

  // The table's count, then every string.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(view.getUint16(12, true), 1);
  const stringTableDataSize = view.getInt32(8, true);
  assert.equal(new TextDecoder().decode(bytes.subarray(14, 12 + stringTableDataSize)).split("\0").length - 1, 65537);

  // Each record's name is its index in 8 zeroed bytes: p0's is 2, p65533's 65535, p65534's 0.
  const head = [ ...i16(1), ...i32(65535), ...i16(24) ];
  const at = bytes.findIndex((_, i) => head.every((byte, j) => bytes[i + j] === byte));
  assert.ok(at > 0);
  const record = k => Array.from(bytes.subarray(at + head.length + 24 * k, at + head.length + 24 * k + 8));
  assert.deepEqual(record(0), [ ...i16(2), 0, 0, 0, 0, 0, 0 ]);
  assert.deepEqual(record(65533), [ 0xff, 0xff, 0, 0, 0, 0, 0, 0 ]);
  assert.deepEqual(record(65534), [ 0, 0, 0, 0, 0, 0, 0, 0 ]);
});

test("BlackWriter writes a shared object once, then as its reference index", () =>
{
  const transform = BeClasses.CreateInstance("EveTransform");
  const mesh = BeClasses.CreateInstance("Tr2Mesh");
  transform.mesh = mesh;
  transform.meshLod = mesh;

  const { bytes, ranges } = compare(transform);
  assert.deepEqual(ranges, []);

  const file = parse(bytes);
  const view = new DataView(file.data.buffer, file.data.byteOffset, file.data.byteLength);
  // The root is reference 1; its record's members hold the mesh as reference 2, then 2 again.
  assert.equal(view.getInt32(0, true), 1);
  const references = [];
  for (let at = 10; at + 6 <= file.data.length; at++)
  {
    const name = file.strings[view.getUint16(at, true)];
    if ((name === "mesh" || name === "meshLod") && view.getInt32(at + 2, true) === 2) references.push(name);
  }
  assert.deepEqual(references.sort(), [ "mesh", "meshLod" ]);

  const copy = read(bytes);
  assert.notEqual(copy.mesh, null);
  assert.equal(copy.mesh, copy.meshLod);
});

test("BlackWriter writes a structure list as its count, its record size and the records' bytes", () =>
{
  const curve = scalarCurve();
  const { bytes, ranges } = compare(curve);
  assert.deepEqual(ranges, []);

  // Tr2CurveScalarKey: time, value, leftTangent, rightTangent (floats), id (uint16), interpolation and tangentType
  // (bytes).
  const record = (time, value, id, interpolation) => [
    ...f32(time), ...f32(value), ...f32(0.25), ...f32(-0.25), ...i16(id), interpolation, 1
  ];
  const keys = [ ...i32(2), ...i16(20), ...record(0, 1, 1, 1), ...record(2.5, -0.5, 2, 2) ];
  const data = [ ...parse(bytes).data ];
  const at = data.findIndex((_, i) => keys.every((byte, j) => data[i + j] === byte));
  assert.ok(at > 0);

  const copy = read(bytes);
  assert.deepEqual(copy.keys.map(key => [ key.time, key.value, key.id, key.interpolation, key.tangentType ]),
    [ [ 0, 1, 1, 1, 1 ], [ 2.5, -0.5, 2, 2, 1 ] ]);
});

test("BlackWriter patches a structure list's shared strings to string-table indices", () =>
{
  const fx = effect();
  const writer = freshWriter();
  const { bytes } = write(writer, fx);
  assert.deepEqual(differences(bytes, write(libraryWriter(), fx).bytes), []);

  // Member by member, then record by record: each string follows its list's member name.
  const strings = writer.GetStrings();
  const index = name => strings.indexOf(name);
  assert.ok(index("constParameters") < index("GeneralGlowColor"));
  assert.ok(index("GeneralGlowColor") < index("Mask"));
  assert.ok(index("options") < index("LIGHTING") && index("LIGHTING") < strings.lastIndexOf("hull"));

  // Tr2ConstantEffectParameter: the name's index in 8 zeroed bytes, then the four floats.
  const parameters = [ ...i32(2), ...i16(24),
    ...i16(index("GeneralGlowColor")), 0, 0, 0, 0, 0, 0, ...f32(1), ...f32(0.5), ...f32(0.25), ...f32(1),
    ...i16(index("Mask")), 0, 0, 0, 0, 0, 0, ...f32(0), ...f32(0), ...f32(0), ...f32(0) ];
  const data = [ ...parse(bytes).data ];
  assert.ok(data.some((_, i) => parameters.every((byte, j) => data[i + j] === byte)));

  const copy = read(bytes);
  assert.deepEqual(copy.constParameters.map(p => [ p.name, Array.from(p.value) ]),
    [ [ "GeneralGlowColor", [ 1, 0.5, 0.25, 1 ] ], [ "Mask", [ 0, 0, 0, 0 ] ] ]);
  assert.deepEqual(copy.options.map(o => [ o.name, o.value ]), [ [ "LIGHTING", "hull" ] ]);
});

test("BlackWriter writes a binary block as its name, its size and the bytes its ICustomPersist gives", () =>
{
  const buffer = BeClasses.CreateInstance("EveSOFDataDecalIndexBuffer");
  for (const index of [ 3, 1, 0x10002 ]) buffer.AddIndex(index);

  const { bytes, ranges } = compare(buffer);
  assert.deepEqual(ranges, []);

  const file = parse(bytes);
  assert.deepEqual(file.strings, [ "EveSOFDataDecalIndexBuffer", "indexBuffer" ]);
  assert.deepEqual([ ...file.data ], [
    ...i32(1), ...i32(2 + 2 + 4 + 12), ...i16(0),
    ...i16(1), ...i32(12), ...i32(3), ...i32(1), ...i32(0x10002)
  ]);
  assert.deepEqual(Array.from(read(bytes).indexBuffer), [ 3, 1, 0x10002 ]);
});

test("BlackWriter writes a wrapped matrix member as an embedded TriMatrix record (27 November ruling)", () =>
{
  const placeable = BeClasses.CreateInstance("Tr2InteriorPlaceable");
  placeable.name = "chair";
  // A quarter turn about X, then a translation.
  const matrix = [ 1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 4, 5, 6, 1 ];
  placeable.transform.set(matrix);

  for (const skipDefaults of [ true, false ])
  {
    const { bytes, ranges } = compare(placeable, skipDefaults);
    assert.deepEqual(ranges, [], "skipDefaults " + skipDefaults);
    assert.deepEqual(Array.from(read(bytes).transform), matrix);
  }

  // With defaults skipped, the record holds the elements that differ from the identity, in member order.
  const writer = freshWriter();
  const { bytes } = write(writer, placeable);
  const strings = writer.GetStrings();
  const index = name => strings.indexOf(name);
  const elements = [
    [ "_22", 0 ], [ "_23", 1 ], [ "_32", -1 ], [ "_33", 0 ], [ "_41", 4 ], [ "_42", 5 ], [ "_43", 6 ]
  ];
  const record = [ ...i16(index("TriMatrix")) ];
  for (const [ name, value ] of elements) record.push(...i16(index(name)), ...f32(value));
  const member = [ ...i16(index("transform")), ...i32(record.length), ...record ];
  const data = [ ...parse(bytes).data ];
  assert.ok(data.some((_, i) => member.every((byte, j) => data[i + j] === byte)));
});

test("BlackWriter writes wide strings, an int64 above 2^53 and a double, byte for byte", () =>
{
  const set = curveSet();
  // TriVectorSequencer.start is an INT64 row, Tr2QuaternionLerpCurve.start a DOUBLE one in the library (Carbon's
  // m_start is a Be::Time, an int64_t: Tr2QuaternionLerpCurve.h:16).
  set.curves[2].start = 2n ** 53n + 1n;
  const writer = freshWriter();
  const { bytes } = write(writer, set);
  assert.deepEqual(differences(bytes, write(libraryWriter(), set).bytes), []);

  const file = parse(bytes);
  assert.deepEqual(writer.GetWStrings(), file.wstrings);
  assert.ok(file.wstrings.includes("wide é") && file.wstrings.includes("seq") && file.wstrings.includes("start"));

  // BlackWriter.cpp:142-145, 167-170: the member's name, then the value's 8 bytes.
  const start = i16(writer.GetStrings().indexOf("start"));
  const data = [ ...file.data ];
  const holds = member => data.some((_, i) => member.every((byte, j) => data[i + j] === byte));
  assert.ok(holds([ ...start, ...i64(2n ** 53n + 1n) ]));
  assert.ok(holds([ ...start, ...f64(1.0000001) ]));

  const copy = read(bytes);
  const curves = copy.curves;
  assert.equal(curves[1].value, "wide é");
  assert.deepEqual(curves[1].keys.map(key => [ key.time, key.value ]), [ [ 0.5, "start" ], [ 1.5, "wide é" ] ]);
  assert.equal(BigInt(curves[2].start), 2n ** 53n + 1n);
  assert.equal(curves[4].start, 1.0000001);
  assert.equal(curves[4].startCurve, curves[3]);
  assert.equal(curves[4].endCurve, curves[3]);
});

test("BlackWriter writes an EveTransform graph as the library's writer does, skipDefaults on and off", () =>
{
  const root = transformGraph();
  for (const skipDefaults of [ true, false ])
  {
    const { bytes, library, ranges } = compare(root, skipDefaults);
    assert.equal(bytes.length, library.length, "skipDefaults " + skipDefaults);
    assert.deepEqual(ranges, [], "skipDefaults " + skipDefaults);

    const copy = read(bytes);
    assert.equal(copy.name, "root");
    assert.equal(copy.visibilityThreshold, 2.5);
    assert.equal(copy.hideOnLowQuality, true);
    assert.deepEqual(Array.from(copy.translation), [ 1, 2, 3 ]);
    assert.equal(copy.children.length, 2);
    assert.equal(copy.children[0].mesh, copy.mesh);
    assert.equal(copy.meshLod, copy.mesh);
    assert.equal(copy.children[1].display, false);
    assert.equal(copy.curveSets[0].curves.length, 5);
  }

  // Off writes every persisted member, so the file is larger.
  assert.ok(compare(root, false).bytes.length > compare(root, true).bytes.length);
});

test("BlackWriter.WriteObjectToFile hands Blue's outputs the bytes WriteObjectToStream writes", async () =>
{
  const root = transformGraph();
  const memory = new CjsBlueResOutputMemory();
  blue.outputs.RegisterOutput(memory);
  try
  {
    assert.equal(await freshWriter().WriteObjectToFile(root, "res:/next/graph.black"), null);
    assert.deepEqual(Array.from(memory.Read("res:/next/graph.black")), Array.from(write(freshWriter(), root).bytes));
  }
  finally
  {
    blue.outputs.UnregisterOutput(memory);
  }
});
