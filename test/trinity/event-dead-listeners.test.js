import assert from "node:assert/strict";
import test from "node:test";
import v8 from "node:v8";
import vm from "node:vm";

import { Tr2Event } from "../../npm/dist/trinity/core/Tr2Event.js";
import { TriTextureRes } from "../../npm/dist/trinity/resources/texture/TriTextureRes.js";
import { Tr2Effect, TriTextureParameter } from "../../npm/dist/trinity/shader/index.js";

// Ours: a Tr2Event holds its owners weakly, and only Broadcast used to drop a collected owner's entry. A shared texture
// that has settled never broadcasts again, so every texture parameter that ever listened to it left an entry there,
// and Register's duplicate check scanned them all (scene-director's Afterlife: 4,000 owners a wave, 5 waves, gave
// 20,000 entries with 0-1 owners alive, and 157 -> 473 ms of Register a wave).

/** A forced collection: node's own when run with --expose-gc, else V8's, exposed for this process. */
const gc = typeof globalThis.gc === "function" ? globalThis.gc : (v8.setFlagsFromString("--expose-gc"), vm.runInNewContext("gc"));

/** A WeakRef made in this job keeps its target until the job ends, so collect on a later turn. */
async function collect()
{
  await new Promise(resolve => setImmediate(resolve));
  gc();
  await new Promise(resolve => setImmediate(resolve));
  gc();
}

/** Counts WeakRef.deref calls while `run` runs: the work Register does over the list. */
function countDerefs(run)
{
  const deref = WeakRef.prototype.deref;
  let count = 0;
  WeakRef.prototype.deref = function()
  {
    count += 1;
    return deref.call(this);
  };
  try
  {
    run();
  }
  finally
  {
    WeakRef.prototype.deref = deref;
  }
  return count;
}

const live = event => event.listeners.filter(entry => entry.owner.deref() !== undefined).length;

test("an event that never broadcasts stays bounded as its owners are collected, and Register does not slow with them", async t =>
{
  const WAVE = 4000, WAVES = 5;
  const event = new Tr2Event();
  const callback = function() {};
  const derefs = [];
  for (let wave = 0; wave < WAVES; wave += 1)
  {
    let owners = Array.from({ length: WAVE }, () => ({}));
    const started = performance.now();
    derefs.push(countDerefs(() =>
    {
      for (const owner of owners) event.RegisterListener(owner, callback);
    }));
    t.diagnostic(`wave ${wave + 1}: ${event.listeners.length} entries, ${derefs[wave]} derefs, ${(performance.now() - started).toFixed(1)} ms`);
    assert.equal(live(event), WAVE, "this wave's owners are all listed");
    assert.ok(event.listeners.length <= 2 * WAVE, `at most twice the live owners (${event.listeners.length})`);
    owners = null;
    await collect();
  }
  // Register's work is O(1) amortized: a compaction costs the list once, and the list doubles past the live count
  // before the next. Before, each Register scanned every entry: about WAVE * WAVE * wave derefs a wave.
  for (const count of derefs) assert.ok(count <= 4 * WAVE, `derefs a wave stay linear in the wave (${derefs.join(", ")})`);
  assert.ok(event.listeners.length <= 2 * WAVE, `the list never holds the collected waves (${event.listeners.length})`);
  assert.ok(live(event) <= 1, "the last wave is collected");

  // A broadcast drops what is left.
  event.Broadcast();
  assert.equal(event.listeners.length, live(event));
});

test("Register, Unregister and Broadcast keep their rules", () =>
{
  const event = new Tr2Event();
  const calls = [];
  const a = { name: "a" }, b = { name: "b" };
  const first = function(value) { calls.push(`${this.name}.first ${value}`); };
  const second = function(value) { calls.push(`${this.name}.second ${value}`); };

  event.RegisterListener(a, first);
  event.RegisterListener(a, second);
  event.RegisterListener(b, first);
  assert.throws(() => event.RegisterListener(a, first), /already registered/);
  assert.throws(() => event.RegisterListener(a, second), /already registered/);

  event.Broadcast(1);
  assert.deepEqual(calls, [ "a.first 1", "a.second 1", "b.first 1" ], "in registration order, with the owner as this");

  event.UnregisterListener(a, first);
  assert.throws(() => event.UnregisterListener(a, first), /unregistered listener/);
  event.RegisterListener(a, first);
  calls.length = 0;
  event.Broadcast(2);
  assert.deepEqual(calls, [ "a.second 2", "b.first 2", "a.first 2" ]);

  event.UnregisterListener(a);
  assert.throws(() => event.UnregisterListener(a), /unregistered listener/);
  event.RegisterListener(a, second);
  calls.length = 0;
  event.Broadcast(3);
  assert.deepEqual(calls, [ "b.first 3", "a.second 3" ]);

  const inner = {};
  event.RegisterListener(inner, function() { assert.throws(() => event.RegisterListener({}, first), /while broadcasting/); });
  event.Broadcast(4);
});

test("a collected owner's entries go at the next Unregister of all an owner's listeners", async () =>
{
  const event = new Tr2Event();
  const callback = function() {};
  const kept = {};
  event.RegisterListener(kept, callback);
  let dropped = Array.from({ length: 10 }, () => ({}));
  for (const owner of dropped) event.RegisterListener(owner, callback);
  dropped = null;
  await collect();
  const other = {};
  event.RegisterListener(other, callback);
  const before = event.listeners.length;
  event.UnregisterListener(other);
  // V8 may keep the loop's last owner alive (a register or context slot), so count what is left, not 1.
  assert.ok(event.listeners.length < before - 1, `collected entries went too (${before} -> ${event.listeners.length})`);
  assert.equal(event.listeners.every(entry => entry.owner.deref() !== undefined), true, "only live owners are left");
  assert.equal(event.listeners[0].owner.deref(), kept);
});

/** A material's two texture-change hooks, counted. */
function material()
{
  return { changes: 0, ResourceChanged() { this.changes += 1; }, MarkConstantBuffersDirty() {} };
}

test("a texture parameter stops listening to its texture when its last material lets go, and listens again when added", () =>
{
  const texture = new TriTextureRes();
  const event = texture.OnTextureChange();
  const parameter = new TriTextureParameter();
  parameter.SetResource(texture);
  const first = material(), second = material();
  parameter.OnAddedToMaterial(first);
  parameter.OnAddedToMaterial(second);
  const listening = () => event.listeners.filter(entry => entry.owner.deref() === parameter).length;
  assert.equal(listening(), 1);

  parameter.OnRemovedFromMaterial(first);
  assert.equal(listening(), 1, "a material still uses it");
  event.Broadcast();
  assert.equal(second.changes, 1);

  parameter.OnRemovedFromMaterial(second);
  assert.equal(listening(), 0, "no material: nothing to tell, so no entry on the texture");

  parameter.OnAddedToMaterial(first);
  assert.equal(listening(), 1);
  const before = first.changes;
  event.Broadcast();
  assert.equal(first.changes, before + 1, "a texture change reaches the material again");
});

test("an effect's teardown takes its texture parameters off their textures' events", () =>
{
  const texture = new TriTextureRes();
  const event = texture.OnTextureChange();
  const effect = new Tr2Effect(), peer = new Tr2Effect();
  const owned = new TriTextureParameter(), shared = new TriTextureParameter();
  owned.SetResource(texture);
  shared.SetResource(texture);
  effect.resources.Append(owned);
  effect.resources.Append(shared);
  peer.resources.Append(shared);
  owned.OnAddedToMaterial(effect);
  shared.OnAddedToMaterial(effect);
  shared.OnAddedToMaterial(peer);
  assert.equal(event.listeners.length, 2);

  effect.Destruct();
  assert.deepEqual(event.listeners.map(entry => entry.owner.deref()), [ shared ], "the peer still uses the shared one");
  peer.Destruct();
  assert.equal(event.listeners.length, 0);
});
