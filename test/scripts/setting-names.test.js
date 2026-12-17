import assert from "node:assert/strict";
import test from "node:test";
import { findSettingNameHits } from "../../scripts/lint-setting-names.js";

test("a setting marked as Carbon's has one of Carbon's names, and one of ours has none of them", () =>
{
    const carbon = [ "eveReflectionSetting" ];

    assert.deepEqual(findSettingNameHits([ { name: "eveReflectionSetting", carbon: true }, { name: "ours", carbon: false } ], carbon), []);
    assert.deepEqual(findSettingNameHits([ { name: "ours", carbon: true } ], carbon),
        [ `be.setting "ours": Carbon registers no setting by this name; use meta.setting.` ]);
    assert.deepEqual(findSettingNameHits([ { name: "eveReflectionSetting", carbon: false } ], carbon),
        [ `meta.setting "eveReflectionSetting": the name is Carbon's; use be.setting.` ]);
});
