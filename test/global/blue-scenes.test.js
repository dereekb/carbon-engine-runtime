import assert from "node:assert/strict";
import test from "node:test";
import * as Blue from "../../src/blue/index.js";
import { CjsBlueDesMan } from "../../src/blue/exposure/CjsBlueDesMan.js";

test("Blue exposes an inert scene registry without starting host work", () =>
{
  assert.equal(typeof Blue.CjsBlueScenes, "function");
  assert.equal(Blue.blue.scenes.constructor, Blue.CjsBlueScenes);
  assert.deepEqual(Array.from(Blue.blue.scenes), []);
  assert.equal(Blue.blue.os.GetInfo().pumpTicksTotal, 0);
  assert.equal(Blue.blue.os.IsRegisteredForTicks(Blue.blue.scenes), false);
  assert.equal(Blue.blue.os.IsRegisteredForTicks(Blue.blue.resMan), false);
  assert.equal(Blue.blue.os.IsRegisteredForTicks(Blue.BeCallbackMan._ticker), false);
  assert.equal(Blue.blue.desMan._scenes, null);
});

test("scene registration deduplicates by identity and keeps insertion order", () =>
{
  const scenes = new Blue.CjsBlue().scenes;
  const first = { name: "same" };
  const second = { name: "same" };
  assert.equal(scenes.Register(first), undefined);
  assert.equal(scenes.Register(second), undefined);
  assert.equal(scenes.Register(first), undefined);
  assert.deepEqual(Array.from(scenes), [ first, second ]);
  assert.equal(Array.from(scenes)[0], first);
  assert.equal(Array.from(scenes)[1], second);
});

test("scene removal ignores absent identities and re-registration appends", () =>
{
  const scenes = new Blue.CjsBlue().scenes;
  const first = {};
  const second = {};
  scenes.Register(first);
  scenes.Register(second);
  assert.equal(scenes.Unregister({}), undefined);
  assert.deepEqual(Array.from(scenes), [ first, second ]);
  assert.equal(scenes.Unregister(first), undefined);
  assert.deepEqual(Array.from(scenes), [ second ]);
  assert.equal(scenes.Unregister(first), undefined);
  scenes.Register(first);
  const result = Array.from(scenes);
  assert.equal(result[0], second);
  assert.equal(result[1], first);
});

test("scene iteration reads current membership without a copied snapshot", () =>
{
  const scenes = new Blue.CjsBlue().scenes;
  const first = {};
  const second = {};
  scenes.Register(first);
  const iterator = scenes[Symbol.iterator]();
  assert.equal(iterator.next().value, first);
  scenes.Register(second);
  assert.equal(iterator.next().value, second);
  assert.equal(iterator.next().done, true);
});

test("scene holders are independent and unregistering does not end a scene", () =>
{
  const first = new Blue.CjsBlue().scenes;
  const second = new Blue.CjsBlue().scenes;
  let ended = 0;
  const scene = {
    Destruct()
    {
      ended++;
    }
  };
  first.Register(scene);
  assert.deepEqual(Array.from(second), []);
  assert.deepEqual(Array.from(Blue.blue.scenes), []);
  first.Unregister(scene);
  assert.equal(ended, 0);
  assert.deepEqual(Array.from(first), []);
});

test("desMan retains the supplied registry and observes later registration", async () =>
{
  const holder = new Blue.CjsBlue();
  holder.traversal = Blue.blue.traversal;
  const manager = new CjsBlueDesMan();
  await manager.Initialize(holder);
  assert.equal(manager._scenes, holder.scenes);
  const scene = {};
  holder.scenes.Register(scene);
  assert.equal(Array.from(manager._scenes)[0], scene);
  holder.scenes.Unregister(scene);
  assert.deepEqual(Array.from(manager._scenes), []);
  assert.equal(holder.os.GetInfo().pumpTicksTotal, 0);
  assert.equal(holder.os.IsRegisteredForTicks(manager), false);
});
