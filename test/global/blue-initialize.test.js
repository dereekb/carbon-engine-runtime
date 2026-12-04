import assert from "node:assert/strict";
import test from "node:test";
import { blue, CjsBlue, BeCallbackMan, BlueCallbackMan } from "../../src/blue/index.js";

function isolated(log)
{
  const holder = new CjsBlue();
  for (const name of [ "callbackMan", "resMan", "desMan" ])
  {
    holder[name] = {
      async Initialize(received)
      {
        assert.equal(received, holder);
        log.push(name);
      }
    };
  }
  return holder;
}

test("Blue composition attaches one callback manager and does not initialize the desMan on import", () =>
{
  assert.equal(blue.callbackMan, BeCallbackMan);
  assert.equal(blue.desMan._traversal, null);
  assert.equal(blue.desMan._claimsPlan, null);
  assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), false);
  assert.equal(blue.audio._initialized, false);
});

test("Blue awaits each child in dependency order and retains its composed core instances", async () =>
{
  const log = [];
  const holder = isolated(log);
  const original = [ holder.callbackMan, holder.resMan, holder.desMan, holder.paths, holder.os ];
  let release;
  const wait = new Promise(resolve =>
  {
    release = resolve;
  });
  holder.callbackMan.Initialize = async received =>
  {
    assert.equal(received, holder);
    log.push("callback-start");
    await wait;
    log.push("callback-end");
  };
  const started = holder.Initialize();
  assert.deepEqual(log, [ "callback-start" ]);
  assert.equal(holder.audio._initialized, false);
  release();
  assert.equal(await started, holder);
  assert.deepEqual(log, [ "callback-start", "callback-end", "resMan", "desMan" ]);
  assert.deepEqual([ holder.callbackMan, holder.resMan, holder.desMan, holder.paths, holder.os ], original);
  assert.equal(holder.audio._initialized, true);
  assert.equal(holder.sof, null);
  assert.equal(holder.characterLibrary, null);
});

test("explicit SOF creation refuses an absent registry entry before starting children", async () =>
{
  const log = [];
  const holder = isolated(log);
  assert.equal(holder.classes.GetClassRegistration("EveSOF"), null);
  await assert.rejects(holder.Initialize({ sof: true }), /EveSOF.*registered/);
  assert.deepEqual(log, []);
});

test("SOF is created only on request, through the existing class registry", async () =>
{
  const log = [];
  let created = 0;
  class TestSof
  {
    constructor()
    {
      created++;
    }

    async Initialize(received)
    {
      assert.equal(received.sof, this);
      log.push("sof");
    }
  }
  blue.classes.RegisterClasses([ { name: "EveSOF", type: TestSof } ]);
  try
  {
    await isolated([]).Initialize();
    assert.equal(created, 0);
    const holder = isolated(log);
    await holder.Initialize({ sof: true });
    assert.equal(holder.sof.constructor, TestSof);
    assert.equal(created, 1);
    assert.deepEqual(log, [ "callbackMan", "resMan", "desMan", "sof" ]);
  }
  finally
  {
    blue.classes.UnregisterClasses([ { name: "EveSOF" } ]);
  }
});

test("supplied domain services receive Blue and complete before Initialize resolves", async () =>
{
  const log = [];
  const holder = isolated(log);
  const options = {};
  for (const name of [ "sof", "characterLibrary", "audio" ])
  {
    options[name] = {
      async Initialize(received)
      {
        assert.equal(received, holder);
        assert.equal(holder[name], this);
        await Promise.resolve();
        log.push(name);
      }
    };
  }
  await holder.Initialize(options);
  assert.deepEqual(log, [ "callbackMan", "resMan", "desMan", "sof", "characterLibrary", "audio" ]);
});

test("child failure propagates without invoking later children or restoring providers", async () =>
{
  const log = [];
  const holder = isolated(log);
  const error = new Error("resource startup failure");
  holder.resMan.Initialize = async () =>
  {
    throw error;
  };
  const sof = {
    async Initialize()
    {
      log.push("unexpected sof");
    }
  };
  await assert.rejects(holder.Initialize({ sof }), caught => caught === error);
  assert.equal(holder.sof, sof);
  assert.deepEqual(log, [ "callbackMan" ]);
});

test("explicit global startup initializes actual core owners without loading domains", async () =>
{
  const previous = BlueCallbackMan.useWorkers;
  BlueCallbackMan.useWorkers = false;
  try
  {
    assert.equal(await blue.Initialize(), blue);
    assert.equal(blue.callbackMan, BeCallbackMan);
    assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), true);
    assert.equal(blue.os.IsRegisteredForTicks(BeCallbackMan._ticker), true);
    assert.equal(blue.desMan._traversal, blue.traversal);
    assert.equal(blue.desMan._scenes, blue.scenes);
    assert.notEqual(blue.desMan._claimsPlan, null);
    assert.equal(blue.audio._initialized, true);
    assert.equal(blue.sof, null);
    assert.equal(blue.characterLibrary, null);
    assert.equal(blue.resMan.GetPendingLoads(), 0);
  }
  finally
  {
    BlueCallbackMan.useWorkers = previous;
  }
});
