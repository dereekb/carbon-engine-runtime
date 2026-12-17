import assert from "node:assert/strict";
import test from "node:test";
import { blueEnums } from "../../../npm/dist/blue/exposure/enums/CjsBlueEnumRegistry.js";
import { Tr2InteriorScene, WodBakingScene } from "../../../npm/dist/character/index.js";

// Carbon has two VisualizerChoosers over one VisualizeMethod: the interior scene's labels each value by its name
// (Tr2InteriorScene_Blue.cpp:13), the baking scene's by its own words over fewer values (WodBakingScene_Blue.cpp:7).
test("the interior and baking scenes choose their visualizer over one VisualizeMethod with their own labels", () =>
{
    const interior = blueEnums.GetEnum("trinity.Tr2InteriorVisualizerMethod");
    const baking = blueEnums.GetEnum("trinity.WodBakingScene.VisualizerChooser");
    assert.equal(baking, interior, "one values object");
    assert.equal(WodBakingScene.VisualizeMethod, Tr2InteriorScene.VisualizeMethod, "one enum on both classes");
    assert.equal(blueEnums.GetNameFromValue("trinity.Tr2InteriorVisualizerMethod", interior.VM_WHITE), "VM_WHITE");
    assert.equal(blueEnums.GetNameFromValue("trinity.WodBakingScene.VisualizerChooser", interior.VM_WHITE), "White");
    assert.equal(blueEnums.GetNameFromValue("trinity.WodBakingScene.VisualizerChooser", interior.VM_DEPTH), "Depth");
    assert.throws(() => blueEnums.GetNameFromValue("trinity.WodBakingScene.VisualizerChooser", interior.VM_OCCLUSION), RangeError,
        "the baking scene's chooser lists fewer values");
});