import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../../npm/dist/blue/index.js";
import { cjs } from "../../../npm/dist/core/CjsLibrary.js";
import { Tr2Renderer } from "../../../npm/dist/trinity/core/Tr2Renderer.js";
import { meta, registerSetting, Backend, SettingCategory } from "../../../npm/dist/global/blueexposure/meta.js";

test("Library publishes the existing settings owner and late registrations reach it", async t =>
{
  const settings = blue.settings;
  const owner = { value: 1 };
  registerSetting(owner, "value", {
    name: "librarySettingsWiringRegistered",
    category: SettingCategory.DEBUGGING
  }, false);
  const library = cjs;
  t.after(() => library.Shutdown());

  await library.Initialize({
    callbackMan: { useWorkers: false },
    settings: { librarySettingsWiringRegistered: 4 }
  });
  assert.equal(library.backend.GetDecision().effective, Backend.GPU_FREE);
  assert.equal("sof" in blue, false);
  assert.equal(owner.value, 4);
  assert.equal(blue.settings === settings, true, "Blue publishes the existing settings owner");
  assert.equal(blue.settings, Tr2Renderer.getSettings());
  assert.equal(library.blue.settings, blue.settings);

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
