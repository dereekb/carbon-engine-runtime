import assert from "node:assert/strict";
import test from "node:test";
import { LowLevelIOHook } from "../../../npm/dist/audio/trinity/audio/LowLevelIO/LowLevelIOHook.js";
import { AudSettings } from "../../../npm/dist/audio/generated/audio/AudSettings.js";
import { AudStaticDataRepository } from "../../../npm/dist/audio/trinity/audio/AudStaticDataRepository.js";
import { AudioBufferRes } from "../../../npm/dist/audio/resources/AudioBufferRes.js";
import { CjsBnkFormat } from "../../../npm/dist/resource/formats/bnk/CjsBnkFormat.js";
import { blue, BlueResMan, BluePaths, CjsBlueResFileSystemFetch } from "../../../npm/dist/blue/index.js";
import "../../support/frameLoop.js";

const u32 = value => [ value & 255, (value >>> 8) & 255, (value >>> 16) & 255, (value >>> 24) & 255 ];
const chunk = (tag, body) => [ ...new TextEncoder().encode(tag), ...u32(body.length), ...body ];
const bank = Uint8Array.from([
  ...chunk("BKHD", [ ...u32(135), ...u32(7), ...u32(0) ]),
  ...chunk("DIDX", [ ...u32(100), ...u32(0), ...u32(12) ]),
  ...chunk("DATA", [ ...new TextEncoder().encode("RIFF"), ...u32(4), ...new TextEncoder().encode("WAVE") ])
]);

function request({ name = "test.bnk", id = 7, language = true, isBank = true, mode = "read" } = {})
{
  return { fileName: name, fileID: id, flags: { isBank, isLanguageSpecific: language }, mode };
}

function setup(t, files, { language = "fr", essential = false, whole = false, fetchOverride = null } = {})
{
  const previous = { manager: blue.resMan, paths: blue.paths };
  const paths = new BluePaths();
  const calls = [];
  const fileSystem = new CjsBlueResFileSystemFetch({
    paths: { res: "https://fixture.invalid/" }, retries: 0,
    fetch: async (url, options) =>
    {
      const path = decodeURI(new URL(url).pathname);
      calls.push({ path, range: options.headers?.Range ?? null, signal: options.signal });
      if (fetchOverride !== null) return fetchOverride(path, options);
      const source = files.get(path);
      if (source === undefined) return new Response(null, { status: 404 });
      if (typeof source === "number") return new Response(null, { status: source });
      if (whole) return new Response(source, { status: 200 });
      const [, a, b] = /^bytes=(\d+)-(\d+)$/u.exec(options.headers.Range);
      const start = Number(a), end = Math.min(Number(b), source.length - 1);
      return new Response(source.slice(start, end + 1), {
        status: 206, headers: { "Content-Range": `bytes ${start}-${end}/${source.length}` }
      });
    }
  });
  paths.RegisterFileSystem(fileSystem);
  const manager = new BlueResMan();
  blue.resMan = manager;
  blue.paths = paths;
  manager.RegisterFormat(CjsBnkFormat);
  manager.RegisterExtension("bnk", AudioBufferRes, CjsBnkFormat);
  const settings = new AudSettings();
  settings.soundbankLanguage = language;
  const repository = new AudStaticDataRepository();
  repository.Initialize({ Events: {}, SoundBanks: { "test.bnk": { EssentialSoundBank: essential } }, WemFileIDs: {} });
  const hook = new LowLevelIOHook();
  hook.Init(settings, repository);
  t.after(() =>
  {
    try { manager.Clear(); }
    finally { blue.resMan = previous.manager; blue.paths = previous.paths; }
  });
  return { hook, manager, calls, settings, repository, paths, fileSystem };
}

test("Init snapshots configured paths and raw language without I/O", async t =>
{
  const { hook, manager, calls, settings } = setup(t, new Map([[ "/audio/english(us)/test.bnk", bank ]]), { language: "English(US)" });
  assert.deepEqual(calls, []);
  settings.baseSoundbankPath = "res:/changed";
  settings.essentialPath = "changed";
  settings.soundbankLanguage = "changed";
  const resource = await hook.Open(request());
  assert.equal(resource, manager.Lookup("res:/audio/english(us)/test.bnk"));
  assert.equal(resource.IsGood(), true);
  assert.equal(resource.GetMediaIndex().get(100).length, 12);
  assert.ok(calls.every(call => call.path === "/audio/english(us)/test.bnk"));
  assert.ok(calls.every(call => call.range !== null && call.signal instanceof AbortSignal));
});

test("localized absence alone falls back to the essential default and shares the resource", async t =>
{
  const { hook, manager, calls, settings } = setup(t, new Map([[ "/audio/essential_media/test.bnk", bank ]]), { essential: true });
  settings.essentialPath = "changed-after-init";
  const resource = await hook.Open(request());
  assert.equal(resource, manager.Lookup("res:/audio/essential_media/test.bnk"));
  assert.equal(calls[0].path, "/audio/fr/test.bnk");
  assert.ok(calls.slice(1).every(call => call.path === "/audio/essential_media/test.bnk"));
  const count = calls.length;
  assert.equal(await hook.Open(request()), resource);
  assert.equal(calls.length, count);
});

test("empty language uses the essential default without a base-folder probe", async t =>
{
  const { hook, calls } = setup(t, new Map([[ "/audio/essential_media/test.bnk", bank ]]), { language: "", essential: true });
  await hook.Open(request());
  assert.ok(calls.length > 0);
  assert.ok(calls.every(call => call.path === "/audio/essential_media/test.bnk"));
});

test("nonlocalized bank reads the base location and IDs retain the native bnk suffix", async t =>
{
  const { hook, calls } = setup(t, new Map([[ "/audio/42.bnk", bank ]]));
  const input = request({ name: null, id: 42, language: false });
  const resource = await hook.Open(input);
  assert.equal(resource.GetFilePath(), "res:/audio/42.bnk");
  assert.ok(calls.every(call => call.path === "/audio/42.bnk"));
  assert.deepEqual(input, request({ name: null, id: 42, language: false }));
});

for (const status of [ 403, 500 ])
{
  test(`HTTP ${status} rejects without probing the available default bank`, async t =>
  {
    const { hook, calls } = setup(t, new Map([[ "/audio/fr/test.bnk", status ], [ "/audio/test.bnk", bank ]]));
    await assert.rejects(hook.Open(request()), error => error.status === status);
    assert.deepEqual(calls.map(call => call.path), [ "/audio/fr/test.bnk" ]);
  });
}

test("malformed localized bank is not treated as an absent file", async t =>
{
  const malformed = bank.slice();
  malformed[0] = 0;
  const { hook, calls } = setup(t, new Map([[ "/audio/fr/test.bnk", malformed ], [ "/audio/test.bnk", bank ]]));
  await assert.rejects(hook.Open(request()), /Expected BKHD bank header/u);
  assert.ok(calls.every(call => call.path === "/audio/fr/test.bnk"));
});

test("both absent attempts return the normal not-found failure", async t =>
{
  const { hook, calls } = setup(t, new Map());
  await assert.rejects(hook.Open(request()), error => error.code === "CJS_RESMAN_FILE_NOT_FOUND" && error.path.startsWith("res:/audio/test.bnk"));
  assert.deepEqual(calls.map(call => call.path), [ "/audio/fr/test.bnk", "/audio/test.bnk" ]);
});

test("missing protocol and missing resource factory do not trigger language fallback", async t =>
{
  const { hook, paths, fileSystem, calls } = setup(t, new Map());
  paths.UnregisterFileSystem(fileSystem);
  await assert.rejects(hook.Open(request()), error => error.code === "CJS_BEPATHS_NO_FILE_SYSTEM");
  await assert.rejects(hook.Open(request({ name: "test.unregistered" })), /No resource factory/u);
  assert.deepEqual(calls, []);
});

test("whole 200 is retained by the resource without a hook-owned byte cache", async t =>
{
  const { hook, calls } = setup(t, new Map([[ "/audio/fr/test.bnk", bank ]]), { whole: true });
  const resource = await hook.Open(request());
  assert.equal(resource.GetMemoryUsage(), bank.byteLength);
  assert.equal(await hook.Open(request()), resource);
  assert.equal(calls.length, 1);
});

test("unsupported non-bank and non-read requests reject before I/O", async t =>
{
  const { hook, calls } = setup(t, new Map());
  for (const input of [ request({ isBank: false }), request({ mode: "write" }), { ...request(), flags: null } ])
  {
    await assert.rejects(hook.Open(input), /bank read requests only/u);
  }
  assert.deepEqual(calls, []);
});

test("actual resource cancellation rejects the open without a default attempt", async t =>
{
  let entered;
  let completeRead;
  const firstRead = new Promise(resolve => { entered = resolve; });
  const { hook, manager, calls } = setup(t, new Map(), { fetchOverride: () => new Promise(resolve =>
  {
    completeRead = () => resolve(new Response(bank, { status: 200 }));
    entered();
  }) });
  const pending = hook.Open(request());
  const rejected = assert.rejects(pending, error => error.code === "CJS_RESOURCE_LOAD_CANCELLED");
  await firstRead;
  manager.Lookup("res:/audio/fr/test.bnk").CancelPendingLoad();
  // Cancelling this resource need not cancel the shared physical read.
  try { await rejected; }
  finally { completeRead(); }
  assert.deepEqual(calls.map(call => call.path), [ "/audio/fr/test.bnk" ]);
});
