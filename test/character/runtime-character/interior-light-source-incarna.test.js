import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2InteriorLightSource } from "../../../npm/dist/character/index.js";

test("Incarna light importance keeps the native scale/bias and unguarded distance formula", () =>
{
  const light = new Tr2InteriorLightSource();
  light.position.set([ 1, 2, 3 ]);
  light.radius = -5;
  light.importanceScale = 2;
  light.importanceBias = -3;
  assert.equal(light.GetImportanceScale(), 2);
  assert.equal(light.GetImportanceBias(), -3);
  assert.equal(light.GetCurrentViewImportance([ 4, 6, 3 ]), -1);
  assert.equal(light.GetCurrentViewImportance(light.position), Infinity);
  light.radius = 0;
  assert.ok(Number.isNaN(light.GetCurrentViewImportance(light.position)));
});

test("Incarna light bounds query returns one live view of the existing storage", () =>
{
  const light = new Tr2InteriorLightSource(), box = light.GetBoundingBox();
  assert.equal(light.GetBoundingBox(), box);
  assert.equal(box.min, light._boundsMin);
  assert.equal(box.max, light._boundsMax);
  assert.deepEqual(Array.from(box.min), [ -1, -1, -1 ]);
  assert.deepEqual(Array.from(box.max), [ 1, 1, 1 ]);
  light.position.set([ 2, 3, 4 ]);
  light.radius = 2;
  light.Initialize();
  assert.equal(light.GetBoundingBox(), box);
  assert.deepEqual(Array.from(box.min), [ 0, 1, 2 ]);
  assert.deepEqual(Array.from(box.max), [ 4, 5, 6 ]);
  light.position.set([ 3, 4, 5 ]);
  light.OnModified("position");
  assert.deepEqual(Array.from(box.min), [ 1, 2, 3 ]);
  assert.deepEqual(Array.from(box.max), [ 5, 6, 7 ]);
});

test("Incarna light empty resource/removal hooks preserve state and prepare returns true", () =>
{
  const light = new Tr2InteriorLightSource(), box = light.GetBoundingBox();
  light.radius = 4;
  const source = {};
  assert.equal(light.RebuildCachedData(source), undefined);
  assert.equal(light.ReleaseCachedData(source), undefined);
  assert.equal(light.ReleaseResources(0), undefined);
  assert.equal(light.RemoveFromScene(), undefined);
  assert.equal(light._OnPrepareResources(), true);
  assert.equal(light.radius, 4);
  assert.equal(light.GetBoundingBox(), box);
});

test("Incarna light states missing dirty-state and cell-volume integration explicitly", () =>
{
  const light = new Tr2InteriorLightSource();
  assert.throws(() => light.IsDirty(), /existing OnModified/);
  assert.throws(() => light.SetDirtyFlag(true), /existing OnModified/);
  assert.throws(() => light.AddToScene(), /existing OnModified/);
  assert.throws(() => light.TestCellIntersectionAndAdd(null), /spotlight volume/);
});
