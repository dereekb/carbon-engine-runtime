import { composeStubResMan } from "../../support/stubResMan.js";
import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";
import { EveSOF } from "../../../npm/dist/sof/index.js";
import { EveSOFData } from "../../../npm/dist/sof/EveSOFData.js";
import { EveSOFDataHull } from "../../../npm/dist/sof/hull/EveSOFDataHull.js";
import "../../../npm/dist/trinity/index.js";
import "../../../npm/dist/audio/trinity/index.js";

composeStubResMan();

const DNA = "ship:red:minmatar:layout?rows";
const { RowMask } = ClassInfo;
const EVERY_ROW = { mask: RowMask.BLUE | RowMask.BLUE_IMPOSTER | RowMask.CJS, skipGUIDs: true };
const Locator = x => ({ position: [x, 0, 0], rotation: [0, 0, 0, 1], scaling: [1, 1, 1], boneIndex: 0 });
const Hull = (name, buildClass, more) => ({
  name, buildClass, geometryResFilePath: `res:/model/${name}.gr2`, boundingSphere: [0, 0, 0, 1],
  shapeEllipsoidCenter: [0, 0, 0], shapeEllipsoidRadius: [1, 1, 1], isSkinned: false, sof6: true, opaqueAreas: [], ...more
});

/** A ship with one instanced layout of three parts and a sound emitter, its faction's hull colour red. */
function createData()
{
  return {
    hull: [
      Hull("ship", EveSOFDataHull.BuildClass.BUILDCLASS_SHIP, {
        locatorSets: [{ _type: "EveSOFDataHullLocatorSet", name: "parts", locators: [Locator(1), Locator(2), Locator(3)] }],
        soundEmitters: [{ _type: "EveSOFDataHullSoundEmitter", name: "engine", prefix: "ship_", position: [0, 0, 1], rotation: [0, 0, 0, 1], attenuationScalingFactor: 1 }]
      }),
      Hull("part", EveSOFDataHull.BuildClass.BUILDCLASS_EXTENSION, {})
    ],
    faction: [{ name: "red", colorSet: { Hull: [1, 0.25, 0.5, 1] }, visibilityGroupSet: { visibilityGroups: [{ str: "primary" }] } }],
    race: [{ name: "minmatar" }],
    material: [],
    pattern: [],
    layout: [{ name: "rows", seed: 1, placements: [{ _type: "EveSOFDataHullExtensionPlacement", name: "parts", locatorSetName: "parts", descriptor: { hull: "part" }, isInstanced: true, isShared: false }] }],
    generic: { materialPrefixes: [], variants: [], areaShaders: [] }
  };
}

async function createSof()
{
  const sof = new EveSOF();
  assert.equal(sof.dataMgr.SetData(EveSOFData.from(createData())), true);
  return sof;
}

/** The row count of every instance stream under an object. */
function Rows(object)
{
  const rows = [];
  object.Traverse(found =>
  {
    if (found.constructor.name === "Tr2RuntimeInstanceData") rows.push(found.GetCount());
  });
  return rows;
}

test("BuildObjectFromReadyValues gives in one turn what BuildObjectFromValues gives", async () =>
{
  const sof = await createSof();
  const values = await sof.BuildValuesFromDNA(DNA);
  const loaded = await sof.BuildObjectFromValues(structuredClone(values));
  const ready = sof.BuildObjectFromReadyValues(structuredClone(values));
  assert.equal(ready instanceof Promise, false);
  assert.equal(ready.constructor, loaded.constructor);
  assert.deepEqual(Rows(ready), [3]);
  assert.deepEqual(Rows(loaded), [3]);
  assert.deepEqual(ready.GetValues(EVERY_ROW), loaded.GetValues(EVERY_ROW));
});

test("BuildObjectFromReadyValues makes the calls a plain from leaves out", async () =>
{
  const sof = await createSof();
  const values = await sof.BuildValuesFromDNA(DNA);
  const ready = sof.BuildObjectFromReadyValues(structuredClone(values));
  const plain = ready.constructor.from(structuredClone(values));
  assert.deepEqual(Rows(plain), [0], "no reader takes the rows from values");
  assert.notDeepEqual(ready.inheritProperties, plain.inheritProperties, "the faction's colours come by call");
});

test("BuildObjectFromReadyValues answers null for a DNA whose records are not loaded, and loads none", async () =>
{
  const sof = await createSof();
  const values = await sof.BuildValuesFromDNA(DNA);
  assert.equal(sof.BuildObjectFromReadyValues({ ...values, dna: "other:red:minmatar" }), null);
});
