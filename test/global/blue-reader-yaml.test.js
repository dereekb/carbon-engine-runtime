// Bounded synthetic selections from next/test/blue-yaml-reader.test.js; case bodies unchanged.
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
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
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

function withFreshReader(run)
{
    return run(BeClasses.CreateInstance("YamlReader"));
}
function read(text, setup = null)
{
    return withFreshReader(reader =>
    {
        if (setup !== null) setup(reader);
        const object = reader.ReadFromStream(utf8.encode(text));
        return { object, error: reader.GetErrorMessage(), reader };
    });
}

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


test("Red public string input preserves the selected document's scalar and shared-reference controls", () =>
{
  const object = new YamlReader().CreateObjectFromString(MAIN);
  assert.equal(object.ClassType().classId, "EveTransform");
  assert.equal(object.name, "root");
  assert.equal(object.visibilityThreshold, 5.5);
  assert.deepEqual(Array.from(object.scaling), [1, 2, 3.5]);
  assert.equal(object.children.length, 3);
  assert.equal(object.children[0].mesh, object.mesh);
  assert.equal(object.children[1], object.children[0]);
});
