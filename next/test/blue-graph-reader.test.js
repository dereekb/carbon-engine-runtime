// The fresh Blue readers and writers, step 5: GraphReader, YamlReader.js copied, reading Red's document as JSON.
import assert from "node:assert/strict";
import test from "node:test";
import { GraphReader } from "../blue/GraphReader.js";
import { YamlReader } from "../blue/YamlReader.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import "../../npm/dist/blue/exposure/BlueClasses.js";
import "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
import "../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import "../../npm/dist/trinity/curves/curve/Tr2CurveScalar.js";
import "../../npm/dist/sof/shared/EveSOFDataDecalIndexBuffer.js";
import "../../npm/dist/blue/services/BlueObjectProxy.js";
import { EveTransform } from "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
import { GraphReader as LibraryGraphReader } from "../../npm/dist/blue/formats/graph/GraphReader.js";
import { IRootReader } from "../../npm/dist/blue/format/IRootReader.js";
import { IBlueObjectBuilder } from "../../npm/dist/blue/interfaces/IBlueObjectBuilder.js";
import { ICacheable } from "../../npm/dist/blue/interfaces/ICacheable.js";
import { BeObjectMetadata } from "../../npm/dist/blue/services/BlueObjectMetadata.js";
import { VARTYPE } from "../../npm/dist/global/consts/blue.js";
import "../../npm/dist/character/trinity/interior/Tr2InteriorPlaceable.js";
import "../../npm/dist/character/trinity/trinityCore/TriMatrix.js";
import "../../npm/dist/blue/formats/graph/GraphWriter.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";

const utf8 = new TextEncoder();

/** A new fresh reader of a class, from Blue's class factory, with the fresh class registered over the library's. */
function withFreshReader(name, type, run)
{
  const fresh = [ { name, type } ];
  const library = [ BeClasses.GetClassRegistration(name) ];
  BeClasses.UnregisterClasses(fresh);
  BeClasses.RegisterClasses(fresh);
  try
  {
    return run(BeClasses.CreateInstance(name));
  }
  finally
  {
    BeClasses.UnregisterClasses(fresh);
    BeClasses.RegisterClasses(library);
  }
}

/** Reads a Graph document (a JSON value, or its text) with a fresh GraphReader; `setup` prepares the reader first. */
function read(document, setup = null)
{
  return withFreshReader("GraphReader", GraphReader, reader =>
  {
    if (setup !== null) setup(reader);
    const object = reader.ReadFromStream(utf8.encode(typeof document === "string" ? document : JSON.stringify(document)));
    return { object, error: reader.GetErrorMessage(), reader };
  });
}

/** Runs `run`, returning the warnings logged meanwhile. */
function warningsOf(run)
{
  const warnings = [];
  const echo = (channel, type, userData, message) =>
  {
    if (type === CcpLog.LogType.LOGTYPE_WARN) warnings.push(message);
  };
  CcpLog.RegisterLogEcho(echo);
  try
  {
    run();
  }
  finally
  {
    CcpLog.UnregisterLogEcho(echo);
  }
  return warnings;
}

const MAIN = {
  _type: "EveTransform",
  name: "root",
  visibilityThreshold: 5.5,
  hideOnLowQuality: true,
  useLodLevel: false,
  modifier: 3,
  scaling: [ 1, 2, 3.5 ],
  rotation: [ 0, 0, 0.5, -1 ],
  mesh: { _type: "Tr2Mesh", _id: 0, name: "the mesh" },
  children: [
    { _type: "EveTransform", _id: 1, name: "child", mesh: { _ref: 0 } },
    { _ref: 1 },
    { _type: "EveTransform", name: "other", translation: [ 10, 20, 30 ], mesh: null }
  ]
};

const MAIN_RED = `type: EveTransform
name: "root"
visibilityThreshold: 5.5
hideOnLowQuality: 1
useLodLevel: 0
modifier: 3
scaling: [1, 2, 3.5]
rotation: [0, 0, 0.5, -1e0]
mesh: &ID0
  type: Tr2Mesh
  name: 'the mesh'
children:
- &ID1
  type: EveTransform
  name: child
  mesh: *ID0
- *ID1
- type: EveTransform
  name: other
  translation: [10, 20, 30]
  mesh: null
`;

const CURVE = {
  _type: "Tr2CurveScalar",
  name: "curve",
  keys: {
    structure: [
      [ "time", 4, 0 ], [ "value", 4, 4 ], [ "leftTangent", 4, 8 ], [ "rightTangent", 4, 12 ], [ "id", 9, 16 ],
      [ "interpolation", 8, 18 ], [ "tangentType", 8, 19 ]
    ],
    items: [
      [ 0, 1.5, 0, 0, 1, 2, 3 ],
      [ 2.5, -4, 0.25, 0.5, 65537, 257, 0 ]
    ]
  },
  timeScale: 2
};

/** The members named in `own`, and the methods, of a class's prototype, in order. */
function ownMethods(type)
{
  return Object.getOwnPropertyNames(type.prototype);
}

test("GraphReader has exactly YamlReader's methods, in YamlReader's order, but Red's record helper for wrapped members, and parseJSON", () =>
{
  // Graph reads a wrapped member flat (Graph's shape), so Red's embedded-record helper is not Graph's; parseJSON, after
  // parseStream, is the one JSON.parse of Graph files (coordinator, 2026-11-29).
  assert.deepEqual(ownMethods(GraphReader), ownMethods(YamlReader).filter(name => name !== "_ReadEmbeddedRecord"));
  assert.deepEqual(Object.getOwnPropertyNames(GraphReader).filter(name => typeof GraphReader[name] === "function"),
    Object.getOwnPropertyNames(YamlReader).filter(name => typeof YamlReader[name] === "function")
      .flatMap(name => name === "parseStream" ? [ name, "parseJSON" ] : [ name ]));
});

test("GraphReader registers over the library's, and has the reader's interfaces", () =>
{
  const library = BeClasses.GetClassRegistration("GraphReader").type;
  assert.equal(library, LibraryGraphReader);
  withFreshReader("GraphReader", GraphReader, reader =>
  {
    assert.equal(reader.constructor, GraphReader);
    for (const iid of [ GraphReader, IRootReader, IBlueObjectBuilder, ICacheable ])
    {
      assert.equal(reader.QueryInterface(iid), reader);
    }
    assert.equal(reader.GetMemoryUsage(), 128);
  });
  assert.equal(BeClasses.GetClassRegistration("GraphReader").type, library);
});

test("GraphReader reads floats, vectors, booleans, strings, objects, an _id and its _refs", () =>
{
  const { object, error } = read(MAIN);
  assert.equal(error, "");
  assert.equal(object.ClassType().classId, "EveTransform");
  assert.equal(object.name, "root");
  assert.equal(object.visibilityThreshold, 5.5);
  assert.equal(object.hideOnLowQuality, true);
  assert.equal(object.useLodLevel, false);
  assert.equal(object.modifier, 3);
  assert.deepEqual(Array.from(object.scaling), [ 1, 2, 3.5 ]);
  assert.deepEqual(Array.from(object.rotation), [ 0, 0, 0.5, -1 ]);
  assert.equal(object.mesh.name, "the mesh");
  assert.equal(object.children.length, 3);
  assert.equal(object.children[0].mesh, object.mesh);
  assert.equal(object.children[1], object.children[0]);
  assert.equal(object.children[2].name, "other");
  assert.equal(object.children[2].mesh, null);
});

test("GraphReader takes values in the JSON form, and refuses what a member's type does not take", () =>
{
  // A bool is a boolean or an integer; an integer member takes an integer.
  const { object, error } = read({ _type: "EveTransform", hideOnLowQuality: 1, useLodLevel: 0, display: false, modifier: -7 });
  assert.equal(error, "");
  assert.equal(object.hideOnLowQuality, true);
  assert.equal(object.useLodLevel, false);
  assert.equal(object.display, false);
  assert.equal(object.modifier, -7);

  // Red reads text, so "12abc" is 12 there; here a value is not parsed.
  const text = read({ _type: "EveTransform", modifier: "12" });
  assert.equal(text.object, null);
  assert.equal(text.error, "modifier: Incorrect type for member");

  const fraction = read({ _type: "EveTransform", modifier: 1.5 });
  assert.equal(fraction.error, "modifier: Incorrect type for member");

  const noString = read({ _type: "EveTransform", name: 5 });
  assert.equal(noString.error, "name: Incorrect type for member");

  // A JSON null is a value like any other: it goes to the member's BlueVariable, which here refuses it.
  const nullString = read({ _type: "EveTransform", name: null });
  assert.equal(nullString.error, "name: Incorrect type for member");

  // No cast: a byte or a short is handed on as it is, and its variable narrows it (the structure list's id and
  // interpolation, below); a bool that is not a boolean or an integer is refused.
  const noBool = read({ _type: "EveTransform", display: "yes" });
  assert.equal(noBool.error, "display: Incorrect type for member");
});

test("GraphReader warns about a member the class does not persist, without taking its value (CE-208), _meta and _guid too", () =>
{
  let result;
  const warnings = warningsOf(() =>
  {
    result = read({ _type: "EveTransform", name: "a", _guid: "abc", bogus: 5, visibilityThreshold: 7 }, reader => reader.SetFileName("res:/a.graph"));
  });
  assert.equal(result.error, "");
  assert.equal(result.object.name, "a");
  assert.equal(result.object.visibilityThreshold, 7);
  assert.deepEqual(warnings, [
    "res:/a.graph: Error handling attribute '_guid' - skipping it",
    "res:/a.graph: Error handling attribute 'abc' - skipping it",
    "res:/a.graph: Error handling attribute 'bogus' - skipping it",
    "res:/a.graph: Error handling attribute '5' - skipping it"
  ]);

  // An object as the value ends the object's members with the reader inside it.
  let nested;
  warningsOf(() =>
  {
    nested = read({ _type: "EveTransform", _meta: { a: 1 }, name: "late" });
  });
  assert.equal(nested.object.name, "");

  // A null, a number or a boolean misread as a name is its text, as Red's is, and the members go on.
  let nullValue;
  const nullWarnings = warningsOf(() =>
  {
    nullValue = read({ _type: "EveTransform", _guid: null, flag: true, name: "late" });
  });
  assert.equal(nullValue.object.name, "late");
  assert.deepEqual(nullWarnings, [
    "Error handling attribute '_guid' - skipping it",
    "Error handling attribute 'null' - skipping it",
    "Error handling attribute 'flag' - skipping it",
    "Error handling attribute 'true' - skipping it"
  ]);

  const strict = read({ _type: "EveTransform", bogus: 5 }, reader => { reader._isStrict = true; });
  assert.equal(strict.object, null);
  assert.equal(strict.error, "Error handling attribute 'bogus' - skipping it");
});

test("GraphReader warns about an unknown class and skips the object", () =>
{
  let result;
  const warnings = warningsOf(() =>
  {
    result = read({ _type: "EveTransform", children: [ { _type: "NoSuchClass", a: [ 1, { b: 2 } ] }, { _type: "EveTransform", name: "kept" } ] });
  });
  assert.equal(result.error, "");
  assert.equal(result.object.children.length, 1);
  assert.equal(result.object.children[0].name, "kept");
  assert.deepEqual(warnings, [ "Type 'NoSuchClass' not found in Blue class registry" ]);
});

test("GraphReader calls Initialize when doInitialize is set, and not otherwise", () =>
{
  const original = EveTransform.prototype.Initialize;
  let calls = 0;
  EveTransform.prototype.Initialize = function ()
  {
    calls++;
    return original.call(this);
  };
  try
  {
    read(MAIN);
    assert.equal(calls, 3);

    calls = 0;
    read(MAIN, reader => reader.SetDoInitialize(false));
    assert.equal(calls, 0);
  }
  finally
  {
    EveTransform.prototype.Initialize = original;
  }
});

test("GraphReader reads a binary block, a structure list, older float objects and __bluemetadata__", () =>
{
  const binary = read({ _type: "EveSOFDataDecalIndexBuffer", indexBuffer: "AQAAAAIAAAADAAAA" });
  assert.equal(binary.error, "");
  assert.deepEqual(Array.from(binary.object.indexBuffer), [ 1, 2, 3 ]);

  const curve = read(CURVE);
  assert.equal(curve.error, "");
  assert.equal(curve.object.keys.length, 2);
  const second = curve.object.keys[1];
  assert.deepEqual([ second.time, second.value, second.leftTangent, second.rightTangent, second.id, second.interpolation, second.tangentType ],
    [ 2.5, -4, 0.25, 0.5, 1, 1, 0 ]);
  assert.equal(curve.object.timeScale, 2);

  const older = read({ _type: "EveTransform", scaling: { _type: "TriVector", x: 1, z: 3 }, rotation: { _type: "TriQuaternion", x: 0.5 }, translation: [ 4, 5 ] });
  assert.equal(older.error, "");
  assert.deepEqual(Array.from(older.object.scaling), [ 1, 0, 3 ]);
  assert.deepEqual(Array.from(older.object.rotation), [ 0.5, 0, 0, 1 ]);
  // CE-212: a short sequence leaves the rest.
  assert.deepEqual(Array.from(older.object.translation), [ 4, 5, 0 ]);

  const withMetadata = read({ _type: "EveTransform", __bluemetadata__: { author: "someone" }, name: "m" });
  assert.equal(withMetadata.object.name, "m");
  assert.equal(BeObjectMetadata.Get(withMetadata.object, "author"), "someone");

  // A metadata value is read as its text, as Red's is: a null does not end the metadata.
  const nullValue = read({ _type: "EveTransform", __bluemetadata__: { a: null, b: "c" }, name: "n" });
  assert.equal(nullValue.object.name, "n");
  assert.equal(BeObjectMetadata.Get(nullValue.object, "a"), "null");
  assert.equal(BeObjectMetadata.Get(nullValue.object, "b"), "c");
});

test("GraphReader fails with a message: no _type first, a _ref before its _id, text that is not JSON, nothing to read", () =>
{
  const noType = read({ name: "a" });
  assert.equal(noType.object, null);
  assert.equal(noType.error, "Type of object is not specified");

  // A _type that is not the first key is not the type.
  assert.equal(read({ name: "a", _type: "EveTransform" }).error, "Type of object is not specified");

  // Red's `type` is not Graph's key.
  assert.equal(read({ type: "EveTransform" }).error, "Type of object is not specified");

  const forward = read({ _type: "EveTransform", children: [ { _ref: 1 }, { _type: "EveTransform", _id: 1 } ] });
  assert.equal(forward.object, null);
  assert.equal(forward.error, "children: Reference to anchor '1' that hasn't been previously defined!");

  const notAnObject = read({ _type: "EveTransform", mesh: 5 });
  assert.equal(notAnObject.error, "mesh: Expected null but got: 5");

  const unparsed = read("{ \"_type\": ");
  assert.equal(unparsed.object, null);
  assert.notEqual(unparsed.error, "");

  for (const document of [ "[1, 2]", "5", "null" ])
  {
    const nothing = read(document);
    assert.equal(nothing.object, null);
    assert.equal(nothing.error, "mapping start event not found");
  }
});

test("GraphReader keeps Red's anchor behaviour: eight bytes (CE-209), no self reference (CE-210)", () =>
{
  const collide = read({ _type: "EveTransform", children: [
    { _type: "EveTransform", _id: "anchor00A", name: "a" }, { _type: "EveTransform", _id: "anchor00B", name: "b" }, { _ref: "anchor00A" }
  ] });
  assert.equal(collide.object.children[2].name, "b");

  const self = read({ _type: "EveTransform", _id: 0, children: [ { _ref: 0 } ] });
  assert.equal(self.object, null);
  assert.match(self.error, /Reference to anchor '0' that hasn't been previously defined!$/u);
});

test("GraphReader.ReadForCachingFromStream keeps the file, CreateObject builds from it, and a proxy gets a marker", () =>
{
  withFreshReader("GraphReader", GraphReader, reader =>
  {
    assert.equal(reader.ReadForCachingFromStream(utf8.encode(JSON.stringify(MAIN))), true);
    const first = reader.CreateObject(0, null);
    const second = reader.CreateObjectWithYield(0, null);
    assert.equal(reader.GetErrorMessage(), "");
    assert.notEqual(first, second);
    assert.equal(second.children[1], second.children[0]);
    assert.notEqual(first.mesh, second.mesh);
  });

  withFreshReader("GraphReader", GraphReader, reader =>
  {
    const text = JSON.stringify({ _type: "BlueObjectProxy", object: { _type: "EveTransform", _id: 0, name: "lazy" } });
    assert.equal(reader.ReadForCachingFromStream(utf8.encode(text)), true);
    const proxy = reader.CreateObject(0, null);
    assert.equal(proxy.builder, reader);
    assert.equal(proxy.objectMarker, 1);
    assert.equal(proxy.GetObject().name, "lazy");
  });
});

test("GraphReader.CreateObjectFromString returns the object, or throws the reader's message", () =>
{
  withFreshReader("GraphReader", GraphReader, reader =>
  {
    assert.equal(reader.CreateObjectFromString(JSON.stringify({ _type: "EveTransform", name: "s" })).name, "s");
    assert.throws(() => reader.CreateObjectFromString("{}"), { message: "Expected event SCALAR_EVENT but got MAPPING_END_EVENT" });
    assert.throws(() => reader.CreateObjectFromString("5"), { message: "mapping start event not found" });
  });
});

/** Every difference between two objects' persisted members, by path. */
function differences(a, b, path, seen, out)
{
  if (a === null || b === null)
  {
    if (a !== b) out.push(path + ": " + (a === null ? "null" : "object") + " != " + (b === null ? "null" : "object"));
    return;
  }
  if (seen.has(a)) return;
  seen.add(a);
  if (a.ClassType().classId !== b.ClassType().classId)
  {
    out.push(path + ": " + a.ClassType().classId + " != " + b.ClassType().classId);
    return;
  }
  for (const [ name, entry ] of a.ClassType().entries)
  {
    const x = a[entry.key];
    const y = b[entry.key];
    const at = path + "." + name;
    if (entry.type === VARTYPE.IROOTPTR || entry.type === VARTYPE.IROOTWEAKREF)
    {
      differences(x, y, at, seen, out);
    }
    else if (entry.type === VARTYPE.IROOT && Array.isArray(x))
    {
      if (x.length !== y.length) out.push(at + ": length " + x.length + " != " + y.length);
      for (let i = 0; i < Math.min(x.length, y.length); i++)
      {
        if (typeof x[i].ClassType === "function") differences(x[i], y[i], at + "[" + i + "]", seen, out);
        else if (JSON.stringify(x[i]) !== JSON.stringify(y[i])) out.push(at + "[" + i + "]: " + JSON.stringify(x[i]) + " != " + JSON.stringify(y[i]));
      }
    }
    else if (entry.type === VARTYPE.IROOT)
    {
      differences(x, y, at, seen, out);
    }
    else if (JSON.stringify(x) !== JSON.stringify(y))
    {
      out.push(at + ": " + JSON.stringify(x) + " != " + JSON.stringify(y));
    }
  }
}

test("GraphReader reads from Graph text the members YamlReader reads from the same object's Red text", () =>
{
  const graph = read(MAIN);
  const red = withFreshReader("YamlReader", YamlReader, reader => reader.ReadFromStream(utf8.encode(MAIN_RED)));
  const out = [];
  differences(graph.object, red, "root", new Set(), out);
  assert.deepEqual(out, []);
  assert.equal(graph.object.children[1], graph.object.children[0]);
  assert.equal(red.children[1], red.children[0]);
});

test("GraphReader reads the same objects as the library's GraphReader, from the same JSON", () =>
{
  for (const document of [ MAIN, { _type: "EveSOFDataDecalIndexBuffer", indexBuffer: "AQAAAAIAAAADAAAA" } ])
  {
    const fresh = read(document);

    const library = BeClasses.CreateInstance("GraphReader");
    assert.equal(library.constructor, LibraryGraphReader);
    const theirs = library.CreateObjectFromString(JSON.stringify(document));

    const out = [];
    differences(fresh.object, theirs, "root", new Set(), out);
    assert.deepEqual(out, []);
  }
});

test("GraphReader reads a wrapped math member in its storage form, flat, as Graph writes matrices", () =>
{
  const placeable = BeClasses.CreateInstance("Tr2InteriorPlaceable");
  placeable.transform.set([ 2, 0, 0, 0, 0, 3, 0.5, 0, 0, 0, 1, 0, 5, 6, 7, 1 ]);

  // The library's GraphWriter writes the matrix flat, an array of its sixteen floats: Graph's shape (27 Nov).
  const libraryText = BeClasses.CreateInstance("GraphWriter").WriteObjectToString(placeable);
  assert.equal(libraryText, "{\"_type\":\"Tr2InteriorPlaceable\",\"transform\":[2,0,0,0,0,3,0.5,0,0,0,1,0,5,6,7,1]}");
  const library = read(libraryText);
  assert.equal(library.error, "");
  assert.deepEqual(Array.from(library.object.transform), Array.from(placeable.transform));

  // Red's embedded TriMatrix object is not Graph's form for a wrapped member: read as a float array, a value that is not
  // a sequence takes its node and changes nothing (CE-212, as Red's ReadFloatArray), so the matrix stays as constructed.
  const record = read({ _type: "Tr2InteriorPlaceable", transform: { _type: "TriMatrix", _11: 2, _22: 3 } });
  assert.deepEqual(Array.from(record.object.transform), Array.from(BeClasses.CreateInstance("Tr2InteriorPlaceable").transform));
});

test("GraphReader reads a non-finite float in a wrapped member as 0, by IRootReaderBase's rule for every format (registered)", () =>
{
  let result = null;
  const warnings = warningsOf(() =>
  {
    result = read("{\"_type\":\"Tr2InteriorPlaceable\",\"transform\":[\"NaN\",0,0,0,0,1,0,0,0,0,1,0,\"-Infinity\",0,0,1]}");
  });
  assert.equal(result.error, "");
  assert.deepEqual(Array.from(result.object.transform), [ 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ]);
  assert.equal(warnings.length, 2);
});
