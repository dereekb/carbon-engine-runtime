import assert from "node:assert/strict";
import test, { beforeEach, afterEach } from "node:test";
import { blue, BlueOS } from "../../../npm/dist/blue/index.js";
import { cjs } from "../../../npm/dist/core/CjsLibrary.js";
import { CjsLibraryBackendStub } from "../../../npm/dist/core/CjsLibraryBackendStub.js";
import { CjsAudioMan } from "../../../npm/dist/audio/CjsAudioMan.js";
import { AudGameObjResource } from "../../../npm/dist/audio/trinity/audio/AudGameObjResource.js";
import { CjsWwiseSoundEngineStub } from "../../../npm/dist/global/audio/CjsWwiseSoundEngineStub.js";
import { Tr2Renderer } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { CjsAvatarDollPublisher } from "../../../npm/dist/character/index.js";
// Registers the backend-categorised settings (webgpuMaxBufferSize, webgl2LightAveraging).
import "../../../npm/dist/core/platform/Tr2PlatformInfo.js";

// Core reference isolation is test setup; Library does not replace Blue's services.
let previous;
beforeEach(() =>
{
  previous = { os: blue.os, sof: blue.sof };
  blue.os = new BlueOS();
});
afterEach(() => Object.assign(blue, previous));

/**
 * Gives the library's audio (a CjsAudioMan) a stand-in Carbon enable surface: Enable, Disable and GetState
 * (AudManager's 0/1/2), with a record of each call, and an installed library unless told otherwise.
 */
function FakeAudio(t, audio, { library = {}, enable = () => true } = {})
{
  let state = 0;
  const calls = [];
  audio._library = library;
  t.mock.method(audio, "Enable", () => { calls.push("Enable"); const ok = enable(); state = ok ? 2 : 1; return ok; });
  t.mock.method(audio, "Disable", () => { calls.push("Disable"); state = 1; });
  t.mock.method(audio, "GetState", () => state);
  return calls;
}

/** Fakes a browser realm: Web Audio present, and the page's sticky activation. */
function FakeBrowser(t, { webAudio = true, activated = false } = {})
{
  const saved = { AudioContext: globalThis.AudioContext, navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator") };
  globalThis.AudioContext = webAudio ? class {} : undefined;
  const navigator = { userActivation: { hasBeenActive: activated } };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: navigator });
  t.after(() =>
  {
    globalThis.AudioContext = saved.AudioContext;
    if (saved.navigator) Object.defineProperty(globalThis, "navigator", saved.navigator);
    else delete globalThis.navigator;
    CjsAudioMan.audioEnabled = false;
  });
  return navigator;
}

/** Realizes the stub AL under another backend's name, as the browser would realize that backend. */
function RealizeAs(t, name)
{
  const create = CjsLibraryBackendStub.create;
  t.mock.method(CjsLibraryBackendStub, "create", (backend, options) =>
  {
    const realized = create(backend, options);
    if (name !== null) backend.name = name;
    return realized;
  });
}

test("newBloom is unavailable and held off, whatever is requested or written", async t =>
{
  const library = cjs;
  t.after(() => library.Shutdown());
  await library.Initialize({ configuration: { settings: { newBloom: true } }, sof: null });
  const settings = Tr2Renderer.getSettings();
  assert.deepEqual(library.GetSettingAvailability("newBloom"), { available: false, reason: "EVE's shaders support only the old bloom" });
  assert.equal(settings.GetValue("newBloom"), false);
  settings.SetValue("newBloom", true);
  library._settingsTicker.OnTick(0, 0, null);
  assert.equal(settings.GetValue("newBloom"), false);
});

test("audioEnabled is off by default and available with Web Audio; the library's audio always exists", async t =>
{
  FakeBrowser(t, { webAudio: false });
  const library = cjs;
  t.after(() => library.Shutdown());
  assert.equal(library.audio.constructor, CjsAudioMan);
  assert.equal(Tr2Renderer.getSettings().GetValue("audioEnabled"), false);
  assert.deepEqual(library.GetSettingAvailability("audioEnabled"), { available: false, reason: "Web Audio is not supported in this browser" });
  globalThis.AudioContext = class {};
  assert.deepEqual(library.GetSettingAvailability("audioEnabled"), { available: true, reason: null });
});

test("Initialize starts the library's audio: the sound engine in audio's slot is initialized", async t =>
{
  const previousEngine = AudGameObjResource.backend;
  t.after(() => { AudGameObjResource.backend = previousEngine; });
  AudGameObjResource.backend = new CjsWwiseSoundEngineStub();
  const library = cjs;
  t.after(() => library.Shutdown());
  await library.Initialize({ sof: null });
  assert.equal(AudGameObjResource.backend._initialized, true, "AK::SoundEngine::Init on the silent stub");
});

test("a saved 'on' starts audio at the first gesture, not before; 'off' stops it", async t =>
{
  const navigator = FakeBrowser(t);
  const library = cjs;
  t.after(() => library.Shutdown());
  const calls = FakeAudio(t, library.audio);
  Tr2Renderer.getSettings().SetValue("audioEnabled", true);

  library._ApplySettingsPolicy(false);
  assert.deepEqual(calls, [], "no gesture yet");
  library._ApplySettingsPolicy(true);
  assert.deepEqual(calls, [ "Enable" ]);

  Tr2Renderer.getSettings().SetValue("audioEnabled", false);
  library._ApplySettingsPolicy(false);
  assert.deepEqual(calls, [ "Enable", "Disable" ]);

  // Switched on later, after the page has had a gesture: the next tick starts it.
  navigator.userActivation.hasBeenActive = true;
  Tr2Renderer.getSettings().SetValue("audioEnabled", true);
  library._ApplySettingsPolicy(false);
  assert.deepEqual(calls, [ "Enable", "Disable", "Enable" ]);
});

test("audio waits for the application's library, and a failed enable is reported once until switched off", async t =>
{
  FakeBrowser(t, { activated: true });
  const library = cjs;
  t.after(() => library.Shutdown());
  const calls = FakeAudio(t, library.audio, { library: null, enable: () => { throw new Error("no device"); } });
  Tr2Renderer.getSettings().SetValue("audioEnabled", true);
  library._ApplySettingsPolicy(false);
  assert.deepEqual(calls, [], "no library installed yet");
  library.audio._library = {};
  library._ApplySettingsPolicy(false);
  library._ApplySettingsPolicy(true);
  assert.deepEqual(calls, [ "Enable" ]);
  assert.equal(library.audio.GetEnableFailure(), "no device");
  Tr2Renderer.getSettings().SetValue("audioEnabled", false);
  library._ApplySettingsPolicy(false);
  assert.equal(library.audio.GetEnableFailure(), null);
});

test("the other backend's settings are unavailable once a backend is attached", async t =>
{
  const library = cjs;
  t.after(() => library.Shutdown());
  assert.equal(library.GetSettingAvailability("webgpuMaxBufferSize").available, true, "no backend yet");
  RealizeAs(t, "webgl2");
  await library.Initialize({ sof: null });
  assert.deepEqual(library.GetSettingAvailability("webgpuMaxBufferSize"), { available: false, reason: "WebGPU only" });
  assert.equal(library.GetSettingAvailability("webgl2LightAveraging").available, true);
  assert.equal(library.GetSettingAvailability("eveSpaceSceneDynamicLighting").available, true);
});

for (const [ backend, on ] of [ [ "webgpu", false ], [ null, false ], [ "webgl2", true ] ])
{
  test(`the avatar's sRGB copies are off by default, and ${on ? "on" : "stay off"} once a ${backend ?? "stub"} backend starts`, async t =>
  {
    // A class static: a WebGL2 attach earlier in this realm (the test above) left it on.
    const previous = CjsAvatarDollPublisher.characterPublishSrgb;
    t.after(() => { CjsAvatarDollPublisher.characterPublishSrgb = previous; });
    assert.equal(Tr2Renderer.getSettings().GetSettingInfo("characterPublishSrgb").default, false);
    CjsAvatarDollPublisher.characterPublishSrgb = false;
    const library = cjs;
    t.after(() => library.Shutdown());
    RealizeAs(t, backend);
    await library.Initialize({ sof: null });
    assert.equal(CjsAvatarDollPublisher.characterPublishSrgb, on);
    assert.equal(Tr2Renderer.getSettings().GetValue("characterPublishSrgb"), on);
    // The setting is WebGL2's: GPU-free and WebGPU backends leave it unavailable.
    assert.equal(library.GetSettingAvailability("characterPublishSrgb").available, backend === "webgl2");
  });
}
