import assert from "node:assert/strict";
import test from "node:test";
import { blue, BlueResMan, BluePaths, BlueOS } from "../../../src/blue/index.js";
import { CjsLibrary } from "../../../src/core/CjsLibrary.js";
import { TriSettingsRegistrar } from "../../../src/trinity/core/TriSettingsRegistrar.js";
import { Backend } from "../../../src/global/blueexposure/meta.js";

test("Library leaves Publisher and audio registration to explicit consumer imports", async t =>
{
  const settings = TriSettingsRegistrar.getSettings();
  assert.equal(settings.FindSetting("characterPublishSrgb"), null);
  assert.equal(blue.classes.GetClassRegistration("AudEmitter"), null);

  const library = new CjsLibrary({
    callbackMan: { useWorkers: false },
    settings: { characterPublishSrgb: true }
  });
  const previous = { resMan: blue.resMan, paths: blue.paths, os: blue.os, sof: blue.sof };
  t.after(async () =>
  {
    await library.Shutdown();
    Object.assign(blue, previous);
  });
  assert.equal(settings.FindSetting("characterPublishSrgb"), null);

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
  await library.Initialize({ sof });
  assert.equal(library.backend.GetDecision().effective, Backend.GPU_FREE);
  assert.equal(blue.resMan, resMan);
  assert.equal(blue.paths, paths);
  assert.equal(blue.os, os);
  assert.equal(blue.sof, sof);

  const publisherAbsent = settings.FindSetting("characterPublishSrgb") === null;
  const audioAbsent = blue.classes.GetClassRegistration("AudEmitter") === null;
  const { CjsAvatarDollPublisher } = await import("../../../src/character/avatar/CjsAvatarDollPublisher.js");
  assert.equal(CjsAvatarDollPublisher.characterPublishSrgb, true, "Library configuration reaches the late owner");
  assert.equal(settings.GetValue("characterPublishSrgb"), true);
  assert.equal(settings.GetDefault("characterPublishSrgb"), false);

  const { AudEmitter } = await import("../../../src/audio/trinity/index.js");
  assert.equal(blue.classes.GetClassRegistration("AudEmitter").type, AudEmitter);
  assert.equal(publisherAbsent, true, "Library must not import Publisher for registration");
  assert.equal(audioAbsent, true, "Library must not import audio/trinity for registration");
});
