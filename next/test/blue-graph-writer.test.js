// The fresh Blue readers and writers, step 5: GraphWriter, YamlWriter copied with JSON for YAML, writing the classes
// blue-yaml-writer.test.js writes.
import assert from "node:assert/strict";
import test from "node:test";
import { GraphWriter } from "../blue/GraphWriter.js";
import { YamlWriter } from "../blue/YamlWriter.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import "../../npm/dist/blue/exposure/BlueClasses.js";
import "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
import "../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import "../../npm/dist/trinity/core/mesh/Tr2MeshArea.js";
import "../../npm/dist/trinity/curves/TriCurveSet.js";
import "../../npm/dist/trinity/curves/curve/Tr2CurveQuaternion.js";
import "../../npm/dist/trinity/eve/EveCustomMask.js";
import "../../npm/dist/trinity/eve/child/EveChildEffectPropagator.js";
import { Tr2ActionPython } from "../../npm/dist/trinity/controllers/action/Tr2ActionPython.js";
import "../../npm/dist/character/trinity/interior/Tr2InteriorPlaceable.js";
import "../../npm/dist/blue/formats/graph/GraphWriter.js";
import "../../npm/dist/blue/formats/yaml/YamlWriter.js";
import { BeObjectMetadata } from "../../npm/dist/blue/services/BlueObjectMetadata.js";
import { blue } from "../../npm/dist/blue/blue.js";
import { CjsBlueResOutputMemory } from "../../npm/dist/blue/io/CjsBlueResOutputMemory.js";

/**
 * Registers a fresh writer in place of the library's class of its name for the test, as the install will, and puts the
 * library's back after it.
 */
function Fresh(t, name, type)
{
  const replacements = [ { name, type } ];
  const previous = replacements.map(entry => BeClasses.GetClassRegistration(entry.name));
  BeClasses.UnregisterClasses(replacements);
  BeClasses.RegisterClasses(replacements);
  t.after(() =>
  {
    BeClasses.UnregisterClasses(replacements);
    BeClasses.RegisterClasses(previous);
  });
  return BeClasses.CreateInstance(name);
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

/** blue-yaml-writer.test.js's scene: an EveTransform with metadata, a shared mesh, a child twice, a structure list. */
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

/** A class's own methods, in declaration order. */
function Methods(target)
{
  return Object.getOwnPropertyNames(target).filter(name => name !== "constructor" && name !== "prototype" &&
    typeof Object.getOwnPropertyDescriptor(target, name).value === "function");
}

/** A Tr2ActionPython whose host saves `state()` as its binary block. */
function Action(t, state)
{
  const previous = Tr2ActionPython.registerFactory(() => ({ OnSave: state }));
  t.after(() => Tr2ActionPython.registerFactory(previous));
  const action = BeClasses.CreateInstance("Tr2ActionPython");
  action.module = "m";
  action.className = "c";
  action.Initialize();
  return action;
}

test("GraphWriter has YamlWriter's methods in YamlWriter's order but Red's record helper, and only _CreateMemberIterator and stringifyJSON besides", () =>
{
  // Graph writes a wrapped member flat (Graph's shape), so Red's embedded-record helper is not Graph's; stringifyJSON,
  // after writeToStreamStatic, is the one JSON.stringify of Graph files (coordinator, 2026-11-29).
  assert.deepEqual(Methods(GraphWriter.prototype),
    [ ...Methods(YamlWriter.prototype).filter(name => name !== "_WriteEmbeddedRecord"), "_CreateMemberIterator" ]);
  assert.deepEqual(Methods(GraphWriter),
    Methods(YamlWriter).flatMap(name => name === "writeToStreamStatic" ? [ name, "stringifyJSON" ] : [ name ]));
});

// Red's events as JSON: `_id` first on an anchored object, where Red writes `&ID1` before `type`; `_ref` for `*ID1`.
const SCENE = String.raw`{"_type":"EveTransform","__bluemetadata__":{"nodePosition":"10 20"},"hideOnLowQuality":true,"visibilityThreshold":0.00390625,"children":[{"_id":"ID1","_type":"EveTransform","meshLod":{"_id":"ID0","_type":"Tr2Mesh","name":"shared mesh"},"name":"first"},{"_type":"EveTransform","meshLod":{"_ref":"ID0"},"name":"second","display":false},{"_ref":"ID1"}],"modifier":3,"name":"root \"quoted\" \\ tab\t é","rotation":[0,0,0.7071068286895752,0.7071068286895752],"translation":[1,-2.5,123.456787109375],"curveSets":[{"_type":"TriCurveSet","name":"spin","curves":[{"_type":"Tr2CurveQuaternion","keys":{"structure":[["time",4,0],["value",100,4],["id",9,20],["interpolation",9,22]],"items":[[0,[0,0,0,1],1,1],[0.5,[0,0.7071068286895752,0,0.7071068286895752],2,2]]},"name":"rotation"}]}]}`;

test("GraphWriter writes the EveTransform tree as JSON: _type, metadata, _id before its _ref, a structure list", t =>
{
  const writer = Fresh(t, "GraphWriter", GraphWriter);
  const text = writer.WriteObjectToString(Scene(t));
  assert.equal(text, SCENE);

  // Each `_ref` follows its `_id`; `_meta` and `_guid` are never written.
  for (const id of [ "ID0", "ID1" ])
  {
    assert.ok(text.indexOf(`"_id":"${id}"`) !== -1 && text.indexOf(`"_id":"${id}"`) < text.indexOf(`"_ref":"${id}"`));
  }
  assert.ok(!text.includes("\"_meta\"") && !text.includes("\"_guid\""));
});

test("GraphWriter writes an object that refers back to an ancestor with _id first, so its _ref follows, as Red's anchor", t =>
{
  const writer = Fresh(t, "GraphWriter", GraphWriter);
  const red = Fresh(t, "YamlWriter", YamlWriter);
  const a = BeClasses.CreateInstance("EveTransform");
  const b = BeClasses.CreateInstance("EveTransform");
  a.children.Append(b);
  b.children.Append(a);

  assert.equal(writer.WriteObjectToString(a),
    "{\"_id\":\"ID0\",\"_type\":\"EveTransform\",\"children\":[{\"_type\":\"EveTransform\",\"children\":[{\"_ref\":\"ID0\"}]}]}");
  assert.equal(red.WriteObjectToString(a),
    "&ID0\ntype: EveTransform\nchildren:\n  - type: EveTransform\n    children:\n      - *ID0\n");
});

test("GraphWriter writes every persisted member when skipDefaults is off, in the JSON form", t =>
{
  const writer = Fresh(t, "GraphWriter", GraphWriter);
  writer._skipDefaults = false;
  assert.equal(writer.WriteObjectToString(BeClasses.CreateInstance("EveTransform")), "{\"_type\":\"EveTransform\"," +
    "\"hideOnLowQuality\":false,\"visibilityThreshold\":2,\"children\":[],\"particleEmitters\":[],\"particleSystems\":[]," +
    "\"observers\":[],\"useLodLevel\":true,\"meshLod\":null,\"overrideBoundsMin\":[0,0,0],\"overrideBoundsMax\":[0,0,0]," +
    "\"modifier\":0,\"name\":\"\",\"scaling\":[1,1,1],\"rotation\":[0,0,0,1],\"translation\":[0,0,0]," +
    "\"distanceBasedScaleArg1\":0.2,\"distanceBasedScaleArg2\":0.63,\"mesh\":null,\"curveSets\":[]," +
    "\"useDistanceBasedScale\":false,\"display\":true,\"update\":true,\"sortValueMultiplier\":1}");
});

test("GraphWriter writes our rows, which YamlWriter does not", t =>
{
  const writer = Fresh(t, "GraphWriter", GraphWriter);
  const red = Fresh(t, "YamlWriter", YamlWriter);
  // Tr2MeshArea's alphaCutout and minLod are ours (meta.ATTR rows).
  const area = BeClasses.CreateInstance("Tr2MeshArea");
  area.name = "a";
  area.alphaCutout = true;
  area.minLod = 2;
  assert.equal(writer.WriteObjectToString(area), "{\"_type\":\"Tr2MeshArea\",\"name\":\"a\",\"alphaCutout\":true,\"minLod\":2}");
  assert.equal(red.WriteObjectToString(area), "type: Tr2MeshArea\nname: \"a\"\n");
});

test("GraphWriter writes JSON values as they come: a BYTE unsigned, a 64-bit bigint as text, a non-finite number as text", t =>
{
  const writer = Fresh(t, "GraphWriter", GraphWriter);

  // Red writes -56 (CE-275); JSON values are the value.
  const mask = BeClasses.CreateInstance("EveCustomMask");
  mask.materialIndex = 200;
  assert.equal(writer.WriteObjectToString(mask), "{\"_type\":\"EveCustomMask\",\"materialIndex\":200}");

  const propagator = BeClasses.CreateInstance("EveChildEffectPropagator");
  propagator.numTriggers = 2n ** 62n;
  assert.equal(writer.WriteObjectToString(propagator), "{\"_type\":\"EveChildEffectPropagator\",\"numTriggers\":\"4611686018427387904\"}");

  const transform = BeClasses.CreateInstance("EveTransform");
  transform.visibilityThreshold = Infinity;
  transform.translation.set([ NaN, -Infinity, 1 ]);
  assert.equal(writer.WriteObjectToString(transform),
    "{\"_type\":\"EveTransform\",\"visibilityThreshold\":\"Infinity\",\"translation\":[\"NaN\",\"-Infinity\",1]}");
});

test("GraphWriter writes a binary block as its base 64 text, and refuses a block of one byte (CE-199)", t =>
{
  const writer = Fresh(t, "GraphWriter", GraphWriter);
  let state = new Uint8Array([ 1, 2, 3, 255, 0, 64 ]);
  const action = Action(t, () => state);

  assert.equal(writer.WriteObjectToString(action), "{\"_type\":\"Tr2ActionPython\",\"module\":\"m\",\"className\":\"c\",\"state\":\"AQID/wBA\"}");

  state = new Uint8Array([ 7 ]);
  assert.throws(() => writer.WriteObjectToString(action), /one-byte binary block/);
});

test("GraphWriter.WriteObjectToStream writes the JSON text to the stream, and WriteObjectToFile hands it to Blue's outputs", async t =>
{
  const writer = Fresh(t, "GraphWriter", GraphWriter);
  const transform = BeClasses.CreateInstance("EveTransform");
  transform.name = "é";

  const stream = BeClasses.CreateInstance("MemStream");
  assert.equal(writer.WriteObjectToStream(transform, stream), null);
  const expected = new TextEncoder().encode("{\"_type\":\"EveTransform\",\"name\":\"é\"}");
  assert.deepEqual(stream.LockData(stream.GetSize()).slice(0, stream.GetSize()), expected);
  stream.UnlockData();

  const memory = new CjsBlueResOutputMemory();
  blue.outputs.RegisterOutput(memory);
  try
  {
    assert.equal(await writer.WriteObjectToFile(transform, "res:/next/a.json"), null);
    assert.deepEqual(Array.from(memory.Read("res:/next/a.json")), Array.from(expected));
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

test("GraphWriter writes a wrapped matrix in its storage form, flat, never a TriMatrix record, as the library does", t =>
{
  const library = BeClasses.CreateInstance("GraphWriter");
  const writer = Fresh(t, "GraphWriter", GraphWriter);

  // The storage is written whole, as a float array member is.
  const text = writer.WriteObjectToString(Placeable());
  assert.equal(text,
    "{\"_type\":\"Tr2InteriorPlaceable\",\"transform\":[0,1,0,0,-1,0,0,0,0,0,1,0,1.5,-2,123.456787109375,1],\"name\":\"lamp\"}");
  assert.equal(text, library.WriteObjectToString(Placeable()));

  writer._skipDefaults = false;
  const all = writer.WriteObjectToString(Placeable());
  assert.equal(all, "{\"_type\":\"Tr2InteriorPlaceable\",\"placeableResPath\":\"\"," +
    "\"transform\":[0,1,0,0,-1,0,0,0,0,0,1,0,1.5,-2,123.456787109375,1],\"depthOffset\":0,\"name\":\"lamp\"," +
    "\"probeOffset\":[0,0,0],\"isUnique\":false}");
  assert.equal(all, library.WriteObjectToString(Placeable(), { skipDefaults: false }));
});

test("GraphWriter's record is ours: skipDefaults and the three write methods, as YamlWriter's", t =>
{
  const writer = Fresh(t, "GraphWriter", GraphWriter);
  const record = writer.ClassType();
  assert.equal(record.classId, "GraphWriter");
  assert.deepEqual(record.pyMethodTable.map(method => method.name), [ "WriteObjectToString", "WriteObjectToStream", "WriteObjectToFile" ]);
  assert.equal(writer.QueryInterface(GraphWriter), writer);
  assert.equal(writer._skipDefaults, true);
});

/** The library's numeric anchors as ours: `"ID" + n`. */
function OurIds(value)
{
  if (Array.isArray(value))
  {
    return value.map(OurIds);
  }
  if (value !== null && typeof value === "object")
  {
    const result = {};
    for (const [ key, item ] of Object.entries(value))
    {
      result[key] = (key === "_id" || key === "_ref") ? "ID" + item : OurIds(item);
    }
    return result;
  }
  return value;
}

test("GraphWriter and the library's GraphWriter differ in the anchors, the structure list and a reference to the root", t =>
{
  const library = BeClasses.CreateInstance("GraphWriter");
  const writer = Fresh(t, "GraphWriter", GraphWriter);
  assert.notEqual(library.constructor, GraphWriter);
  // Both write compact JSON.
  const scene = Scene(t);
  const ours = JSON.parse(writer.WriteObjectToString(scene));
  const theirs = JSON.parse(library.WriteObjectToString(scene));

  // 1. An anchor: ours is Red's `ID<n>`, first on the object, where Red writes `&ID<n>`; the library's is the number,
  //    last.
  assert.deepEqual(Object.keys(ours.children[0]), [ "_id", "_type", "meshLod", "name" ]);
  assert.deepEqual(Object.keys(theirs.children[0]), [ "_type", "meshLod", "name", "_id" ]);
  assert.equal(ours.children[0]._id, "ID1");
  assert.equal(theirs.children[0]._id, 1);

  // 2. A structure list: ours is Red's mapping of the definition and positional items; the library's a record per
  //    item, by field name.
  const keys = graph => graph.curveSets[0].curves[0].keys;
  assert.deepEqual(keys(ours), {
    structure: [ [ "time", 4, 0 ], [ "value", 100, 4 ], [ "id", 9, 20 ], [ "interpolation", 9, 22 ] ],
    items: [ [ 0, [ 0, 0, 0, 1 ], 1, 1 ], [ 0.5, [ 0, 0.7071068286895752, 0, 0.7071068286895752 ], 2, 2 ] ]
  });
  assert.deepEqual(keys(theirs), [
    { time: 0, value: [ 0, 0, 0, 1 ], id: 1, interpolation: 1 },
    { time: 0.5, value: [ 0, 0.7071068286895752, 0, 0.7071068286895752 ], id: 2, interpolation: 2 }
  ]);

  // Everything else is the same.
  delete ours.curveSets[0].curves[0].keys;
  delete theirs.curveSets[0].curves[0].keys;
  assert.deepEqual(ours, OurIds(theirs));

  // 3. A reference back to the root: the library refuses it; ours writes it, as Red does.
  const a = BeClasses.CreateInstance("EveTransform");
  const b = BeClasses.CreateInstance("EveTransform");
  a.children.Append(b);
  b.children.Append(a);
  assert.throws(() => library.WriteObjectToString(a), /Reference to document root is unsupported/);
  assert.equal(JSON.parse(writer.WriteObjectToString(a)).children[0].children[0]._ref, "ID0");

  // The cases above that both write: skipDefaults off, our rows, JSON values, a binary block.
  writer._skipDefaults = false;
  assert.equal(writer.WriteObjectToString(BeClasses.CreateInstance("EveTransform")),
    library.WriteObjectToString(BeClasses.CreateInstance("EveTransform"), { skipDefaults: false }));
  writer._skipDefaults = true;
  const area = BeClasses.CreateInstance("Tr2MeshArea");
  area.alphaCutout = true;
  area.minLod = 2;
  const mask = BeClasses.CreateInstance("EveCustomMask");
  mask.materialIndex = 200;
  const propagator = BeClasses.CreateInstance("EveChildEffectPropagator");
  propagator.numTriggers = 2n ** 62n;
  for (const object of [ area, mask, propagator, Action(t, () => new Uint8Array([ 1, 2, 3 ])) ])
  {
    assert.equal(writer.WriteObjectToString(object), library.WriteObjectToString(object));
  }
});
