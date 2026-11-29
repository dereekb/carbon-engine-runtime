import assert from "node:assert/strict";
import test from "node:test";
import { BeClasses, getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import {
  ITr2Renderable,
  Tr2Transform,
  TriRenderBatchMap
} from "../../npm/dist/trinity/core/index.js";
import {
  EveChildCloud,
  EveEntity,
  EveSpaceObject2
} from "../../npm/dist/trinity/eve/index.js";
import {
  Tr2InteriorPlaceable,
  Tr2SkinnedObject
} from "../../npm/dist/character/index.js";
import { MarkerTag } from "../support/markerTags.js";


test("ITr2Renderable publishes Carbon's default and throwing required surface", () =>
{
  const renderable = new ITr2Renderable();
  assert.equal(getRegisteredConstructor("ITr2Renderable"), ITr2Renderable);
  assert.equal(renderable.IsVisible({}), true);
  assert.throws(() => renderable.GetBatches(), /ITr2Renderable\.GetBatches/u);
  assert.throws(() => renderable.HasTransparentBatches(), /ITr2Renderable\.HasTransparentBatches/u);
  assert.throws(() => renderable.GetSortValue(), /ITr2Renderable\.GetSortValue/u);
  assert.throws(() => renderable.GetPerObjectData(), /ITr2Renderable\.GetPerObjectData/u);

  for (const method of [ "GetBatches", "HasTransparentBatches", "GetSortValue", "GetPerObjectData" ])
  {
    assert.equal(MarkerTag("ITr2Renderable", method), "abstract");
  }
});

test("only Carbon renderable providers inherit the nominal identity", () =>
{
  assert.equal(BeClasses.DynamicCast(new EveEntity(), ITr2Renderable) !== null, false);
  assert.equal(BeClasses.DynamicCast(new Tr2Transform(), ITr2Renderable) !== null, true);
  assert.equal(BeClasses.DynamicCast(new EveSpaceObject2(), ITr2Renderable) !== null, true);
  assert.equal(BeClasses.DynamicCast(new EveChildCloud(), ITr2Renderable) !== null, true);
  assert.equal(BeClasses.DynamicCast(new Tr2InteriorPlaceable(), ITr2Renderable) !== null, true);
  assert.equal(BeClasses.DynamicCast(new Tr2SkinnedObject(), ITr2Renderable) !== null, true);
  assert.equal(BeClasses.DynamicCast({ GetBatches() {} }, ITr2Renderable) !== null, false);
});

test("batch collection calls the owned renderable contract directly", () =>
{
  const map = new TriRenderBatchMap([]);
  assert.throws(() => map.CollectFromRenderables([ {} ]), /GetPerObjectData/u);
});
