import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../../npm/dist/blue/index.js";

// Blue's settings exist before the library's module loads; a value supplied by then is held until it registers.
test("audioEnabled set before the library exists reaches its audio", async () =>
{
  assert.equal(blue.settings.FindSetting("audioEnabled"), null);
  blue.settings.SetValue("audioEnabled", true);

  const { cjs } = await import("../../../npm/dist/core/CjsLibrary.js");
  assert.equal(cjs.audio.audioEnabled, true);
  assert.equal(cjs.settings.GetValue("audioEnabled"), true);
  assert.equal(cjs.settings.GetDefault("audioEnabled"), false);
});
