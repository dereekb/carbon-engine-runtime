import assert from "node:assert/strict";
import test from "node:test";
import { BlueResMan } from "../../npm/dist/blue/resman/BlueResMan.js";
import { BlueOS } from "../../npm/dist/blue/services/BlueOS.js";

test("resMan owns its explicit startup tick without replacing its queues", async t =>
{
  const resMan = new BlueResMan(), os = new BlueOS();
  const queues = resMan._threadQueues.slice(), cache = resMan.loadObjectCache;
  assert.equal(os.IsRegisteredForTicks(resMan), false);
  const update = t.mock.method(resMan, "Update", () => {});
  const startup = t.mock.method(cache, "Startup");
  assert.equal(await resMan.Initialize({ os }), resMan);
  assert.equal(os.IsRegisteredForTicks(resMan), true);
  assert.equal(startup.mock.callCount(), 1);
  assert.equal(resMan.loadObjectCache, cache);
  assert.deepEqual(resMan._threadQueues, queues);
  os.PumpOS();
  assert.equal(update.mock.callCount(), 1);
});

test("resMan startup registers before starting its load-object cache", async t =>
{
  const resMan = new BlueResMan(), events = [], os = new BlueOS();
  t.mock.method(os, "RegisterForTicks", (object, cookie) =>
  {
    assert.equal(object, resMan);
    assert.equal(cookie, "BeResMan");
    events.push("register");
  });
  t.mock.method(resMan.loadObjectCache, "Startup", () => events.push("cache"));
  await resMan.Initialize({ os });
  assert.deepEqual(events, ["register", "cache"]);
});

test("resMan startup propagates registration failure without compensation", async t =>
{
  const resMan = new BlueResMan(), failure = new Error("tick registration failed");
  t.mock.method(resMan.loadObjectCache, "Startup", () => assert.fail("registration did not finish"));
  const os = {
    RegisterForTicks()
    {
      throw failure;
    }
  };
  await assert.rejects(async () => resMan.Initialize({ os }), error => error === failure);
});
