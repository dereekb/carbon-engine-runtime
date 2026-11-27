import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { BlackWriter } from "../../npm/dist/blue/formats/black/BlackWriter.js";
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";
import { YamlWriter } from "../../npm/dist/blue/formats/yaml/YamlWriter.js";
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { GraphWriter } from "../../npm/dist/blue/formats/graph/GraphWriter.js";
import { GraphReader } from "../../npm/dist/blue/formats/graph/GraphReader.js";
import { CjsByteWriter } from "../../npm/dist/resource/format/CjsByteWriter.js";
import { Tr2InteriorLightSource } from "../../npm/dist/character/trinity/interior/Tr2InteriorLightSource.js";
import { Tr2InteriorPlaceable } from "../../npm/dist/character/trinity/interior/Tr2InteriorPlaceable.js";
import { Tr2CurveScalar } from "../../npm/dist/trinity/curves/curve/Tr2CurveScalar.js";
import { Tr2CurveScalarKey } from "../../npm/dist/trinity/curves/key/Tr2CurveScalarKey.js";

// Writers: object -> bytes / text / values (crossed through JSON).
const toBlack = object =>
{
  const out = new CjsByteWriter();
  new BlackWriter().WriteObjectToStream(object, { Write(bytes) { out.bytes(bytes); return true; } });
  return out.toBytes();
};
const toRed = object => new YamlWriter().WriteObjectToString(object);
const toGraph = object => JSON.parse(JSON.stringify(new GraphWriter().WriteObject(object)));

// Readers: bytes / text / values -> fresh object.
const fromBlack = bytes =>
{
  const reader = new BlackReader();
  reader.SetDoInitialize(false);
  const object = reader.ReadFromStream(bytes);
  assert.notEqual(object, null, reader.GetErrorMessage());
  return object;
};
const fromRed = text => new YamlReader().CreateObjectFromString(text);
const fromGraph = values => new GraphReader().CreateObject(values);

const sources = { Black: toBlack, Red: toRed, Graph: toGraph };
const readers = { Black: fromBlack, Red: fromRed, Graph: fromGraph };
const sinks = { Black: toBlack, Red: toRed };

/**
 * Six paths: each source format read back, then written to Black and to Red.
 * @param {string} title
 * @param {Function} make builds a fresh original object
 * @param {Function} same asserts the member values of (original, readBack)
 * @param {Object<string, string>} [todo] known failures: path name to the plan step that fixes it
 */
function sixPaths(title, make, same, todo = {})
{
  describe(title, () =>
  {
    const original = make();
    const blackOf = toBlack(original), redOf = toRed(original);
    for (const sink of ["Black", "Red"])
    {
      for (const source of ["Black", "Graph", "Red"])
      {
        const path = `${source}->Object->${sink}`;
        test(path, { todo: todo[path] }, () =>
        {
          const copy = readers[source](sources[source](original));
          same(original, copy);
          const out = sinks[sink](copy);
          if (sink === "Black") assert.deepEqual(Buffer.from(out), Buffer.from(blackOf));
          else assert.equal(out, redOf);
        });
      }
    }
  });
}

sixPaths("float scalar Tr2InteriorLightSource.falloff", () =>
{
  const light = new Tr2InteriorLightSource();
  light.falloff = 0.375;
  return light;
}, (a, b) => assert.equal(b.falloff, a.falloff));

sixPaths("wrapped matrix Tr2InteriorPlaceable.transform", () =>
{
  const placeable = new Tr2InteriorPlaceable();
  for (let i = 0; i < 16; ++i) placeable.transform[i] = (i + 1) / 8;
  return placeable;
}, (a, b) =>
{
  for (let i = 0; i < 16; ++i) assert.equal(b.transform[i], a.transform[i], `element ${i}`);
}, {
  // YamlReader drops the TriMatrix mapping YamlWriter writes; the type system owns this (graph-plan steps 2-4).
  "Red->Object->Black": "Red reads a wrapped matrix only as a sequence",
  "Red->Object->Red": "Red reads a wrapped matrix only as a sequence"
});

sixPaths("structure list Tr2CurveScalar.keys", () =>
{
  const curve = new Tr2CurveScalar();
  for (const [time, value] of [[0.5, 1.25], [1.5, -2.75], [3, 8.5]])
  {
    const key = new Tr2CurveScalarKey();
    key.time = time;
    key.value = value;
    key.leftTangent = value / 2;
    key.rightTangent = -value / 4;
    curve.keys.push(key);
  }
  return curve;
}, (a, b) =>
{
  assert.equal(b.keys.length, a.keys.length);
  for (let i = 0; i < a.keys.length; ++i)
    for (const name of ["time", "value", "leftTangent", "rightTangent"])
      assert.equal(b.keys[i][name], a.keys[i][name], `keys[${i}].${name}`);
});
