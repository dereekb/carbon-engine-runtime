import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { CjsAvatarController } from "../../../npm/dist/character/avatar/CjsAvatarController.js";
import { CjsAvatar } from "../../../npm/dist/character/avatar/CjsAvatar.js";
import { CjsAvatarFactory } from "../../../npm/dist/character/avatar/CjsAvatarFactory.js";
import { CjsAvatarDefinition } from "../../../npm/dist/character/avatar/CjsAvatarDefinition.js";
import { CjsAvatarPart } from "../../../npm/dist/character/avatar/CjsAvatarPart.js";
import { CjsAvatarDataGeneric } from "../../../npm/dist/character/avatar/data/CjsAvatarDataGeneric.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";

/** A loaded definition whose synthetic body offers one paired control and one direct control. */
function setup(t, sex, restricted)
{
    const controller = new CjsAvatarController(), factory = new CjsAvatarFactory();
    const definition = new CjsAvatarDefinition(), body = new CjsAvatarPart(), outfit = new CjsAvatarPart();
    const doll = { good: true, IsUpdatePending: () => false };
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
    controller._avatar = { GetFrontDoll: () => doll, SetScaling: value => { doll.scaling = Array.from(value); } };
    controller._ClearChangedParts();
    factory.SetDataMgr({ GetGenericData: () => ({ bodyParts: [], defaultScale: 2, sculptControls: [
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
    return { controller, factory, definition, body, outfit, updates, doll };
}

/** A catalogue boundary with synthetic options; the controller's validation, copy and batched application stay real. */
function attachments(t, context, parts)
{
    const { controller, factory, definition } = context;
    t.mock.method(factory, "GetBodyData", () => parts);
    t.mock.method(factory, "LoadOptionData", async sex => { assert.equal(sex, definition.sex); });
    t.mock.method(factory, "ListOptionNames", (sex, name) => name === "unavailable" ? [] : [name + "-a", name + "-b"]);
    t.mock.method(factory, "GetPaletteListData", () => [{ path: "palette-a" }, { path: "palette-b" }]);
    t.mock.method(factory, "HasPartTypeData", () => true);
    t.mock.method(factory, "HasOptionData", (sex, name, option) => [name + "-a", name + "-b"].includes(option));
    t.mock.method(factory, "HasRecipeShapeData", () => false);
    const records = t.mock.method(factory, "LoadRecords", async () => {});
    const models = t.mock.method(factory, "LoadModels", async () => {});
    const updates = t.mock.method(factory, "UpdateSlots", () => {});
    controller._ClearChangedParts();
    return { records, models, updates };
}

test("body attachment chances stay in the catalogue and exclude clothing and makeup", async () =>
{
    const data = JSON.parse(await readFile(new URL("../../../src/character/avatar/data/avatarData.json", import.meta.url), "utf8"));
    const expected = ["archetype", "skin", "hair", "beard", "tattoo", "scars", "augmentations", "bodyAugmentation", "armLeft", "armRight",
        "glasses", "earsLow", "earsHigh", "ears", "nose", "lips", "chin", "brow", "mask"];
    assert.deepEqual(data.generic.bodyParts.map(row => row.name), expected);
    for (const row of data.generic.bodyParts)
    {
        assert.equal(row.chance, ["archetype", "skin", "hair"].includes(row.name) ? 1 : 0.05);
        assert.ok(data.partType.some(part => part.name === row.name));
        assert.ok(!data.generic.outfitParts.some(part => part.name === row.name));
    }
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr({ GetGenericData: () => data.generic });
    const rows = factory.GetBodyData();
    assert.deepEqual(rows, data.generic.bodyParts);
    rows[0].chance = 0;
    assert.equal(data.generic.bodyParts[0].chance, 1, "factory returns independent chance rows");
    const generic = CjsGraph.from(CjsAvatarDataGeneric, { bodyParts: data.generic.bodyParts });
    assert.deepEqual(generic.bodyParts.map(row => row.name), expected, "typed catalogue hydration retains body categories");
    assert.equal(generic.bodyParts[0].chance, 1);
    assert.ok(Math.abs(generic.bodyParts.at(-1).chance - 0.05) < 1e-8);
});

for (const sex of ["female", "male"])
{
    test("body attachments use independent chances, clear misses and batch with sculpt for " + sex, async t =>
    {
        const context = setup(t, sex, true), { controller, definition, body, outfit } = context;
        const tattoo = new CjsAvatarPart();
        tattoo.option = "tattoo-a";
        definition.SetPart("tattoo", tattoo);
        const { updates, models } = attachments(t, context, [
            { name: "hair", chance: 1 }, { name: "tattoo", chance: 0.05 },
            { name: "nose", chance: 0.05 }, { name: "unavailable", chance: 0.05 }
        ]);
        const before = CjsGraph.get(outfit, { full: true });
        // Hair hit/option/palette; tattoo exact miss; nose hit/option/palette; two sculpt values and height.
        const samples = [0.999, 0.75, 0.75, 0.05, 0.049, 0, 0, 0.5, 0.5, 0];
        await controller.RandomizeBody(() => { assert.ok(samples.length); return samples.shift(); });
        assert.equal(samples.length, 0, "unavailable category consumes no sample");
        assert.equal(definition.GetPart("hair").option, "hair-b");
        assert.equal(definition.GetPart("hair").palette, "palette-b");
        assert.equal(tattoo.enabled, false);
        assert.equal(definition.GetPart("nose").enabled, true);
        assert.equal(definition.GetPart("unavailable"), null);
        assert.equal(body.sculpt.get("heavy"), 0.25);
        assert.equal(body.option, "archetypes/synthetic");
        assert.equal(definition.sex, sex);
        assert.deepEqual(CjsGraph.get(outfit, { full: true }), before);
        assert.equal(definition.scale, 1.9);
        assert.equal(updates.mock.calls.length, 1);
        assert.equal(models.mock.calls.length, 1);
        const next = [0.999, 0.75, 0.75, 0.5, 0.5, 0.5, 0.5, 0.5];
        await controller.RandomizeBody(() => next.shift());
        assert.equal(definition.GetPart("nose").enabled, false, "previous hit does not accumulate");
        assert.equal(definition.scale, 2, "height is relative to default, not previous result");
        assert.equal(updates.mock.calls.length, 2);
        await controller.RandomizeBody(() => 0.5);
        assert.equal(updates.mock.calls.length, 2, "unchanged attachments and sculpt do not rebuild");
    });
}

test("height uses default scale bounds without accumulating and SetScale remains unrestricted", async t =>
{
    const { controller, factory, definition } = setup(t, "female", true);
    t.mock.method(factory, "_GetMorphNames", () => new Map());
    for (const sample of [0, 1 - Number.EPSILON, 0, 0.5])
    {
        await controller.RandomizeBody(() => sample);
        assert.equal(definition.scale, 2 * (0.95 + sample * 0.1));
        assert.ok(definition.scale >= 1.9 && definition.scale <= 2.1);
    }
    controller.SetScale(3);
    assert.equal(definition.scale, 3);
});

test("the shared selector preserves outfit randomization and leaves body attachments alone", async t =>
{
    const context = setup(t, "female", true), { controller, factory, definition, body } = context;
    const hair = new CjsAvatarPart();
    hair.option = "existing-hair";
    definition.SetPart("hair", hair);
    const { updates } = attachments(t, context, []);
    t.mock.method(factory, "GetOutfitData", () => [{ name: "topOuter", chance: 1 }, { name: "outer", chance: 0.5 }]);
    const before = CjsGraph.get(body, { full: true });
    const samples = [0.999, 0.75, 0.75, 0.5];
    await controller.RandomizeOutfit(() => samples.shift());
    assert.equal(definition.GetPart("topOuter").option, "topOuter-b");
    assert.equal(definition.GetPart("topOuter").palette, "palette-b");
    assert.equal(definition.GetPart("outer").enabled, false);
    assert.equal(hair.option, "existing-hair");
    assert.deepEqual(CjsGraph.get(body, { full: true }), before);
    assert.equal(updates.mock.calls.length, 1);
});

/** Registers readiness observers as the avatar does, checking that they never splice the list during Update. */
function sceneUpdates(controller, doll)
{
    const observers = [];
    let walking = false;
    doll.pending = true;
    doll.good = false;
    doll.IsUpdatePending = () => doll.pending;
    controller._avatar.RegisterUpdateable = observer => observers.push(observer);
    controller._avatar.UnRegisterUpdateable = observer =>
    {
        assert.equal(walking, false);
        observers.splice(observers.indexOf(observer), 1);
    };
    return { observers, tick: () =>
    {
        walking = true;
        for (const observer of observers) observer.Update();
        walking = false;
    } };
}

test("a new archetype reaches readiness before its sculpt controls and limits are sampled", async t =>
{
    const context = setup(t, "female", true), { controller, factory, definition, body, doll, outfit } = context;
    const { updates } = attachments(t, context, [{ name: "archetype", chance: 1 }, { name: "skin", chance: 1 }]);
    const scene = sceneUpdates(controller, doll);
    const original = CjsGraph.get(outfit, { full: true });
    t.mock.method(factory, "_GetMorphNames", (actual, target) =>
    {
        assert.equal(actual.GetPart("archetype").option, "archetype-b");
        assert.equal(target, doll);
        assert.equal(doll.pending, false);
        assert.equal(doll.good, true);
        return new Map(["heavy", "thin", "muscle"].map(name => [name, { body: true }]));
    });
    const limits = t.mock.method(factory, "GetSculptLimitData", actual =>
    {
        assert.equal(actual.GetPart("archetype").option, "archetype-b");
        assert.equal(doll.pending, false);
        return [{ name: "heavy", min: 0, max: 0.9 }, { name: "thin", min: 0, max: 0.1 }, { name: "muscle", min: 0, max: 0.2 }];
    });
    const pending = controller.RandomizeBody(() => 0.5);
    await new Promise(setImmediate);
    assert.equal(body.option, "archetype-b", "stage one has applied");
    assert.equal(definition.GetPart("skin"), null, "remaining edits wait");
    assert.equal(limits.mock.calls.length, 0);
    scene.tick();
    await Promise.resolve();
    assert.equal(scene.observers.length, 1);
    doll.pending = false;
    scene.tick();
    await Promise.resolve();
    assert.equal(scene.observers.length, 1, "no pending slots alone does not prove baked readiness");
    doll.good = true;
    scene.tick();
    await pending;
    assert.equal(scene.observers.length, 0);
    assert.ok(Math.abs(body.sculpt.get("heavy") - 0.4) < 1e-6);
    assert.ok(Math.abs(body.sculpt.get("muscle") - 0.1) < 1e-6);
    assert.equal(definition.GetPart("skin").option, "skin-b");
    assert.deepEqual(CjsGraph.get(outfit, { full: true }), original);
    assert.equal(updates.mock.calls.length, 2, "archetype stage, then one remaining body edit");
});

test("retiring a host aborts pending body readiness without an in-walk splice or later edits", async t =>
{
    const context = setup(t, "female", true), { controller, definition, doll } = context;
    const { updates } = attachments(t, context, [{ name: "archetype", chance: 1 }, { name: "hair", chance: 1 }]);
    const scene = sceneUpdates(controller, doll), abort = new AbortController();
    const sculpt = new Map(definition.GetPart("archetype").sculpt), scale = definition.scale;
    const pending = controller.RandomizeBody(() => 0.5, abort.signal);
    await new Promise(setImmediate);
    assert.equal(scene.observers.length, 1);
    abort.abort();
    await assert.rejects(pending, { name: "AbortError" });
    assert.equal(scene.observers.length, 0);
    assert.equal(definition.GetPart("archetype").option, "archetype-b", "completed archetype stage is retained");
    assert.deepEqual(definition.GetPart("archetype").sculpt, sculpt);
    assert.equal(definition.GetPart("hair"), null);
    assert.equal(definition.scale, scale);
    assert.equal(updates.mock.calls.length, 1);
});

test("failure after the archetype stage keeps that archetype but does not apply remaining body changes", async t =>
{
    const context = setup(t, "female", true), { controller, factory, definition, body } = context;
    const { updates } = attachments(t, context, [{ name: "archetype", chance: 1 }, { name: "skin", chance: 1 }]);
    const sculpt = new Map(body.sculpt), scale = definition.scale;
    let loads = 0;
    t.mock.method(factory, "LoadModels", async () =>
    {
        if (++loads === 2) throw new Error("second stage failed");
    });
    await assert.rejects(controller.RandomizeBody(() => 0.5), /second stage failed/u);
    assert.equal(body.option, "archetype-b");
    assert.deepEqual(body.sculpt, sculpt);
    assert.equal(definition.scale, scale);
    assert.equal(definition.GetPart("skin"), null);
    assert.equal(updates.mock.calls.length, 1);
});

for (const failure of ["LoadOptionData", "LoadRecords", "LoadModels"])
{
    test("failed " + failure + " leaves sculpt, height and attachments unchanged", async t =>
    {
        const context = setup(t, "female", true), { controller, factory, definition } = context;
        const { updates } = attachments(t, context, [{ name: "hair", chance: 1 }]);
        const before = definition.GetValues();
        t.mock.method(factory, failure, async () => { throw new Error("synthetic acquisition failure"); });
        await assert.rejects(controller.RandomizeBody(() => 0.5), /synthetic acquisition failure/u);
        assert.deepEqual(definition.GetValues(), before);
        assert.equal(updates.mock.calls.length, 0);
    });
}

for (const sex of ["female", "male"])
{
    test("body randomization uses supported ranges in one edit and preserves " + sex + " outfit", async t =>
    {
        const { controller, definition, body, outfit, updates } = setup(t, sex, true);
        const before = CjsGraph.get(outfit, { full: true }), samples = [0.5, 0.5, 0.5];
        let calls = 0;
        await controller.RandomizeBody(() => samples[calls++]);
        assert.equal(calls, 3, "two controls plus height; unsupported control draws no sample");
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
        await controller.RandomizeBody(() => 0.5);
        assert.equal(updates.mock.calls.length, 1, "identical samples produce no edit");
    });
}

test("body randomization keeps the existing unrestricted range and paired split", async t =>
{
    const { controller, body, updates } = setup(t, "female", false);
    const samples = [0, 0.875, 0.5];
    await controller.RandomizeBody(() => samples.shift());
    assert.equal(body.sculpt.has("heavy"), false);
    assert.equal(body.sculpt.get("thin"), 2);
    assert.equal(body.sculpt.get("muscle"), 1.5);
    assert.equal(updates.mock.calls.length, 1);
});

test("body randomization with no supported controls only samples height and does not rebuild", async t =>
{
    const { controller, factory, body, updates } = setup(t, "female", true);
    t.mock.method(factory, "_GetMorphNames", () => new Map());
    const sculpt = new Map(body.sculpt);
    let calls = 0;
    await controller.RandomizeBody(() => { calls++; return 0.5; });
    assert.equal(calls, 1);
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

test("controller clip readback follows the live avatar selection and leaves other layers alone", t =>
{
    const controller = new CjsAvatarController(), avatar = new CjsAvatar();
    controller._avatar = avatar;
    avatar._animationLayers = [
        { layer: "", clip: "Idle1", clips: [{ name: "Idle1", path: "res:/synthetic/idle.gr2", index: 0 }, { name: "Fidget", path: "res:/synthetic/fidget.gr2", index: 0 }] },
        { layer: "face", clip: "Expression", clips: [] }
    ];
    avatar._animationNames = [{ clip: "Idle1" }, { clip: "Expression" }];
    avatar.animationUpdater = { AddSecondaryResPath: () => {}, GetSecondaryAnimationName: path => path };
    t.mock.method(avatar, "_PlayAnimationLayerClip", () => {});
    assert.equal(controller.GetAnimationLayerClip(), "Idle1");
    avatar.SetAnimationLayerClip("", "Fidget");
    assert.equal(controller.GetAnimationLayerClip(), "Fidget");
    assert.equal(controller.GetAnimationLayerClip("face"), "Expression");
    assert.throws(() => controller.GetAnimationLayerClip("missing"), /no layer/u);
});
