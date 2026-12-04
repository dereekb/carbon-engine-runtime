import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { EveSOF } from "../../../src/sof/EveSOF.js";
import { blue } from "../../../src/blue/index.js";
import { installSofResMan, sofCatalogue } from "../../support/sofResMan.js";

test("SOF exposes only the plain asynchronous entry names", () =>
{
  const sof = new EveSOF();
  for (const name of [ "InitializeAsync", "BuildAsync", "BuildValuesAsync", "BuildValuesFromDNAAsync", "LoadDataAsync", "BuildFromDNAAsync" ])
  {
    assert.equal(name in sof, false, name);
  }
});

test("Initialize takes the supplied paths service and invalidates previous existence answers", async () =>
{
  const sof = new EveSOF();
  const calls = [];
  const paths = {
    FileExists(path)
    {
      calls.push(path);
      return path === "res:/present.dds";
    }
  };
  sof._existingFilesCache.set("res:/present.dds", false);
  const initialized = sof.Initialize({ paths });
  assert.ok(initialized instanceof Promise);
  assert.equal(await initialized, sof);
  assert.equal(sof._existingFilesCache.size, 0);
  assert.equal(sof._GetResourceExists()("res:/present.dds"), true);
  assert.equal(sof._GetResourceExists()("res:/absent.dds"), false);
  assert.deepEqual(calls, [ "res:/present.dds", "res:/absent.dds" ]);
});

test("Initialize joins monolithic readiness and plain LoadData remains an explicit reload", async () =>
{
  let finish;
  const ready = new Promise(resolve =>
  {
    finish = resolve;
  });
  const reads = installSofResMan(() => ready).requests;
  const sof = await new EveSOF().Register({ dataPath: "res:/sof/startup.black" });
  let settled = false;
  const first = sof.Initialize(blue).then(value =>
  {
    settled = true;
    return value;
  });
  const second = sof.Initialize(blue);
  await nextTurn();
  assert.equal(settled, false);
  assert.deepEqual(reads, [ "res:/sof/startup.black" ]);
  finish(sofCatalogue({ generic: {}, hull: [], faction: [], race: [], material: [], pattern: [], layout: [] }));
  assert.equal(await first, sof);
  assert.equal(await second, sof);
  await sof.Initialize(blue);
  assert.equal(reads.length, 1);
  assert.equal(await sof.LoadData("res:/sof/startup.black"), true);
  assert.equal(reads.length, 2);
});

test("Initialize retains retry after a rejected catalogue read", async () =>
{
  let attempts = 0;
  const failure = new Error("catalog unavailable");
  installSofResMan(() =>
  {
    attempts++;
    if (attempts === 1) throw failure;
    return sofCatalogue({ generic: {}, hull: [], faction: [], race: [], material: [], pattern: [], layout: [] });
  });
  const sof = await new EveSOF().Register({ dataPath: "res:/sof/retry.black" });
  await assert.rejects(sof.Initialize(blue), error => error.cause === failure);
  assert.equal(await sof.Initialize(blue), sof);
  assert.equal(attempts, 2);
});

test("lazy startup keeps generic-only readiness and query-specific force options", async () =>
{
  const reads = [];
  const sof = await new EveSOF().Register({ lazyData: {
    source: async path =>
    {
      reads.push(path);
      assert.equal(path, "res:/dx9/model/spaceobjectfactory/generic.black");
      return {};
    }
  } });
  await sof.Initialize(blue);
  assert.equal(reads.length, 1);
  await sof.GetGenericData();
  assert.equal(reads.length, 1);
  await sof.GetGenericData({ catalog: { force: true } });
  assert.equal(reads.length, 2);
});
