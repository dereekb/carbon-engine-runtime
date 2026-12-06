import assert from "node:assert/strict";
import test from "node:test";
import { blue, BlueResMan, BluePaths, BlueOS } from "../../../src/blue/index.js";
import { cjs } from "../../../src/core/CjsLibrary.js";
import { TriSettingsRegistrar } from "../../../src/trinity/core/TriSettingsRegistrar.js";
import { Backend } from "../../../src/global/blueexposure/meta.js";

test("the library's audio and characters come with it, and its backend decides the avatar's sRGB copies", async t =>
{
  const settings = TriSettingsRegistrar.getSettings();
  // The library creates its audio and character roots (rulings 2026-12-05, #6 and #8), so their classes and
  // settings register with it.
  assert.notEqual(blue.classes.GetClassRegistration("AudEmitter"), null);
  assert.notEqual(settings.FindSetting("characterAreaBatches"), null);

  const library = cjs;
  const previous = { resMan: blue.resMan, paths: blue.paths, os: blue.os, sof: blue.sof };
  t.after(async () =>
  {
    await library.Shutdown();
    Object.assign(blue, previous);
  });

  const resMan = new BlueResMan();
  const paths = new BluePaths();
  const os = new BlueOS();
  const sof = {
    async Initialize(received)
    {
      assert.equal(received, blue);
    }
  };
  Object.assign(blue, { resMan, paths, os });
  await library.Initialize({ configuration: {
    callbackMan: { useWorkers: false },
    settings: { characterPublishSrgb: true }
  }, sof });
  assert.equal(library.backend.GetDecision().effective, Backend.GPU_FREE);
  assert.equal(blue.resMan, resMan);
  assert.equal(blue.paths, paths);
  assert.equal(blue.os, os);
  assert.equal(blue.sof, sof);
  const { CjsAvatarDollPublisher } = await import("../../../src/character/avatar/CjsAvatarDollPublisher.js");
  assert.equal(CjsAvatarDollPublisher.characterPublishSrgb, false, "only a WebGL2 backend turns the sRGB copies on");
  assert.equal(settings.GetValue("characterPublishSrgb"), false);
});
