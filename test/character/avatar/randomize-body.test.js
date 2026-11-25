import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController } from "../../../npm/dist/character/avatar/CjsAvatarController.js";
import { CjsAvatarFactory } from "../../../npm/dist/character/avatar/CjsAvatarFactory.js";
import { CjsAvatarDefinition } from "../../../npm/dist/character/avatar/CjsAvatarDefinition.js";
import { CjsAvatarPart } from "../../../npm/dist/character/avatar/CjsAvatarPart.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";

/** A loaded definition whose synthetic body offers one paired control and one direct control. */
function setup(t, sex, restricted)
{
    const controller = new CjsAvatarController(), factory = new CjsAvatarFactory();
    const definition = new CjsAvatarDefinition(), body = new CjsAvatarPart(), outfit = new CjsAvatarPart(), doll = {};
    definition.sex = sex;
    body.option = "archetypes/synthetic";
    body.strength = 0.75;
    body.sculpt.set("face", 0.25);
    body.sculpt.set("thin", 0.5);
    outfit.option = "synthetic-shirt";
    outfit.palette = "synthetic-palette";
    definition.SetPart("archetype", body);
    definition.SetPart("topOuter", outfit);
    controller.SetFactory(factory);
    controller._definition = definition;
    controller._avatar = { GetFrontDoll: () => doll };
    controller._ClearChangedParts();
    factory.SetDataMgr({ GetGenericData: () => ({ sculptControls: [
        { name: "weight", title: "Weight", morph: "heavy", negativeMorph: "thin" },
        { name: "muscularity", title: "Muscularity", morph: "muscle", negativeMorph: "" },
        { name: "unsupported", title: "Unsupported", morph: "missing", negativeMorph: "" }
    ] }) });
    t.mock.method(factory, "_GetMorphNames", () => new Map(["heavy", "thin", "muscle"].map(name => [name, { body: true }])));
    t.mock.method(factory, "GetArchetypeName", () => "archetype");
    t.mock.method(factory, "GetSculptRangeData", () => 2);
    t.mock.method(factory, "GetSculptLimitData", () => [
        { name: "heavy", min: 0, max: 0.75 }, { name: "thin", min: 0, max: 0.25 },
        { name: "muscle", min: 0.125, max: 0.625 }
    ]);
    t.mock.method(factory, "GetDefaultMorphData", () => [{ name: "thin", value: 0.125 }]);
    const updates = t.mock.method(factory, "UpdateSlots", (actual, target, names) =>
    {
        assert.equal(actual, definition);
        assert.equal(target, doll);
        assert.deepEqual(names, ["archetype"]);
    });
    const previous = CjsAvatarController.characterSculptRestricted;
    CjsAvatarController.characterSculptRestricted = restricted;
    t.after(() => { CjsAvatarController.characterSculptRestricted = previous; });
    return { controller, factory, definition, body, outfit, updates };
}

for (const sex of ["female", "male"])
{
    test("body randomization uses supported ranges in one edit and preserves " + sex + " outfit", t =>
    {
        const { controller, definition, body, outfit, updates } = setup(t, sex, true);
        const before = CjsGraph.get(outfit, { full: true }), samples = [0.5, 0.5];
        let calls = 0;
        controller.RandomizeBody(() => samples[calls++]);
        assert.equal(calls, 2, "unsupported control draws no sample");
        assert.equal(body.sculpt.get("heavy"), 0.25);
        assert.equal(body.sculpt.get("thin"), 0, "paired default morph explicitly clears");
        assert.equal(body.sculpt.get("muscle"), 0.375);
        assert.equal(body.sculpt.get("face"), 0.25);
        assert.equal(body.option, "archetypes/synthetic");
        assert.equal(body.strength, 0.75);
        assert.equal(definition.sex, sex);
        assert.equal(definition.GetPart("topOuter"), outfit);
        assert.deepEqual(CjsGraph.get(outfit, { full: true }), before);
        assert.equal(updates.mock.calls.length, 1, "all scalar changes form one sculpt update");
        controller.RandomizeBody(() => 0.5);
        assert.equal(updates.mock.calls.length, 1, "identical samples produce no edit");
    });
}

test("body randomization keeps the existing unrestricted range and paired split", t =>
{
    const { controller, body, updates } = setup(t, "female", false);
    const samples = [0, 0.875];
    controller.RandomizeBody(() => samples.shift());
    assert.equal(body.sculpt.has("heavy"), false);
    assert.equal(body.sculpt.get("thin"), 2);
    assert.equal(body.sculpt.get("muscle"), 1.5);
    assert.equal(updates.mock.calls.length, 1);
});

test("body randomization with no supported controls neither samples nor updates", t =>
{
    const { controller, factory, body, updates } = setup(t, "female", true);
    t.mock.method(factory, "_GetMorphNames", () => new Map());
    const sculpt = new Map(body.sculpt);
    controller.RandomizeBody(() => { throw new Error("No sample expected"); });
    assert.deepEqual(body.sculpt, sculpt);
    assert.equal(updates.mock.calls.length, 0);
});

for (const sex of ["female", "male"])
{
    test("idle randomization selects only available " + sex + " idle/fidget clips and keeps additive layers", async t =>
    {
        const { controller, factory, definition } = setup(t, sex, true);
        const offered = ["Idle1", sex + "_Idle_V03", sex + "_Fidget_SmallSteps", sex + "_Face_Idle_V01"];
        const layers = new Map([["", "previous"], ["face", "expression"], ["breath", "breathing"]]);
        controller._avatar = { SetAnimationLayerClip: (layer, name) => layers.set(layer, name) };
        t.mock.method(factory, "GetMovementData", () => null);
        t.mock.method(factory, "GetAnimationListData", actualSex =>
        {
            assert.equal(actualSex, sex);
            return [
                { layer: "", clips: [...offered, sex + "_walk", sex + "_idletowalk_l180", sex + "_walktoidle", "enter", "exit"].map(name => ({ name })) },
                { layer: "face", clips: [{ name: "Additive_Fidget" }] }
            ];
        });
        const load = t.mock.method(factory, "LoadAnimationClip", async (actual, layer, name) =>
        {
            assert.equal(actual, definition);
            assert.equal(layer, "");
            assert.ok(offered.includes(name));
            return true;
        });
        for (const [i, sample] of [0, 0.25, 0.5, 0.999].entries())
        {
            let calls = 0;
            assert.equal(await controller.RandomizeIdle(() => { calls++; return sample; }), true);
            assert.equal(calls, 1);
            assert.equal(layers.get(""), offered[i]);
            assert.equal(layers.get("face"), "expression");
            assert.equal(layers.get("breath"), "breathing");
        }
        assert.equal(load.mock.calls.length, 4);
        t.mock.method(factory, "LoadAnimationClip", async () => false);
        assert.equal(await controller.RandomizeIdle(() => 0), false);
        assert.equal(layers.get(""), offered[3], "failed loading does not replace the current clip");
    });
}

test("idle randomization with no available base idle reports false without sampling or loading", async t =>
{
    const { controller, factory } = setup(t, "female", true);
    const load = t.mock.method(factory, "LoadAnimationClip", () => { throw new Error("No load expected"); });
    const random = () => { throw new Error("No sample expected"); };
    t.mock.method(factory, "GetAnimationListData", () => [{ layer: "face", clips: [{ name: "Face_Idle" }] }]);
    assert.equal(await controller.RandomizeIdle(random), false);
    t.mock.method(factory, "GetAnimationListData", () => [{ layer: "", clips: [{ name: "female_walktoidle" }] }]);
    assert.equal(await controller.RandomizeIdle(random), false);
    assert.equal(load.mock.calls.length, 0);
});

test("idle randomization retains the existing held-movement request path", async t =>
{
    const { controller, factory } = setup(t, "female", true), requests = [];
    controller._avatar = { SetControllerVariable: (name, value) => requests.push([name, value]) };
    t.mock.method(factory, "GetAnimationListData", () => [{ layer: "", clips: [{ name: "female_walk" }, { name: "Female_Fidget_SmallSteps" }] }]);
    t.mock.method(factory, "LoadAnimationClip", async () => true);
    t.mock.method(factory, "GetMovementData", () => ({ variables: { request: "request", clip: "clip", sequence: "sequence" } }));
    t.mock.method(controller, "_IsMovementHeld", () => true);
    assert.equal(await controller.RandomizeIdle(() => 0), true);
    assert.deepEqual(requests, [["request", 0], ["clip", 2], ["sequence", 0]]);
});
