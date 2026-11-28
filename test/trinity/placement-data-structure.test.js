// PlacementDataWithIdentifier's structure layout: PlacementDataWithIdentifierDef's names
// (EveBaseDistributionMethod.cpp:8-20) at the struct's real offsets (IEveDistributionModifier.h:15-44), CE-261 fixed.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import { type, meta } from "../../src/global/blueexposure/index.js";
import "../../src/blue/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { BlueStructureDataType } from "../../src/global/consts/blue.js";
import { BlueStructureList } from "../../src/blue/exposure/BlueStructureList.js";

const url = path => new URL(path, import.meta.url);

/**
 * Loads the shipped item class from its source, its decorators compiled, against this test's runtime copy.
 *
 * @returns {Promise<Function>} PlacementDataWithIdentifier.
 */
async function loadPlacementData()
{
  const source = readFileSync(url("../../src/trinity/eve/PlacementDataWithIdentifier.js"), "utf8")
    .replaceAll(`from "#schema"`, `from ${JSON.stringify(url("../../src/global/blueexposure/index.js").href)}`)
    .replace(`from "#math/quat"`, `from ${JSON.stringify(url("../../src/global/math/quat.js").href)}`)
    .replace(`from "#math/vec3"`, `from ${JSON.stringify(url("../../src/global/math/vec3.js").href)}`);
  const code = transformSync(source, { configFile: false, babelrc: false, plugins: [ [ decoratorsPlugin, { version: "2023-11" } ] ] }).code;
  return (await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`)).PlacementDataWithIdentifier;
}

const PlacementDataWithIdentifier = await loadPlacementData();

/**
 * An owner of placementData as EveBaseDistributionMethod declares it (`@type.structList`); the real owner needs the
 * trinity build. Its row is READ, which a set refuses as Carbon's setattr does, so a READWRITE twin takes the set.
 *
 * @param {number} flags The row's flags.
 * @returns {Function} The owner class.
 */
function definePlacementDataOwner(flags)
{
  class PlacementDataOwner { placementData = new BlueStructureList(PlacementDataWithIdentifier); }
  meta.decorateField(PlacementDataOwner, "placementData", type.structList("PlacementDataWithIdentifier"));
  meta.define({ name: `PlacementDataStructureOwner${flags}`, members: [ [ meta.ATTR, "placementData", flags ] ] })(PlacementDataOwner);
  return PlacementDataOwner;
}

const ReadOwner = definePlacementDataOwner(meta.READ);
const WriteOwner = definePlacementDataOwner(meta.READWRITE);

test("PlacementDataWithIdentifier's layout has the definition's names at the struct's offsets, size 108", () =>
{
  const info = ClassInfo.getData(PlacementDataWithIdentifier);
  const T = BlueStructureDataType;
  assert.equal(info.structureSize, 108);
  assert.deepEqual(info.structureDefinition.map(field => [ field.name, field.dataType, field.offset ]), [
    [ "position", T.FLOAT32_3, 0 ],
    [ "direction", T.FLOAT32_4, 12 ],
    [ "scale", T.FLOAT32_3, 28 ],
    [ "additionalTranslation", T.FLOAT32_3, 40 ],
    [ "additionalRotation", T.FLOAT32_4, 64 ],
    [ "additionalScale", T.FLOAT32_3, 80 ],
    [ "boneIndex", T.INT32_1, 92 ],
    [ "lifeTime", T.FLOAT32_1, 96 ],
    [ "uniqueID", T.UINT32_1, 100 ],
    [ "initialPlacementID", T.INT32_1, 104 ]
  ]);
});

test("placementData round-trips through CjsGraph get and set by the definition's names", () =>
{
  const owner = new ReadOwner();
  const placement = new PlacementDataWithIdentifier();
  placement.initialTranslation.set([ 1, 2, 3 ]);
  placement.initialRotation.set([ 0, 0, 1, 0 ]);
  placement.initialScale.set([ 2, 2, 2 ]);
  placement.translationFrameDelta.set([ 8, 8, 8 ]);
  placement.boneIndex = 7;
  placement.uniqueID = 9;
  owner.placementData.push(placement);

  const values = CjsGraph.get(owner, { persistOnly: false });
  const [ record ] = values.placementData;
  assert.deepEqual(Object.keys(record), [ "position", "direction", "scale", "additionalTranslation", "additionalRotation",
    "additionalScale", "boneIndex", "lifeTime", "uniqueID", "initialPlacementID" ]);
  assert.deepEqual(Array.from(record.position), [ 1, 2, 3 ]);
  assert.equal(record.initialPlacementID, -1);

  const copy = new WriteOwner();
  assert.notEqual(CjsGraph.set(copy, values), false);
  const [ read ] = copy.placementData;
  assert.ok(read instanceof PlacementDataWithIdentifier);
  assert.deepEqual(Array.from(read.initialTranslation), [ 1, 2, 3 ]);
  assert.deepEqual(Array.from(read.initialRotation), [ 0, 0, 1, 0 ]);
  assert.deepEqual(Array.from(read.initialScale), [ 2, 2, 2 ]);
  assert.deepEqual(Array.from(read.translationFrameDelta), [ 0, 0, 0 ], "translationFrameDelta is not in the layout");
  assert.equal(read.boneIndex, 7);
  assert.equal(read.uniqueID, 9);
  assert.deepEqual(CjsGraph.get(copy, { persistOnly: false }), values);
});
