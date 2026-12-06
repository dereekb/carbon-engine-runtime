import assert from "node:assert/strict";
import test from "node:test";
import { blue, BlueResMan, BluePaths, BlueOS } from "../../../src/blue/index.js";
import { CjsLibrary } from "../../../src/core/CjsLibrary.js";
import { TriSettingsRegistrar } from "../../../src/trinity/core/TriSettingsRegistrar.js";
import { Backend, SettingCategory, SettingApplies } from "../../../src/global/blueexposure/meta.js";

function register(name, value, applies = SettingApplies.ALWAYS)
{
    const owner = { value };
    new TriSettingsRegistrar(owner, "value", { name, category: SettingCategory.DEBUGGING, applies });
    return owner;
}

async function start(t, configuration = {})
{
    const library = new CjsLibrary({ callbackMan: { useWorkers: false }, ...configuration });
    const previous = { resMan: blue.resMan, paths: blue.paths, os: blue.os, sof: blue.sof };
    Object.assign(blue, { resMan: new BlueResMan(), paths: new BluePaths(), os: new BlueOS() });
    t.after(async () =>
    {
        await library.Shutdown();
        Object.assign(blue, previous);
    });
    await library.Initialize({ sof: null });
    assert.equal(library.backend.GetDecision().effective, Backend.GPU_FREE);
    return library;
}

test("Library startup passes unregistered settings to the existing owner", async t =>
{
    const library = await start(t, { settings: { libraryOwnerStartupHeld: 0 } });
    const settings = blue.settings;
    assert.equal(settings.FindSetting("libraryOwnerStartupHeld"), null);
    const owner = register("libraryOwnerStartupHeld", 9);
    assert.equal(owner.value, 0);
    assert.equal(settings.GetDefault("libraryOwnerStartupHeld"), 9);
    assert.equal(settings, TriSettingsRegistrar.getSettings());
    assert.equal(library.GetConfiguration().configured.settings.libraryOwnerStartupHeld, 0);
});

test("backend handler settings reach the same owner before late registration", async t =>
{
    let handled = 0;
    await start(t, { backends: { decisionHandler()
    {
        handled++;
        return { backend: Backend.GPU_FREE, configuration: { settings: { libraryOwnerHandlerHeld: false } } };
    } } });
    assert.equal(handled, 1);
    const owner = register("libraryOwnerHandlerHeld", true);
    assert.equal(owner.value, false);
    assert.equal(blue.settings.GetDefault("libraryOwnerHandlerHeld"), true);
});

test("Library writes LOAD and not-yet-registered settings immediately", async t =>
{
    const owner = register("libraryOwnerLoad", 3, SettingApplies.LOAD);
    const library = await start(t);
    library.SetConfiguration({ settings: { libraryOwnerLoad: 7 } });
    assert.equal(owner.value, 7, "applies describes when the owner reads, not when the value is written");
    library.SetConfiguration({ settings: { libraryOwnerAfterStartupHeld: 0 } });
    const late = register("libraryOwnerAfterStartupHeld", 5);
    assert.equal(late.value, 0);
    assert.equal(blue.settings.GetDefault("libraryOwnerAfterStartupHeld"), 5);
});

test("the settings owner validates registered values through its existing SetValue", async t =>
{
    const owner = register("libraryOwnerTyped", 2);
    const library = await start(t);
    const write = t.mock.method(blue.settings, "SetValue");
    assert.throws(() => library.SetConfiguration({ settings: { libraryOwnerTyped: "bad" } }), TypeError);
    assert.equal(write.mock.callCount(), 1, "Library forwards to the owner instead of repeating its type check");
    assert.deepEqual(write.mock.calls[0].arguments, ["libraryOwnerTyped", "bad"]);
    assert.equal(owner.value, 2);
});
