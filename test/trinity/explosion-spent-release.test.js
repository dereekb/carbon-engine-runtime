import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import "../../npm/dist/audio/index.js";
import { EveChildContainer, EveChildExplosion, EveChildMesh, EveChildUpdateParams, EveUpdateContext, Tr2Mesh } from "../../npm/dist/trinity/index.js";
import { mat4 } from "../../npm/dist/global/math/mat4.js";

const desMan = blue.desMan;

/** A child that draws `mesh`. */
function drawing(mesh)
{
  const child = new EveChildMesh();
  child.mesh = mesh;
  return child;
}

/** A playing explosion with `count` spawned copies: each has a child of its own, whose mesh it shares with the shared child. */
async function playing(count)
{
  await desMan.Initialize(blue);
  const explosion = new EveChildExplosion(), shared = new EveChildContainer(), source = new EveChildContainer();
  const system = new Tr2Mesh();
  shared.objects.Append(drawing(system));
  source.objects.Append(drawing(system));
  explosion.localExplosionShared = shared;
  explosion.localExplosion = source;
  explosion.Play();
  for (let i = 0; i < count; i++) explosion.SpawnLocalExplosion(mat4.create());
  const copies = [ ...explosion.objects ].filter(child => child !== shared);
  const own = copies.map(copy => copy.objects[0]);
  // the copier aliases the shared mesh, as it does the particle systems the files' emitters share
  for (const child of own) assert.equal(child.mesh, system);
  return { explosion, shared, system, copies, own };
}

/** Runs passes until nothing is left to end. */
function settle()
{
  for (let i = 0; i < 20; i++) desMan.ProcessPendingDeletes();
}

const ended = object => object.IsDestructed();

test("copies dropped for the wreck end at the next passes, with no scene-wide walk due, and what they share lives on", async () =>
{
  const { explosion, shared, system, copies, own } = await playing(3);
  const waiting = desMan.GetClaimsWaiting();
  explosion.wreckSwitchTime = 1;
  explosion.globalDuration = 1;
  explosion.totalDuration = 100;
  explosion.playTime = 2;
  explosion.UpdateSyncronous(new EveUpdateContext(), new EveChildUpdateParams());
  assert.deepEqual([ ...explosion.objects ], [ shared ]);
  assert.equal(desMan.GetClaimsWaiting(), waiting);
  settle();
  assert.deepEqual([ ...copies, ...own ].map(ended), Array(6).fill(true));
  assert.deepEqual([ explosion, shared, system, explosion.localExplosion ].map(ended), [ false, false, false, false ]);
});

test("Stop ends the copies and keeps the shared child, which the explosion still holds", async () =>
{
  const { explosion, shared, system, copies, own } = await playing(2);
  const waiting = desMan.GetClaimsWaiting();
  explosion.Stop();
  assert.equal(explosion.objects.length, 0);
  assert.equal(desMan.GetClaimsWaiting(), waiting);
  settle();
  assert.deepEqual([ ...copies, ...own ].map(ended), Array(4).fill(true));
  assert.deepEqual([ explosion, shared, system ].map(ended), [ false, false, false ]);
});

test("one scoped walk serves every entry of its boundary that was waiting", async () =>
{
  const { explosion, copies } = await playing(12);
  const walk = desMan._ClaimBoundary;
  let walks = 0;
  desMan._ClaimBoundary = function (boundary) { if (boundary === explosion) walks++; return walk.call(this, boundary); };
  const limit = desMan.maxTimeForPendingDeletes;
  desMan.maxTimeForPendingDeletes = 0;
  try
  {
    explosion.Stop();
    settle();
  }
  finally
  {
    delete desMan._ClaimBoundary;
    desMan.maxTimeForPendingDeletes = limit;
  }
  assert.deepEqual(copies.map(ended), Array(12).fill(true));
  // one for the copies, one for what they let go, and one a level below
  assert.ok(walks <= 4, `${walks} walks`);
});
