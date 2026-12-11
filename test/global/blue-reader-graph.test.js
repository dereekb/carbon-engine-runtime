// Bounded synthetic selections from next/test/blue-graph-reader.test.js; case bodies unchanged.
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
import { GraphReader } from "../../npm/dist/blue/formats/graph/GraphReader.js";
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

function read(document, setup = null)
{
    const reader = BeClasses.CreateInstance("GraphReader");
    if (setup !== null) setup(reader);
    const object = reader.ReadFromStream(utf8.encode(typeof document === "string" ? document : JSON.stringify(document)));
    return { object, error: reader.GetErrorMessage(), reader };
}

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


test("Graph public string input preserves the selected document's scalar and shared-reference controls", () =>
{
  const object = new GraphReader().CreateObjectFromString(JSON.stringify(MAIN));
  assert.equal(object.ClassType().classId, "EveTransform");
  assert.equal(object.name, "root");
  assert.equal(object.visibilityThreshold, 5.5);
  assert.deepEqual(Array.from(object.scaling), [1, 2, 3.5]);
  assert.equal(object.children.length, 3);
  assert.equal(object.children[0].mesh, object.mesh);
  assert.equal(object.children[1], object.children[0]);
});
