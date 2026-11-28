// The fresh Blue readers and writers, step 3: YamlWriter (Red), writing real Carbon classes of the library. Each
// expected text is ours; where libyaml's text for the same events differs, the comment beside it says how.
import assert from "node:assert/strict";
import test from "node:test";
import { YamlWriter } from "../blue/YamlWriter.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import "../../npm/dist/blue/exposure/BlueClasses.js";
import "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
import "../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import "../../npm/dist/trinity/curves/TriCurveSet.js";
import "../../npm/dist/trinity/curves/curve/Tr2CurveQuaternion.js";
import "../../npm/dist/trinity/eve/EveCustomMask.js";
import { Tr2ActionPython } from "../../npm/dist/trinity/controllers/action/Tr2ActionPython.js";
import "../../npm/dist/character/trinity/interior/Tr2InteriorPlaceable.js";
import "../../npm/dist/blue/formats/yaml/YamlWriter.js";
import { BeObjectMetadata } from "../../npm/dist/blue/services/BlueObjectMetadata.js";
import { blue } from "../../npm/dist/blue/blue.js";
import { CjsBlueResOutputMemory } from "../../npm/dist/blue/io/CjsBlueResOutputMemory.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";

/**
 * Registers the fresh YamlWriter in place of the library's for the test, as the install will, and puts the library's
 * back after it.
 */
function Fresh(t)
{
  const replacements = [ { name: "YamlWriter", type: YamlWriter } ];
  const previous = replacements.map(({ name }) => BeClasses.GetClassRegistration(name));
  BeClasses.UnregisterClasses(replacements);
  BeClasses.RegisterClasses(replacements);
  t.after(() =>
  {
    BeClasses.UnregisterClasses(replacements);
    BeClasses.RegisterClasses(previous);
  });
  return BeClasses.CreateInstance("YamlWriter");
}

/** Collects the error log lines raised while a test runs. */
function CaptureErrors(t)
{
  const lines = [];
  const sink = (channel, type, userData, message) => { lines.push(String(message)); };
  CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_ERR);
  t.after(() => CcpLog.UnregisterLogEcho(sink));
  return lines;
}

/** A Tr2CurveQuaternion key. */
function Key(time, value, id, interpolation)
{
  const key = BeClasses.CreateInstance("Tr2CurveQuaternionKey");
  key.time = time;
  key.value.set(value);
  key.id = id;
  key.interpolation = interpolation;
  return key;
}

/**
 * An EveTransform with floats, vectors, booleans, a string, metadata, two children sharing one mesh, a child listed
 * twice, and a curve set whose quaternion curve holds a structure list.
 */
function Scene(t)
{
  const root = BeClasses.CreateInstance("EveTransform");
  root.name = "root \"quoted\" \\ tab\t é";
  root.visibilityThreshold = 1 / 256;
  root.hideOnLowQuality = true;
  root.translation.set([ 1, -2.5, 123.456789 ]);
  root.rotation.set([ 0, 0, 0.7071068, 0.7071068 ]);
  root.modifier = 3;

  const mesh = BeClasses.CreateInstance("Tr2Mesh");
  mesh.name = "shared mesh";
  const first = BeClasses.CreateInstance("EveTransform");
  first.name = "first";
  first.meshLod = mesh;
  const second = BeClasses.CreateInstance("EveTransform");
  second.name = "second";
  second.meshLod = mesh;
  second.display = false;
  root.children.Append(first);
  root.children.Append(second);
  root.children.Append(first);

  const curveSet = BeClasses.CreateInstance("TriCurveSet");
  curveSet.name = "spin";
  const curve = BeClasses.CreateInstance("Tr2CurveQuaternion");
  curve.name = "rotation";
  curve.keys.Append(Key(0, [ 0, 0, 0, 1 ], 1, 1));
  curve.keys.Append(Key(0.5, [ 0, 0.7071068, 0, 0.7071068 ], 2, 2));
  curveSet.curves.Append(curve);
  root.curveSets.Append(curveSet);

  BeObjectMetadata.Set(root, "nodePosition", "10 20");
  t.after(() => BeObjectMetadata.DeleteObject(root));
  return root;
}

// Ours. libyaml's differs in two ways:
// - a block sequence's item starts at its parent's indent, `- ` then padding to the item mapping's indent
//   (`-   type: EveTransform`, `- &ID1`, `- *ID1`, `- [0.0, ...]`), where the yaml package starts it two in, at `  - `;
// - libyaml breaks a flow sequence after column 80, so `structure:` ends `["interpolation",` and its next line is
//   `                    9, 22]]`.
const SCENE = `type: EveTransform
__bluemetadata__:
    "nodePosition": "10 20"
hideOnLowQuality: 1
visibilityThreshold: 0.0039062
children:
  - &ID1
    type: EveTransform
    meshLod: &ID0
        type: Tr2Mesh
        name: "shared mesh"
    name: "first"
  - type: EveTransform
    meshLod: *ID0
    name: "second"
    display: 0
  - *ID1
modifier: 3
name: "root \\"quoted\\" \\\\ tab\\t \\xE9"
rotation: [0.0, 0.0, 0.7071068, 0.7071068]
translation: [1.0, -2.5, 123.4567871]
curveSets:
  - type: TriCurveSet
    name: "spin"
    curves:
      - type: Tr2CurveQuaternion
        keys:
            structure: [["time", 4, 0], ["value", 100, 4], ["id", 9, 20], ["interpolation", 9, 22]]
            items:
              - [0.0, [0.0, 0.0, 0.0, 1.0], 1, 1]
              - [0.5, [0.0, 0.7071068, 0.0, 0.7071068], 2, 2]
        name: "rotation"
`;

test("YamlWriter writes an EveTransform tree as Red: differing members, metadata, aliases and a structure list", t =>
{
  const writer = Fresh(t);
  assert.equal(writer.WriteObjectToString(Scene(t)), SCENE);
});

test("YamlWriter writes every persisted member when skipDefaults is off", t =>
{
  const writer = Fresh(t);
  writer._skipDefaults = false;
  // libyaml writes the same text: no sequence has items, and no line passes column 80.
  assert.equal(writer.WriteObjectToString(BeClasses.CreateInstance("EveTransform")), `type: EveTransform
hideOnLowQuality: 0
visibilityThreshold: 2.0
children: []
particleEmitters: []
particleSystems: []
observers: []
useLodLevel: 1
meshLod: null
overrideBoundsMin: [0.0, 0.0, 0.0]
overrideBoundsMax: [0.0, 0.0, 0.0]
modifier: 0
name: ""
scaling: [1.0, 1.0, 1.0]
rotation: [0.0, 0.0, 0.0, 1.0]
translation: [0.0, 0.0, 0.0]
distanceBasedScaleArg1: 0.2
distanceBasedScaleArg2: 0.63
mesh: null
curveSets: []
useDistanceBasedScale: 0
display: 1
update: 1
sortValueMultiplier: 1.0
`);
});

test("YamlWriter writes a BYTE member of 128 or more negative, as Carbon's int8_t parameter does (CE-275)", t =>
{
  const writer = Fresh(t);
  const mask = BeClasses.CreateInstance("EveCustomMask");
  mask.materialIndex = 200;
  assert.equal(writer.WriteObjectToString(mask), "type: EveCustomMask\nmaterialIndex: -56\n");
});

test("YamlWriter's numbers are Carbon's sprintf_s text: %.7f and %.12f trimmed, %d, %g; a halfway value rounds to even", t =>
{
  const writer = Fresh(t);
  const text = [];
  writer._AddScalarEvent = value => text.push(value);

  for (const value of [ 1, 0, -0, 0.1, 1 / 3, 1 / 256, 3 / 256, 123.456789, 1e7, 3.4028234663852886e38, Infinity, -Infinity, NaN ])
  {
    writer._WriteFloat(value);
  }
  assert.deepEqual(text.splice(0), [
    "1.0", "0.0", "-0.0", "0.1", "0.3333333", "0.0039062", "0.0117188", "123.4567871", "10000000.0",
    "340282346638528859811704183484516925440.0", "inf", "-inf", "nan"
  ]);

  for (const value of [ 0.1, 1 / 3, 1 / 8192, -2.5 ])
  {
    writer._WriteDouble(value);
  }
  assert.deepEqual(text.splice(0), [ "0.1", "0.333333333333", "0.000122070312", "-2.5" ]);

  writer._WriteInt8(true);
  writer._WriteInt8(255);
  writer._WriteInt16(40000);
  writer._WriteInt32(-7);
  writer._WriteUInt32(4294967295);
  writer._WriteInt64(2n ** 63n - 1n);
  writer._WriteUInt64(2n ** 64n - 1n);
  assert.deepEqual(text.splice(0), [ "1", "-1", "-25536", "-7", "4294967295", "9223372036854775807", "18446744073709551615" ]);

  // %g, in WriteFloatSequence (a FLOAT32x4 structure member); only the scalars' text is recorded.
  writer._AddEvent = () => {};
  writer._WriteFloatSequence([ 0, 1, 0.5, 1e6 ], 4);
  writer._WriteFloatSequence([ 123456, 1234565, 0.0001, 0.00001 ], 4);
  writer._WriteFloatSequence([ 1.015625, -2.5, 3.4028234663852886e38, 1 / 3 ], 4);
  assert.deepEqual(text.splice(0), [
    "0", "1", "0.5", "1e+06", "123456", "1.23456e+06", "0.0001", "1e-05", "1.01562", "-2.5", "3.40282e+38", "0.333333"
  ]);
});

test("YamlWriter writes a binary block in base 64, untagged, and refuses a block of one byte (CE-199)", t =>
{
  const writer = Fresh(t);
  const errors = CaptureErrors(t);
  let state = new Uint8Array([ 1, 2, 3, 255, 0, 64 ]);
  const previous = Tr2ActionPython.registerFactory(() => ({ OnSave: () => state }));
  t.after(() => Tr2ActionPython.registerFactory(previous));
  const action = BeClasses.CreateInstance("Tr2ActionPython");
  action.module = "m";
  action.className = "c";
  action.Initialize();

  // libyaml writes no tag for Carbon's `!!binary` scalar, which has plain_implicit set.
  assert.equal(writer.WriteObjectToString(action), "type: Tr2ActionPython\nmodule: \"m\"\nclassName: \"c\"\nstate: AQID/wBA\n");
  assert.deepEqual(errors, []);

  // One byte fails ToBase64, and Carbon leaves `state` without a value; Red refuses it (CE-199).
  state = new Uint8Array([ 7 ]);
  assert.throws(() => writer.WriteObjectToString(action), /one-byte binary block/);
});

test("YamlWriter escapes a double-quoted string as libyaml does with unicode off", t =>
{
  const writer = Fresh(t);
  const transform = BeClasses.CreateInstance("EveTransform");
  transform.name = "\x00\x07\b\t\n\v\f\r\x1b\x1f \"\\ \x7f\x85\xa0é\u2028\u2029€\u{1F600} a \nb";
  assert.equal(writer.WriteObjectToString(transform),
    "type: EveTransform\nname: \"\\0\\a\\b\\t\\n\\v\\f\\r\\e\\x1F \\\"\\\\ \\x7F\\N\\_\\xE9\\L\\P\\u20AC\\U0001F600 a \\nb\"\n");
});

test("YamlWriter logs a failed emit, writes nothing and still succeeds (CE-201): a null string (CE-276)", t =>
{
  const writer = Fresh(t);
  const errors = CaptureErrors(t);
  // No library class has a CSTRING member, which reads as null from a block scalar; WriteChar is handed null as one.
  writer._WriteChar = () => YamlWriter.prototype._WriteChar.call(writer, null);
  const transform = BeClasses.CreateInstance("EveTransform");
  transform.name = "x";

  const stream = BeClasses.CreateInstance("MemStream");
  assert.equal(writer.WriteObjectToStream(transform, stream), null);
  assert.equal(stream.GetSize(), 0);
  assert.deepEqual(errors, [ "Tag not resolved for null value" ]);
});

test("YamlWriter.WriteObjectToStream writes the text to the stream, and WriteObjectToFile hands it to Blue's outputs", async t =>
{
  const writer = Fresh(t);
  const transform = BeClasses.CreateInstance("EveTransform");
  transform.name = "é";

  const stream = BeClasses.CreateInstance("MemStream");
  assert.equal(writer.WriteObjectToStream(transform, stream), null);
  const expected = new TextEncoder().encode("type: EveTransform\nname: \"\\xE9\"\n");
  assert.deepEqual(stream.LockData(stream.GetSize()).slice(0, stream.GetSize()), expected);
  stream.UnlockData();

  const memory = new CjsBlueResOutputMemory();
  blue.outputs.RegisterOutput(memory);
  try
  {
    assert.equal(await writer.WriteObjectToFile(transform, "res:/next/a.red"), null);
    assert.deepEqual(Array.from(memory.Read("res:/next/a.red")), Array.from(expected));
  }
  finally
  {
    blue.outputs.UnregisterOutput(memory);
  }
});

/** A Tr2InteriorPlaceable with a non-identity transform: rotated a quarter turn about z, then moved. */
function Placeable()
{
  const placeable = BeClasses.CreateInstance("Tr2InteriorPlaceable");
  placeable.name = "lamp";
  placeable.transform.set([ 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 1.5, -2, 123.456789, 1 ]);
  return placeable;
}

test("YamlWriter writes a wrapped matrix as Carbon's embedded TriMatrix, the same text as the library's", t =>
{
  const library = BeClasses.CreateInstance("YamlWriter");
  const writer = Fresh(t);

  // The record leaves out the elements equal to the default's (identity), as WriteMembers skips them.
  const text = writer.WriteObjectToString(Placeable());
  assert.equal(text, "type: Tr2InteriorPlaceable\ntransform:\n    type: TriMatrix\n    _11: 0.0\n    _12: 1.0\n" +
    "    _21: -1.0\n    _22: 0.0\n    _41: 1.5\n    _42: -2.0\n    _43: 123.4567871\nname: \"lamp\"\n");
  assert.equal(text, library.WriteObjectToString(Placeable()));

  writer._skipDefaults = false;
  library._skipDefaults = false;
  const all = writer.WriteObjectToString(Placeable());
  assert.ok(all.includes("transform:\n    type: TriMatrix\n    _11: 0.0\n    _12: 1.0\n    _13: 0.0\n    _14: 0.0\n" +
    "    _21: -1.0\n    _22: 0.0\n    _23: 0.0\n    _24: 0.0\n    _31: 0.0\n    _32: 0.0\n    _33: 1.0\n    _34: 0.0\n" +
    "    _41: 1.5\n    _42: -2.0\n    _43: 123.4567871\n    _44: 1.0\n"));
  assert.equal(all, library.WriteObjectToString(Placeable()));
});

test("YamlWriter's record is Carbon's exposure: skipDefaults and the three write methods", t =>
{
  const writer = Fresh(t);
  const record = writer.ClassType();
  assert.equal(record.classId, "YamlWriter");
  assert.deepEqual(record.pyMethodTable.map(method => method.name), [ "WriteObjectToString", "WriteObjectToStream", "WriteObjectToFile" ]);
  assert.equal(writer.QueryInterface(YamlWriter), writer);
  assert.equal(writer._skipDefaults, true);
});

test("YamlWriter and the library's YamlWriter differ only where the yaml package or the library departs from libyaml", t =>
{
  const library = BeClasses.CreateInstance("YamlWriter");
  const writer = Fresh(t);
  assert.notEqual(library.constructor, YamlWriter);

  const scene = Scene(t);
  const ours = writer.WriteObjectToString(scene).split("\n");
  const theirs = library.WriteObjectToString(scene).split("\n");

  // A flow sequence past 80 columns: ours keeps one line (`lineWidth: 0`); the library's (`lineWidth: 80`) puts each
  // item on its own line; libyaml breaks after the first comma past column 80.
  assert.equal(ours[27], "            structure: [[\"time\", 4, 0], [\"value\", 100, 4], [\"id\", 9, 20], [\"interpolation\", 9, 22]]");
  assert.deepEqual(theirs.slice(27, 34), [
    "            structure:",
    "                [",
    "                    [\"time\", 4, 0],",
    "                    [\"value\", 100, 4],",
    "                    [\"id\", 9, 20],",
    "                    [\"interpolation\", 9, 22]",
    "                ]"
  ]);

  // Every other line is the same, the escaped é (`\xE9`) included.
  assert.deepEqual(ours.filter((line, i) => i !== 27), theirs.filter((line, i) => i < 27 || i > 33));

  // A one-byte binary block: both refuse it (CE-199).
  const previous = Tr2ActionPython.registerFactory(() => ({ OnSave: () => new Uint8Array([ 7 ]) }));
  t.after(() => Tr2ActionPython.registerFactory(previous));
  const action = BeClasses.CreateInstance("Tr2ActionPython");
  action.module = "m";
  action.className = "c";
  action.Initialize();
  assert.throws(() => library.WriteObjectToString(action), /one-byte binary block/);
  assert.throws(() => writer.WriteObjectToString(action), /one-byte binary block/);
});
