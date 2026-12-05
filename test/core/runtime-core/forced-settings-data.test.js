import test from "node:test";
import assert from "node:assert/strict";
import { FORCED_SETTINGS } from "../../../src/core/data/forcedSettings.js";

test("library policy keeps newBloom off and explains that fixed value", () =>
{
  assert.deepEqual([ ...FORCED_SETTINGS ], [
    [ "newBloom", { value: false, reason: "EVE's shaders support only the old bloom" } ]
  ]);
});
