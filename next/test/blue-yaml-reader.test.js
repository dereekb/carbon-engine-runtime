// The fresh Blue readers and writers, step 3: YamlReader, Carbon's Red (YAML) reader, reading Red text into real Carbon
// classes from the built library, with the library's own YamlReader as a second opinion.
import assert from "node:assert/strict";
import test from "node:test";
import { YamlReader } from "../blue/YamlReader.js";
import "../blue/MemStream.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import "../../npm/dist/blue/exposure/BlueClasses.js";
import "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
import "../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import "../../npm/dist/trinity/curves/curve/Tr2CurveScalar.js";
import "../../npm/dist/sof/shared/EveSOFDataDecalIndexBuffer.js";
import { EveTransform } from "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
import { YamlReader as LibraryYamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { IRootReader } from "../../npm/dist/blue/format/IRootReader.js";
import { IBlueObjectBuilder } from "../../npm/dist/blue/interfaces/IBlueObjectBuilder.js";
import { ICacheable } from "../../npm/dist/blue/interfaces/ICacheable.js";
import { IList } from "../../npm/dist/blue/exposure/IList.js";
import "../../npm/dist/blue/services/BlueObjectProxy.js";
import { BeObjectMetadata } from "../../npm/dist/blue/services/BlueObjectMetadata.js";
import { CjsBlueResFileSystemCallback } from "../../npm/dist/blue/io/CjsBlueResFileSystemCallback.js";
import { blue } from "../../npm/dist/blue/blue.js";
import { VARTYPE } from "../../npm/dist/global/consts/blue.js";
import "../../npm/dist/character/trinity/interior/Tr2InteriorPlaceable.js";
import "../../npm/dist/character/trinity/trinityCore/TriMatrix.js";
import "../../npm/dist/blue/formats/yaml/YamlWriter.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";

const utf8 = new TextEncoder();

/** A new fresh reader, from Blue's class factory, with the fresh class registered over the library's. */
function withFreshReader(run)
{
  const fresh = [ { name: "YamlReader", type: YamlReader } ];
  const library = [ BeClasses.GetClassRegistration("YamlReader") ];
  BeClasses.UnregisterClasses(fresh);
  BeClasses.RegisterClasses(fresh);
  try
  {
    return run(BeClasses.CreateInstance("YamlReader"));
  }
  finally
  {
    BeClasses.UnregisterClasses(fresh);
    BeClasses.RegisterClasses(library);
  }
}

/** Reads Red text with a fresh reader; `setup` prepares the reader first. */
function read(text, setup = null)
{
  return withFreshReader(reader =>
  {
    if (setup !== null) setup(reader);
    const object = reader.ReadFromStream(utf8.encode(text));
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

const MAIN = `type: EveTransform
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

test("YamlReader registers over the library's, and has Carbon's interfaces", () =>
{
  const library = BeClasses.GetClassRegistration("YamlReader").type;
  assert.equal(library, LibraryYamlReader);
  withFreshReader(reader =>
  {
    assert.equal(reader.constructor, YamlReader);
    assert.equal(BeClasses.GetClassRegistration("YamlReader").type, YamlReader);
    for (const iid of [ YamlReader, IRootReader, IBlueObjectBuilder, ICacheable ])
    {
      assert.equal(reader.QueryInterface(iid), reader);
    }
    assert.equal(reader.QueryInterface(IList, 1), null);
    assert.equal(reader.IsMemoryUsageKnown(), true);
    assert.equal(reader.GetMemoryUsage(), 128);
  });
  assert.equal(BeClasses.GetClassRegistration("YamlReader").type, library);
});

test("YamlReader reads every mapping its pump meets, and returns the last", () =>
{
  // A root sequence of objects, and two documents (YamlReader.cpp:126-135).
  for (const text of [ "- {type: EveTransform, name: one}\n- {type: EveTransform, name: two}\n", "type: EveTransform\nname: one\n---\ntype: EveTransform\nname: two\n" ])
  {
    const { object, error } = read(text);
    assert.equal(error, "");
    assert.equal(object.name, "two");
  }

  // Read for caching, the first mapping in the stream is the marker (YamlReader.cpp:220-229).
  withFreshReader(reader =>
  {
    assert.equal(reader.ReadForCachingFromStream(utf8.encode("- [x, {type: EveTransform, name: one}]\n- {type: EveTransform, name: two}\n")), true);
    assert.equal(reader.CreateObject(0, null).name, "one");
  });
});

test("YamlReader reads floats, vectors, booleans, strings, objects, an anchor and its aliases", () =>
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
  assert.equal(object.mesh.ClassType().classId, "Tr2Mesh");
  assert.equal(object.mesh.name, "the mesh");

  assert.equal(object.children.length, 3);
  assert.equal(object.children[0].name, "child");
  assert.equal(object.children[0].mesh, object.mesh);
  assert.equal(object.children[1], object.children[0]);
  assert.equal(object.children[2].name, "other");
  assert.deepEqual(Array.from(object.children[2].translation), [ 10, 20, 30 ]);
  assert.equal(object.children[2].mesh, null);
});

test("YamlReader parses numbers as the C runtime does", () =>
{
  const { object, error } = read(`type: EveTransform
modifier: " 12abc"
visibilityThreshold: 1.5e1x
sortValueMultiplier: 0x10
distanceBasedScaleArg1: abc
distanceBasedScaleArg2: 0.1
hideOnLowQuality: true
useLodLevel: 2
display: -1
scaling: [.5, "+2.", 1e400]
`);
  assert.equal(error, "");
  assert.equal(object.modifier, 12);
  assert.equal(object.visibilityThreshold, 15);
  assert.equal(object.sortValueMultiplier, 16);
  assert.equal(object.distanceBasedScaleArg1, 0);
  assert.equal(object.distanceBasedScaleArg2, Math.fround(0.1));
  // atoi("true") is 0.
  assert.equal(object.hideOnLowQuality, false);
  assert.equal(object.useLodLevel, true);
  assert.equal(object.display, true);
  // 1e400 is infinity as a double; the base reads a non-finite number as 0 (registered).
  assert.deepEqual(Array.from(object.scaling), [ 0.5, 2, 0 ]);

  assert.equal(read("type: EveTransform\nmodifier: 99999999999\n").object.modifier, 0x7FFFFFFF);
  assert.equal(read("type: EveTransform\nmodifier: -99999999999\n").object.modifier, -0x80000000);
});

test("YamlReader warns about a member the class does not persist and goes on, without taking its value (CE-208)", () =>
{
  let result;
  const warnings = warningsOf(() =>
  {
    result = read("type: EveTransform\nname: a\nbogus: 5\nvisibilityThreshold: 7\n", reader => reader.SetFileName("res:/a.red"));
  });
  assert.equal(result.error, "");
  assert.equal(result.object.name, "a");
  assert.equal(result.object.visibilityThreshold, 7);
  // The value is read as the next member's name: two warnings.
  assert.deepEqual(warnings, [
    "res:/a.red, line 2: Error handling attribute 'bogus' - skipping it",
    "res:/a.red, line 2: Error handling attribute '5' - skipping it"
  ]);

  // A mapping as the value is read as a name too: it ends the object's members with the reader inside it, and
  // ReadFromStream's pump takes the rest.
  let nested;
  const nestedWarnings = warningsOf(() =>
  {
    nested = read("type: EveTransform\nbogus: {a: 1}\nname: late\n");
  });
  assert.equal(nested.object.name, "");
  assert.equal(nestedWarnings.length, 1);

  // So a mapping inside the value is met by the pump, read as an object, and is the one returned.
  let inner;
  warningsOf(() =>
  {
    inner = read("type: EveTransform\nbogus: [{type: EveTransform, name: inner}]\nname: a\n");
  });
  assert.equal(inner.object.name, "inner");

  // Strict: the warning is an error, and the read fails.
  const strict = read("type: EveTransform\nbogus: 5\n", reader => { reader._isStrict = true; });
  assert.equal(strict.object, null);
  assert.equal(strict.error, "Line 1: Error handling attribute 'bogus' - skipping it");
});

test("YamlReader logs a warning holding a % as its text and goes on, where Carbon's log reads it as a format (CE-278)", () =>
{
  let result;
  const warnings = warningsOf(() =>
  {
    result = read("type: EveTransform\n100%done: 1\nname: a\n");
  });
  assert.equal(result.error, "");
  assert.equal(result.object.name, "a");
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /Error handling attribute '100%done' - skipping it$/);
});

test("YamlReader refuses bytes that are not UTF-8, as libyaml refuses them", () =>
{
  const bytes = Uint8Array.from([ ...utf8.encode("type: EveTransform\nname: \"s"), 0xE9, ...utf8.encode("\"\n") ]);
  withFreshReader(reader =>
  {
    assert.equal(reader.ReadFromStream(bytes), null);
    assert.notEqual(reader.GetErrorMessage(), "");
  });
});

test("YamlReader warns about an unknown class and skips the object", () =>
{
  let result;
  const warnings = warningsOf(() =>
  {
    result = read("type: EveTransform\nchildren:\n- type: NoSuchClass\n  a: [1, {b: 2}]\n- type: EveTransform\n  name: kept\n");
  });
  assert.equal(result.error, "");
  assert.equal(result.object.children.length, 1);
  assert.equal(result.object.children[0].name, "kept");
  assert.deepEqual(warnings, [ "Line 2: Type 'NoSuchClass' not found in Blue class registry" ]);
});

test("YamlReader calls Initialize when doInitialize is set, and not otherwise", () =>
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
    // The root and its two distinct children; the alias creates nothing.
    assert.equal(calls, 3);

    calls = 0;
    const { object } = read(MAIN, reader => reader.SetDoInitialize(false));
    assert.equal(object.children.length, 3);
    assert.equal(calls, 0);
  }
  finally
  {
    EveTransform.prototype.Initialize = original;
  }
});

test("YamlReader reads a binary block through ICustomPersist", () =>
{
  const { object, error } = read("type: EveSOFDataDecalIndexBuffer\nindexBuffer: \"AQAAAAIAAAADAAAA\"\n");
  assert.equal(error, "");
  assert.deepEqual(Array.from(object.indexBuffer), [ 1, 2, 3 ]);
});

const CURVE = `type: Tr2CurveScalar
name: curve
keys:
  structure:
  - [time, 4, 0]
  - [value, 4, 4]
  - [leftTangent, 4, 8]
  - [rightTangent, 4, 12]
  - [id, 9, 16]
  - [interpolation, 8, 18]
  - [tangentType, 8, 19]
  items:
  - [0, 1.5, 0, 0, 1, 2, 3]
  - [2.5, -4, 0.25, 0.5, 65537, 257, 0]
timeScale: 2
`;

test("YamlReader reads a structure list, and skips one whose definition is not the list's", () =>
{
  const { object, error } = read(CURVE);
  assert.equal(error, "");
  assert.equal(object.keys.length, 2);
  const [ first, second ] = object.keys;
  assert.deepEqual([ first.time, first.value, first.leftTangent, first.rightTangent, first.id, first.interpolation, first.tangentType ],
    [ 0, 1.5, 0, 0, 1, 2, 3 ]);
  // id is a uint16 and interpolation a uint8: an int narrowed, as Carbon's ReadValueImpl.
  assert.deepEqual([ second.time, second.value, second.leftTangent, second.rightTangent, second.id, second.interpolation, second.tangentType ],
    [ 2.5, -4, 0.25, 0.5, 1, 1, 0 ]);
  assert.equal(object.timeScale, 2);

  let skipped;
  const warnings = warningsOf(() =>
  {
    skipped = read(CURVE.replace("[value, 4, 4]", "[value, 4, 5]"));
  });
  assert.equal(skipped.error, "");
  assert.equal(skipped.object.keys.length, 0);
  assert.equal(skipped.object.timeScale, 2);
  assert.deepEqual(warnings, [ "Structure list definition in the .red file does not match run-time definition. Skipping structure list." ]);

  const broken = read("type: Tr2CurveScalar\nkeys: [1]\n");
  assert.equal(broken.object, null);
  assert.equal(broken.error, "keys: Line 1: Expected a mapping start event while reading a structure list");
});

test("YamlReader reads older files' TriVector, TriColor and TriQuaternion objects as float arrays", () =>
{
  const { object, error } = read(`type: EveTransform
scaling:
  type: TriVector
  x: 1
  z: 3
rotation:
  type: TriQuaternion
  x: 0.5
translation: [4, 5, 6]
`);
  assert.equal(error, "");
  assert.deepEqual(Array.from(object.scaling), [ 1, 0, 3 ]);
  assert.deepEqual(Array.from(object.rotation), [ 0.5, 0, 0, 1 ]);
  assert.deepEqual(Array.from(object.translation), [ 4, 5, 6 ]);

  const wrong = read("type: EveTransform\nscaling:\n  type: TriColor\n  r: 1\n");
  assert.equal(wrong.object, null);
  assert.match(wrong.error, /scaling: Line \d+: Expected a float sequence of 3 floats, or a fallback to TriVector$/u);

  // CE-212: a short sequence leaves the floats after it as they were, and so does a value that is neither a sequence
  // nor, for 3 or 4 floats, an older object.
  const short = read("type: EveTransform\nscaling: [5, 6]\ndistanceBasedScaleArg1: 9\n");
  assert.equal(short.error, "");
  assert.deepEqual(Array.from(short.object.scaling), [ 5, 6, 1 ]);
  assert.equal(short.object.distanceBasedScaleArg1, 9);

  const long = read("type: EveTransform\nscaling: [1, 2, 3, 4]\n");
  assert.equal(long.object, null);
  assert.equal(long.error, "scaling: Line 1: Expected event SEQUENCE_END_EVENT but got SCALAR_EVENT");
});

test("YamlReader reads __bluemetadata__ into Blue's object metadata, when it comes first", () =>
{
  const { object, error } = read("type: EveTransform\n__bluemetadata__:\n  author: someone\n  note: \"two words\"\nname: m\n");
  assert.equal(error, "");
  assert.equal(object.name, "m");
  assert.equal(BeObjectMetadata.Get(object, "author"), "someone");
  assert.equal(BeObjectMetadata.Get(object, "note"), "two words");
});

test("YamlReader fails with a message: no type, an undefined anchor, a file that does not parse, nothing to read", () =>
{
  const noType = read("name: a\ntype: EveTransform\n", reader => reader.SetFileName("res:/b.red"));
  assert.equal(noType.object, null);
  assert.equal(noType.error, "res:/b.red: Type of object is not specified");

  const noAnchor = read("type: EveTransform\nmesh: *nope\n");
  assert.equal(noAnchor.object, null);
  assert.equal(noAnchor.error, "mesh: Line 1: Reference to anchor 'nope' that hasn't been previously defined!");

  const notAnObject = read("type: EveTransform\nmesh: 5\n");
  assert.equal(notAnObject.error, "mesh: Line 1: Expected 'null' or '~' but got: 5");

  const wrongType = read("type: EveTransform\nmesh:\n  type: EveTransform\n");
  assert.equal(wrongType.object, null);
  assert.match(wrongType.error, /mesh: Incorrect type for member$/u);

  const unparsed = read("type: EveTransform\nchildren: [1\n");
  assert.equal(unparsed.object, null);
  assert.match(unparsed.error, /^Flow sequence in block collection/u);

  for (const text of [ "", "# only a comment\n", "just a scalar\n" ])
  {
    const nothing = read(text);
    assert.equal(nothing.object, null);
    assert.match(nothing.error, /mapping start event not found$/u);
  }
});

test("YamlReader keeps Carbon's anchor defects: eight bytes (CE-209), no self reference (CE-210), kept between streams (CE-213)", () =>
{
  // CE-209: two anchors that share their first eight bytes are one anchor.
  const collide = read("type: EveTransform\nchildren:\n- &anchor00A\n  type: EveTransform\n  name: a\n- &anchor00B\n  type: EveTransform\n  name: b\n- *anchor00A\n");
  assert.equal(collide.object.children[2].name, "b");

  // CE-210: the anchor is kept only once its object is read.
  const self = read("&ID0\ntype: EveTransform\nchildren:\n- *ID0\n");
  assert.equal(self.object, null);
  assert.match(self.error, /Reference to anchor 'ID0' that hasn't been previously defined!$/u);

  // CE-213: a second stream on the same reader resolves an alias to the first stream's object.
  withFreshReader(reader =>
  {
    const first = reader.ReadFromStream(utf8.encode("type: EveTransform\nmesh: &ID0\n  type: Tr2Mesh\n"));
    const second = reader.ReadFromStream(utf8.encode("type: EveTransform\nmesh: *ID0\n"));
    assert.equal(second.mesh, first.mesh);
  });
});

test("YamlReader.ReadForCachingFromStream keeps the file, and CreateObject builds its object each time asked", () =>
{
  withFreshReader(reader =>
  {
    assert.equal(reader.ReadForCachingFromStream(utf8.encode(MAIN)), true);
    assert.ok(reader.GetMemoryUsage() > 128);
    const usage = reader.GetMemoryUsage();

    const first = reader.CreateObject(0, null);
    const second = reader.CreateObjectWithYield(0, null);
    assert.equal(reader.GetErrorMessage(), "");
    assert.notEqual(first, second);
    for (const object of [ first, second ])
    {
      assert.equal(object.name, "root");
      assert.equal(object.children.length, 3);
      assert.equal(object.children[1], object.children[0]);
      assert.equal(object.children[0].mesh, object.mesh);
    }
    assert.notEqual(first.mesh, second.mesh);
    assert.equal(reader.GetMemoryUsage(), usage);

    // The anchor map is cleared after each build, so the builds share nothing.
    assert.equal(reader._anchorClassMap.size, 0);
  });

  withFreshReader(reader =>
  {
    assert.equal(reader.ReadForCachingFromStream(utf8.encode("- a\n- b\n")), false);
    assert.equal(reader.ReadForCachingFromStream(utf8.encode("")), false);
    assert.equal(reader.ReadForCachingFromStream(utf8.encode("a: [1\n")), false);
    assert.match(reader.GetErrorMessage(), /^Flow sequence/u);
    assert.equal(reader.GetMemoryUsage(), 128);
  });

  // A failure while building is the builder's error message.
  withFreshReader(reader =>
  {
    assert.equal(reader.ReadForCachingFromStream(utf8.encode("type: EveTransform\nmesh: *nope\n")), true);
    assert.equal(reader.CreateObject(0, null), null);
    assert.equal(reader.GetErrorMessage(), "mesh: Reference to anchor 'nope' that hasn't been previously defined!");
  });
});

test("YamlReader gives a proxy in a cached file a marker to build its object from, and reads it at once otherwise", () =>
{
  const text = "type: BlueObjectProxy\nobject: &ID0\n  type: EveTransform\n  name: lazy\n";

  withFreshReader(reader =>
  {
    assert.equal(reader.ReadForCachingFromStream(utf8.encode(text)), true);
    const proxy = reader.CreateObject(0, null);
    assert.equal(proxy.ClassType().classId, "BlueObjectProxy");
    assert.equal(proxy.builder, reader);
    assert.equal(proxy.objectMarker, 1);
    assert.equal(proxy.IsResident(), false);
    assert.equal(proxy.GetObject().name, "lazy");
    assert.equal(reader.GetErrorMessage(), "");
  });

  const { object, error } = read(text);
  assert.equal(error, "");
  assert.equal(object.builder, null);
  assert.equal(object.GetObject().name, "lazy");
});

test("YamlReader.CreateObjectFrom* return the object, or throw the reader's message", async () =>
{
  await withFreshReader(async reader =>
  {
    assert.equal(reader.CreateObjectFromString("type: EveTransform\nname: s\n").name, "s");
    assert.equal(reader.CreateObjectFromStream(utf8.encode("type: EveTransform\nname: b\n")).name, "b");
    assert.throws(() => reader.CreateObjectFromString("name: s\n"), { message: "Type of object is not specified" });

    const files = new CjsBlueResFileSystemCallback(path => path === "res:/next/a.red" ? utf8.encode("type: EveTransform\nname: f\n") : null);
    blue.paths.RegisterFileSystem(files);
    try
    {
      assert.equal((await reader.CreateObjectFromFile("res:/next/a.red")).name, "f");
      assert.equal(reader._fileName, "res:/next/a.red");
      await assert.rejects(reader.CreateObjectFromFile("res:/next/none.red"), { message: "Couldn't open file res:/next/none.red" });
    }
    finally
    {
      blue.paths.UnregisterFileSystem(files);
    }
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

test("YamlReader reads the same objects as the library's YamlReader, from the same text", () =>
{
  for (const text of [ MAIN, CURVE, "type: EveSOFDataDecalIndexBuffer\nindexBuffer: \"AQAAAAIAAAADAAAA\"\n" ])
  {
    const fresh = read(text);

    const library = BeClasses.CreateInstance("YamlReader");
    assert.equal(library.constructor, LibraryYamlReader);
    const stream = BeClasses.CreateInstance("MemStream");
    const bytes = utf8.encode(text);
    stream.SetBuffer(bytes, bytes.length);
    const theirs = library.ReadFromStream(stream);
    assert.equal(library.GetErrorMessage(), "");

    const out = [];
    differences(fresh.object, theirs, "root", new Set(), out);
    assert.deepEqual(out, []);
  }

  // The object graph's shape: the alias is the same object in both.
  const fresh = read(MAIN).object;
  assert.equal(fresh.children[1], fresh.children[0]);
});

test("YamlReader on a reader that has cached a file reads the cached file again, not the stream given (CE-277)", () =>
{
  withFreshReader(reader =>
  {
    assert.equal(reader.ReadForCachingFromStream(utf8.encode("type: EveTransform\nname: cached\n")), true);
    // The cached file's reading was left at its first object, so that is what is read; the stream is never read.
    assert.equal(reader.ReadFromStream(utf8.encode("type: EveTransform\nname: given\n")).name, "cached");
    // Now it was left at the cached file's end: Carbon reads past its list, here the stream's end is given again.
    assert.equal(reader.ReadFromStream(utf8.encode("type: EveTransform\nname: given\n")), null);
    assert.equal(reader.GetErrorMessage(), "mapping start event not found");
    // CreateObject starts from its marker, as before.
    assert.equal(reader.CreateObject(0, null).name, "cached");
  });

  // A cached empty file is a cached file: Carbon's list holds the stream's start and end.
  withFreshReader(reader =>
  {
    assert.equal(reader.ReadForCachingFromStream(utf8.encode("")), false);
    assert.equal(reader.GetMemoryUsage(), 128 + 2 * 64);
    assert.equal(reader.ReadFromStream(utf8.encode("type: EveTransform\nname: given\n")), null);
  });
});

test("YamlReader decodes UTF-16 by its byte-order mark, as libyaml, and ignores tags", () =>
{
  const text = "type: EveTransform\nname: sé\n";
  for (const [ bom, littleEndian ] of [ [ [ 0xFF, 0xFE ], true ], [ [ 0xFE, 0xFF ], false ] ])
  {
    const bytes = new Uint8Array(2 + text.length * 2);
    bytes.set(bom);
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < text.length; i++) view.setUint16(2 + i * 2, text.charCodeAt(i), littleEndian);
    const object = withFreshReader(reader => reader.ReadFromStream(bytes));
    assert.equal(object.name, "sé");
  }
  assert.equal(withFreshReader(reader => reader.ReadFromStream(new Uint8Array([ 0xEF, 0xBB, 0xBF, ...utf8.encode(text) ]))).name, "sé");

  // Carbon never looks at a tag: a known tag neither refuses the file nor changes what a node is.
  const tagged = read("type: EveTransform\nname: !!timestamp nope\nscaling: !!pairs [1, 2, 3]\n");
  assert.equal(tagged.error, "");
  assert.equal(tagged.object.name, "nope");
  assert.deepEqual(Array.from(tagged.object.scaling), [ 1, 2, 3 ]);
});

test("YamlReader reads a non-finite float in a structure list item as 0 (registered)", () =>
{
  let result;
  const warnings = warningsOf(() =>
  {
    result = read(CURVE.replace("[0, 1.5, 0, 0, 1, 2, 3]", "[0, inf, 0, 1e999, 1, 2, 3]"));
  });
  assert.equal(result.error, "");
  assert.equal(result.object.keys[0].value, 0);
  assert.equal(result.object.keys[0].rightTangent, 0);
  assert.equal(warnings.length, 2);
});

test("YamlReader gives a line after the end of a mapping or sequence", () =>
{
  // The embedded list's value is a mapping: the error is raised with the mapping's start taken.
  const result = read("type: EveTransform\nname: a\nchildren: {a: 1}\n");
  assert.equal(result.object, null);
  assert.equal(result.error, "children: Line 2: Expected to read list of objects but got an object instead!");

  // After a mapping's end is taken, the line is where the mapping ends.
  const after = read("type: EveTransform" + String.fromCharCode(10) + "mesh: {}" + String.fromCharCode(10));
  assert.equal(after.object, null);
  assert.equal(after.error, "mesh: Line 1: Expected event SCALAR_EVENT but got MAPPING_END_EVENT");
});

test("YamlReader reads a wrapped math member from its wrapper's embedded record, as the library's YamlWriter writes it", () =>
{
  const placeable = BeClasses.CreateInstance("Tr2InteriorPlaceable");
  placeable.transform.set([ 2, 0, 0, 0, 0, 3, 0.5, 0, 0, 0, 1, 0, 5, 6, 7, 1 ]);
  const text = BeClasses.CreateInstance("YamlWriter").WriteObjectToString(placeable);
  assert.match(text, /type: TriMatrix/u);

  const { object, error } = read(text);
  assert.equal(error, "");
  assert.deepEqual(Array.from(object.transform), Array.from(placeable.transform));

  // Elements the record lacks keep their value; a member the wrapper class does not persist warns (CE-208).
  let partial;
  const warnings = warningsOf(() =>
  {
    partial = read("type: Tr2InteriorPlaceable\ntransform:\n  type: TriMatrix\n  bogus: 1\n  _42: 9\n");
  });
  assert.equal(partial.error, "");
  assert.deepEqual(Array.from(partial.object.transform), [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 9, 0, 1 ]);
  assert.equal(warnings.length, 2);

  // A leading __bluemetadata__ is read as ReadMembers reads it: no warning, and the members after it are read.
  let withMetadata;
  const metadataWarnings = warningsOf(() =>
  {
    withMetadata = read("type: Tr2InteriorPlaceable\ntransform:\n  type: TriMatrix\n  __bluemetadata__:\n    note: x\n  _42: 9\n");
  });
  assert.equal(withMetadata.error, "");
  assert.equal(withMetadata.object.transform[13], 9);
  assert.deepEqual(metadataWarnings, []);

  // A member that fails to read carries its name, inside the wrapped member's.
  const failed = read("type: Tr2InteriorPlaceable\ntransform:\n  type: TriMatrix\n  _42: [9]\n");
  assert.equal(failed.object, null);
  assert.equal(failed.error, "transform: _42: Line 3: Expected event SCALAR_EVENT but got SEQUENCE_START_EVENT");

  // Another class's object is skipped with a warning, as ReadIRoot skips one.
  let wrong;
  const wrongWarnings = warningsOf(() =>
  {
    wrong = read("type: Tr2InteriorPlaceable\ntransform:\n  type: EveTransform\n  name: x\n");
  });
  assert.equal(wrong.error, "");
  assert.deepEqual(wrongWarnings, [ "Line 2: Expected type 'TriMatrix' but got object of type 'EveTransform' - skipping it" ]);
});
