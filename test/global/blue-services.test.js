import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { classDonorComments } from "../../scripts/lib/carbon-donor-comments.js";
import assert from "node:assert/strict";
import test from "node:test";
import { blue, CjsBlue, BlueOS, BlueResMan, BlueClasses, BluePaths, BlueCallbackMan } from "../../npm/dist/blue/index.js";
import { CjsBlueDesMan } from "../../npm/dist/blue/exposure/CjsBlueDesMan.js";
import { CjsBlueTraversal } from "../../npm/dist/blue/services/CjsBlueTraversal.js";
import * as blueModule from "../../npm/dist/blue/blue.js";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import { getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import { CjsLibrary } from "../../npm/dist/core/CjsLibrary.js";
import { CjsWwiseSoundEngineStub } from "../../npm/dist/global/audio/CjsWwiseSoundEngineStub.js";
import { AudGameObjResource } from "../../npm/dist/audio/trinity/audio/AudGameObjResource.js";

/** The src/blue folder each named module lives in. */
const SOURCE_FOLDER = { BlueResMan: "resman", CjsLoadingObject: "resman", BlueAsyncRes: "resman", MotherLode: "resman", BlueClasses: "exposure", blue: "." };

test("Blue composition owns the resource manager and the one holder keeps inert shared registries", () =>
{
  assert.throws(() => new CjsBlue(), /singleton/);
  assert.equal(CjsBlue.instance, blue);
  const value = blue;
  assert.equal(blue.resMan.constructor, BlueResMan);
  assert.equal(value.classes.constructor, BlueClasses);
  assert.equal(value.paths.constructor, BluePaths);
  assert.equal(value.os.constructor, BlueOS);
  assert.equal(value.enums, blue.enums);
  assert.equal(value.sof, null);
  assert.equal(value.audio.constructor, CjsWwiseSoundEngineStub);
  assert.equal(value.audio._initialized, false);
  assert.equal(value.os.IsRegisteredForTicks(value.resMan), false);
  assert.equal(value.os.GetInfo().pumpTicksTotal, 0);
  assert.equal(blue.resMan.workerLoader.worker, null);
  assert.equal(blue.resMan.GetPendingLoads(), 0);
  for (const [Class, name, donor] of [[BlueResMan, "BlueResMan", "BlueResMan"], [BlueClasses, "BlueClasses", "BlueClasses"]])
  {
    assert.equal(getRegisteredClassName(Class), name);
    assert.equal(getRegisteredConstructor(name), Class);
    const source = readFileSync(new URL(`../../src/blue/${SOURCE_FOLDER[name]}/${name}.js`, import.meta.url), "utf8");
    const declared = classDonorComments(source).find(c => c.name === name);
    assert.deepEqual(declared.entries.map(e => [e.kind, e.name]), [["Carbon", donor]]);
  }
});

test("Blue Fetch routes DNA and preserves resource requests and results", async t =>
{
  const value = blue, options = {privateOption: {}}, result = {};
  const previous = { resMan: blue.resMan, sof: blue.sof };
  t.after(() => Object.assign(blue, previous));
  const calls = [];
  value.resMan = {Fetch(input, received) { calls.push(["resource", input, received]); return result; }};
  value.sof = {BuildFromDNA(input, received) { calls.push(["sof", input, received]); return result; }};
  for (const dna of ["chjita:caldarinavy:caldari", "mdeha01:deathless:deathless:layout?deathless_hangar"])
  {
    assert.equal(await value.Fetch(dna, options), result);
    assert.deepEqual(calls.pop(), ["sof", dna, options]);
  }
  for (const resource of ["res:/thing:black:part", "dynamic:/inspacevideos:a:b", "http://localhost:5510/a:b", "res:\\thing:a:b", "hull:faction", {path: "res:/x.black"}])
  {
    assert.equal(await value.Fetch(resource, options), result);
    assert.deepEqual(calls.pop(), ["resource", resource, options]);
  }
  const failure = new Error("provider failure");
  value.resMan = {Fetch() { throw failure; }};
  await assert.rejects(value.Fetch("res:/x.black"), error => error === failure);
});

function startupFixture(t)
{
  const keys = [ "resMan", "paths", "os", "callbackMan", "desMan", "traversal", "sof", "characterLibrary", "audio" ];
  const previous = Object.fromEntries(keys.map(key => [ key, blue[key] ]));
  const useWorkers = BlueCallbackMan.useWorkers;
  Object.assign(blue, {
    resMan: new BlueResMan(),
    paths: new BluePaths(),
    os: new BlueOS(),
    callbackMan: new BlueCallbackMan(),
    desMan: new CjsBlueDesMan(),
    traversal: new CjsBlueTraversal(),
    sof: null,
    characterLibrary: null,
    audio: new CjsWwiseSoundEngineStub()
  });
  BlueCallbackMan.useWorkers = false;
  t.after(() =>
  {
    Object.assign(blue, previous);
    BlueCallbackMan.useWorkers = useWorkers;
  });
}

test("explicit Blue startup awaits supplied domains and keeps its core services", async t =>
{
  startupFixture(t);
  const core = [ blue.resMan, blue.paths, blue.os, blue.callbackMan, blue.desMan, blue.traversal ];
  let enter, release;
  const entered = new Promise(resolve =>
  {
    enter = resolve;
  });
  const waiting = new Promise(resolve =>
  {
    release = resolve;
  });
  const result = {}, options = { marker: {} };
  const calls = [];
  const sof = {
    async Initialize(received)
    {
      assert.equal(received, blue);
      enter();
      await waiting;
    },
    async BuildFromDNA(value, received)
    {
      calls.push([ value, received ]);
      return result;
    }
  };
  const started = blue.Initialize({ sof });
  await entered;
  assert.equal(blue.audio._initialized, false);
  assert.equal(blue.os._tickers.filter(row => row.cookie === "BeResMan").length, 1);
  assert.equal(blue.os._tickers.filter(row => row.cookie === "BeCallbackMan").length, 1);
  release();
  assert.equal(await started, blue);
  assert.deepEqual([ blue.resMan, blue.paths, blue.os, blue.callbackMan, blue.desMan, blue.traversal ], core);
  assert.equal(blue.sof, sof);
  assert.equal(blue.characterLibrary, null);
  assert.equal(blue.audio._initialized, true);
  assert.equal(blue.resMan.GetPendingLoads(), 0);
  assert.equal(await new CjsLibrary().Fetch("a:b:c", options), result);
  assert.deepEqual(calls, [[ "a:b:c", options ]]);
});

test("supplied audio and character services initialize through Blue and share its audio slot", async t =>
{
  startupFixture(t);
  const calls = [];
  const audio = {
    async Initialize(received)
    {
      assert.equal(received, blue);
      calls.push("audio");
    }
  };
  const characterLibrary = {
    async Initialize(received)
    {
      assert.equal(received, blue);
      await Promise.resolve();
      calls.push("character");
    }
  };
  await blue.Initialize({ audio, characterLibrary });
  assert.deepEqual(calls, [ "character", "audio" ]);
  assert.equal(blue.characterLibrary, characterLibrary);
  assert.equal(AudGameObjResource.backend, audio);
  assert.equal(blue.sof, null);
  AudGameObjResource.backend = null;
  assert.equal(blue.audio.constructor, CjsWwiseSoundEngineStub);
  assert.equal(AudGameObjResource.backend, blue.audio);
});

test("a domain startup failure propagates without undoing completed child startup", async t =>
{
  startupFixture(t);
  const failure = new Error("SOF startup failed");
  const sof = {
    async Initialize()
    {
      throw failure;
    }
  };
  const audio = blue.audio;
  await assert.rejects(blue.Initialize({ sof }), error => error === failure);
  assert.equal(blue.sof, sof);
  assert.equal(blue.audio, audio);
  assert.equal(audio._initialized, false);
  assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), true);
  assert.equal(blue.os.IsRegisteredForTicks(blue.callbackMan._ticker), true);
  assert.equal(blue.desMan._traversal, blue.traversal);
});

test("the retired service installer is absent", () =>
{
  assert.equal("installBlueServices" in blueModule, false);
});

for (const entry of ["BlueResMan", "CjsLoadingObject", "BlueAsyncRes", "MotherLode", "BlueClasses", "blue"])
{
  test(`native ESM accepts resource entry order: ${entry}`, () =>
  {
    const first = new URL(`../../src/blue/${SOURCE_FOLDER[entry]}/${entry}.js`, import.meta.url).href;
    const holder = new URL("../../src/blue/index.js", import.meta.url).href;
    const program = `import ${JSON.stringify(first)};
import { blue } from ${JSON.stringify(holder)};
if (!blue.resMan || blue.resMan.GetPendingLoads() !== 0) throw new Error("inert manager missing");`;
    const child = spawnSync(process.execPath, ["--input-type=module", "--eval", program], { encoding: "utf8", timeout: 10000, windowsHide: true });
    assert.equal(child.status, 0, child.stderr || child.error?.message);
  });
}
