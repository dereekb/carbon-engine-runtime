import assert from "node:assert/strict";
import test from "node:test";
import * as Blue from "../../npm/dist/blue/index.js";
import { CjsBlueDesMan } from "../../npm/dist/blue/exposure/CjsBlueDesMan.js";

/** A stand-in scene that answers IsDestructed, as every graph root does. */
function scene(name = "")
{
  return { name, ended: false, IsDestructed() { return this.ended; } };
}

test("Blue exposes a scene list without starting host work", () =>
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

test("Add deduplicates by identity and keeps insertion order", () =>
{
  const scenes = new Blue.CjsBlueScenes();
  const first = scene("same");
  const second = scene("same");
  assert.equal(scenes.Add(first), undefined);
  assert.equal(scenes.Add(second), undefined);
  assert.equal(scenes.Add(first), undefined);
  assert.deepEqual(Array.from(scenes), [ first, second ]);
  assert.equal(Array.from(scenes)[0], first);
  assert.equal(Array.from(scenes)[1], second);
});

test("Remove ignores absent identities and adding again appends", () =>
{
  const scenes = new Blue.CjsBlueScenes();
  const first = scene();
  const second = scene();
  scenes.Add(first);
  scenes.Add(second);
  assert.equal(scenes.Remove(scene()), undefined);
  assert.deepEqual(Array.from(scenes), [ first, second ]);
  assert.equal(scenes.Remove(first), undefined);
  assert.deepEqual(Array.from(scenes), [ second ]);
  assert.equal(scenes.Remove(first), undefined);
  scenes.Add(first);
  const result = Array.from(scenes);
  assert.equal(result[0], second);
  assert.equal(result[1], first);
});

test("Update drops ended scenes and keeps the order of the rest", () =>
{
  const scenes = new Blue.CjsBlueScenes();
  const a = scene("a"), b = scene("b"), c = scene("c");
  scenes.Add(a);
  scenes.Add(b);
  scenes.Add(c);
  scenes.Update();
  assert.deepEqual(Array.from(scenes), [ a, b, c ]);
  b.ended = true;
  scenes.Update();
  assert.deepEqual(Array.from(scenes), [ a, c ]);
});

test("scene iteration reads current membership without a copied snapshot", () =>
{
  const scenes = new Blue.CjsBlueScenes();
  const first = scene();
  const second = scene();
  scenes.Add(first);
  const iterator = scenes[Symbol.iterator]();
  assert.equal(iterator.next().value, first);
  scenes.Add(second);
  assert.equal(iterator.next().value, second);
  assert.equal(iterator.next().done, true);
});

test("scene lists are independent and removing does not end a scene", () =>
{
  const first = new Blue.CjsBlueScenes();
  const second = new Blue.CjsBlueScenes();
  let ended = 0;
  const held = {
    Destruct()
    {
      ended++;
    }
  };
  first.Add(held);
  assert.deepEqual(Array.from(second), []);
  assert.deepEqual(Array.from(Blue.blue.scenes), []);
  first.Remove(held);
  assert.equal(ended, 0);
  assert.deepEqual(Array.from(first), []);
});

test("desMan retains the supplied list and observes later additions", async () =>
{
  // The one blue, as the desMan's Initialize reads it; this manager is a fresh one.
  const holder = Blue.blue;
  const manager = new CjsBlueDesMan();
  await manager.Initialize(holder);
  assert.equal(manager._scenes, holder.scenes);
  const added = scene();
  holder.scenes.Add(added);
  assert.equal(Array.from(manager._scenes)[0], added);
  holder.scenes.Remove(added);
  assert.deepEqual(Array.from(manager._scenes), []);
  assert.equal(holder.os.GetInfo().pumpTicksTotal, 0);
  assert.equal(holder.os.IsRegisteredForTicks(manager), false);
});
