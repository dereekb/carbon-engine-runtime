import assert from "node:assert/strict";
import test from "node:test";
import {cjs} from "../../../npm/dist/core/CjsLibrary.js";
import {TriDevice} from "../../../npm/dist/trinity/index.js";
import {CopyConfiguration, ValidateConfiguration} from "../../../npm/dist/core/configurationValues.js";
import {blue, BlueResMan, BluePaths, BlueOS, BlueCallbackMan} from "../../../npm/dist/blue/index.js";

function fixture(t)
{
  const names = ["resMan", "paths", "os", "callbackMan"];
  const previous = Object.fromEntries(names.map(name => [name, blue[name]]));
  Object.assign(blue, {resMan:new BlueResMan(), paths:new BluePaths(), os:new BlueOS(), callbackMan:new BlueCallbackMan()});
  const events = [];
  t.mock.method(TriDevice.prototype, "PrepareDeviceResources", () => {});
  const initialize = blue.Initialize;
  t.mock.method(blue, "Initialize", async function()
  {
    events.push("blue");
    return initialize.call(this);
  });
  for (const name of ["sof", "audio", "character"])
    t.mock.method(cjs[name], "Initialize", async function() { events.push(name); return this; });
  t.after(async () =>
  {
    try { await cjs.Shutdown(); }
    finally { Object.assign(blue, previous); }
  });
  return {events, options:{callbackManUseWorkers:false}};
}

test("fileSources validation accepts plain rows and copying detaches their arrays", () =>
{
  const request = {fileSources:{res:[{root:"https://bytes.example/root/", indices:["https://indices.example/a.txt"]}]}};
  assert.equal(ValidateConfiguration(request), undefined);
  const copy = CopyConfiguration(request);
  assert.deepEqual(copy, request);
  copy.fileSources.res[0].indices.push("https://indices.example/b.txt");
  assert.equal(request.fileSources.res[0].indices.length, 1);
  assert.equal(ValidateConfiguration({fileSources:{res:[]}}), undefined);
  assert.equal(ValidateConfiguration({fileSources:{res:[{root:"https://bytes.example/", indices:[]}]}}), undefined);
});

test("malformed fileSources fail before backend acquisition or registration", async t =>
{
  const acquire = t.mock.method(cjs.backend, "Acquire", () => assert.fail("validation must precede backend acquisition"));
  const register = t.mock.method(blue.paths, "RegisterFileSystem", () => assert.fail("invalid sources register nothing"));
  for (const fileSources of [null, [], {res:{}}, {res:[null]}, {res:[{}]},
    {res:[{root:"relative/root"}]}, {res:[{root:"https://bytes.example/", storage:{}}]},
    {res:[{root:"https://bytes.example/", indices:"https://indices.example/a.txt"}]},
    {res:[{root:"https://bytes.example/", indices:["relative.txt"]}]},
    {"invalid key":[{root:"https://bytes.example/"}]}, {http:[{root:"https://bytes.example/"}]}])
  {
    await assert.rejects(cjs.Initialize({library:{fileSources}}), TypeError);
    await assert.rejects(cjs.AcquireBackend({library:{fileSources}}), TypeError);
  }
  assert.equal(acquire.mock.callCount(), 0);
  assert.equal(register.mock.callCount(), 0);
});

test("AcquireBackend accepts fileSources without loading indices or registering sources", async t =>
{
  const {events, options} = fixture(t);
  const request = t.mock.method(globalThis, "fetch", () => assert.fail("backend acquisition must not load files"));
  await cjs.AcquireBackend({...options, library:{fileSources:{res:[{root:"https://bytes.example/", indices:["https://indices.example/a.txt"]}]}}});
  assert.equal(blue.paths._resFileSystems.length, 0);
  assert.deepEqual(events, []);
  assert.equal(request.mock.callCount(), 0);
});

test("Initialize composes ordered sources and awaits cross-origin indices before Blue startup", async t =>
{
  const {events, options} = fixture(t);
  const calls = [];
  t.mock.method(globalThis, "fetch", async url =>
  {
    calls.push(url);
    if (url === "https://index-one.example/A.txt")
    {
      events.push("index-one");
      return new Response("res:/a.bin,Old.bin,old,1\n");
    }
    if (url === "https://index-two.example/B.txt")
    {
      assert.deepEqual(events, ["index-one"]);
      await new Promise(resolve => setImmediate(resolve));
      events.push("index-two");
      return new Response("res:/a.bin,Shard/New.bin,new,2\n");
    }
    if (url === "https://override.example/root/a.bin") return new Response(null, {status:404});
    if (url === "https://bytes.example/root/Shard/New.bin") return new Response(Uint8Array.of(7,8));
    assert.fail(`Unexpected fixture request: ${url}`);
  });
  await cjs.Initialize({...options, library:{fileSources:{res:[
    {root:"https://override.example/root/"},
    {root:"https://bytes.example/root/", indices:["https://index-one.example/A.txt", "https://index-two.example/B.txt"]}
  ]}}});
  assert.deepEqual(events, ["index-one", "index-two", "blue", "sof", "audio", "character"]);
  const systems = blue.paths._resFileSystems;
  assert.equal(systems.length, 2);
  assert.equal(systems[0].FileExists("res:/a.bin"), false);
  assert.equal(systems[1].FileExists("res:/a.bin"), true);
  assert.equal(blue.paths.GetRemoteFileCache(), null, "source registration does not replace the singleton local-query cache");
  const result = await blue.paths.GetStreamFromPath("res:/a.bin", {accept:["bytes"]});
  assert.deepEqual(Array.from(result.data), [7,8]);
  assert.deepEqual(calls, ["https://index-one.example/A.txt", "https://index-two.example/B.txt",
    "https://override.example/root/a.bin", "https://bytes.example/root/Shard/New.bin"]);
});

test("unindexed source order stops at the first success and other protocols stay separate", async t =>
{
  const {options} = fixture(t);
  const calls = [];
  t.mock.method(globalThis, "fetch", async url => { calls.push(url); return new Response(Uint8Array.of(3)); });
  await cjs.Initialize({...options, library:{fileSources:{res:[{root:"https://first.example/"}, {root:"https://second.example/"}],
    app:[{root:"https://app.example/"}]}}});
  assert.equal(blue.paths.FileExists("res:/a.bin"), false);
  assert.deepEqual(Array.from((await blue.paths.GetStreamFromPath("res:/a.bin", {accept:["bytes"]})).data), [3]);
  await blue.paths.GetStreamFromPath("app:/b.bin", {accept:["bytes"]});
  assert.deepEqual(calls, ["https://first.example/a.bin", "https://app.example/b.bin"]);
  await assert.rejects(blue.paths.GetStreamFromPath("https://unrelated.example/x", {accept:["bytes"]}), /^Error: BePaths: no file system serves "https:" \(https:\/\/unrelated\.example\/x\)\.$/u);
});

test("missing startup index rejects before Blue and domain initialization", async t =>
{
  const {events, options} = fixture(t);
  t.mock.method(globalThis, "fetch", async () => new Response(null, {status:404}));
  await assert.rejects(cjs.Initialize({...options, library:{fileSources:{res:[{root:"https://bytes.example/", indices:["https://indices.example/missing.txt"]}]}}}),
    /^Error: File index does not exist: https:\/\/indices.example\/missing.txt$/u);
  assert.deepEqual(events, []);
  assert.equal(blue.paths._resFileSystems.length, 0);
});
