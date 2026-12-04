import assert from "node:assert/strict";
import test from "node:test";
import { blue, CjsBlue } from "../../../src/blue/index.js";
import { CjsLibrary } from "../../../src/core/CjsLibrary.js";
import { TriSettingsRegistrar } from "../../../src/trinity/core/TriSettingsRegistrar.js";
import { Tr2Renderer } from "../../../src/trinity/core/Tr2Renderer.js";
import { meta, Backend, SettingCategory } from "../../../src/global/blueexposure/meta.js";

test("Library publishes the existing settings owner and late registrations reach it", async t =>
{
  const settings = TriSettingsRegistrar.getSettings();
  const owner = { value: 1 };
  new TriSettingsRegistrar(owner, "value", {
    name: "librarySettingsWiringRegistered",
    category: SettingCategory.DEBUGGING
  });
  const library = new CjsLibrary({
    callbackMan: { useWorkers: false },
    settings: { librarySettingsWiringRegistered: 4 }
  });
  t.after(() => library.Shutdown());

  await library.Initialize({ sof: null });
  assert.equal(library.GetBackendDecision().effective, Backend.GPU_FREE);
  assert.equal(blue.sof, null);
  assert.equal(owner.value, 4);
  assert.equal(blue.settings === settings, true, "Blue publishes the existing settings owner");
  assert.equal(blue.settings, Tr2Renderer.getSettings());
  assert.equal(library.GetConfiguration().owners.settings, blue.settings);
  assert.equal(new CjsBlue().settings, null);

  blue.settings.SetValue("librarySettingsWiringLate", 0);
  class Late {}
  const initializers = [];
  meta.setting({
    name: "librarySettingsWiringLate",
    category: SettingCategory.DEBUGGING
  })(undefined, {
    kind: "field", static: true, name: "value",
    addInitializer(initializer)
    {
      initializers.push(initializer);
    }
  });
  Late.value = 9;
  for (const initialize of initializers) initialize.call(Late);
  assert.equal(Late.value, 0, "the late decorator delivers without another registry getter");
  assert.equal(blue.settings.GetValue("librarySettingsWiringLate"), 0);
  assert.equal(blue.settings.GetDefault("librarySettingsWiringLate"), 9);
  assert.equal(blue.settings, settings);
});
