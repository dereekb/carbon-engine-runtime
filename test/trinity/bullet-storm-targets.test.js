// A storm's targets are ships that belong to the scene (EveChildBulletStorm.h:103-107): letting go of one, or ending
// with one still listed, leaves the ship alone.
import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import "../../npm/dist/audio/index.js";
import { EveChildBulletStorm, EveEffectRoot2, EveShip2, EveSpaceScene } from "../../npm/dist/trinity/index.js";

/** A scene with a source, two targets and a storm between them. */
async function firing(t)
{
  await blue.desMan.Initialize(blue);
  const scene = new EveSpaceScene(), source = new EveShip2(), targets = [ new EveShip2(), new EveShip2() ];
  const root = new EveEffectRoot2(), storm = new EveChildBulletStorm();
  blue.scenes.Add(scene);
  t.after(() => blue.scenes.Remove(scene));
  for (const object of [ source, ...targets, root ]) scene.objects.Append(object);
  storm.sourceObject = source;
  for (const target of targets) storm.targetObjects.Append(target);
  root.effectChildren.Append(storm);
  return { scene, source, targets, root, storm };
}

test("a storm that ends with its root leaves its source and targets alive", async t =>
{
  const { scene, source, targets, root, storm } = await firing(t);
  const waiting = blue.desMan.GetClaimsWaiting();
  scene.objects.Remove(scene.objects.FindKey(root));
  assert.equal(storm.IsDestructed(), true);
  assert.deepEqual([ source, ...targets ].map(ship => ship.IsDestructed()), [ false, false, false ]);
  assert.deepEqual([ source, ...targets ].map(ship => ship.IsPendingDestruct()), [ false, false, false ]);
  assert.equal(blue.desMan.GetClaimsWaiting(), waiting);
});

test("a target taken off a live storm's list is left alone", async t =>
{
  const { targets, storm } = await firing(t);
  const waiting = blue.desMan.GetClaimsWaiting();
  storm.targetObjects.Remove(storm.targetObjects.FindKey(targets[0]));
  assert.deepEqual([ ...storm.targetObjects ], [ targets[1] ]);
  assert.equal(targets[0].IsPendingDestruct(), false);
  assert.equal(blue.desMan.GetClaimsWaiting(), waiting);
});

test("a target the scene removes still ends while a storm lists it", async t =>
{
  const { scene, targets, storm } = await firing(t);
  scene.objects.Remove(scene.objects.FindKey(targets[0]));
  assert.equal(targets[0].IsDestructed(), true);
  assert.equal(storm.IsDestructed(), false);
});
