import assert from "node:assert/strict";
import test from "node:test";
import { blue, BlueResMan, BluePaths, BlueOS, BlueCallbackMan } from "../../../src/blue/index.js";
import * as blueModule from "../../../src/blue/blue.js";
import { cjs } from "../../../src/core/CjsLibrary.js";
import { TriTextureRes } from "../../../src/trinity/resources/texture/TriTextureRes.js";
import { CjsLibrarySOF } from "../../../src/sof/CjsLibrarySOF.js";
import "../../support/librarySof.js";

function fixture(t)
{
    const names = [ "resMan", "paths", "os", "callbackMan" ];
    const previous = Object.fromEntries(names.map(name => [ name, blue[name] ]));
    Object.assign(blue, {
        resMan: new BlueResMan(), paths: new BluePaths(), os: new BlueOS(),
        callbackMan: new BlueCallbackMan()
    });
    const library = cjs;
    t.after(async () =>
    {
        await library.Shutdown();
        Object.assign(blue, previous);
    });
    return library;
}

/** The fixture's configuration, with any further sections. */
function configuration(sections = {})
{
    return { callbackMan: { useWorkers: false, threadCount: 3, mainThreadTimeSlice: 0.002 }, ...sections };
}

test("Library configures fixed Blue owners before awaiting domain startup", async t =>
{
    const library = fixture(t);
    const original = [ blue.resMan, blue.paths, blue.os, blue.callbackMan, blue.desMan ];
    const events = [];
    let release;
    const wait = new Promise(resolve =>
    {
        release = resolve;
    });
    const configure = TriTextureRes.configureLoadCompression;
    t.mock.method(TriTextureRes, "configureLoadCompression", function(...args)
    {
        events.push("policy");
        return configure.apply(this, args);
    });
    // The library's SOF starts after Blue and Trinity: by then every policy and registration is in place.
    t.mock.method(library.sof, "Initialize", async function()
        {
            events.push("sof");
            assert.deepEqual(events, [ "policy", "sof" ]);
            assert.equal(blue.resMan.maxConcurrentLoads, 17);
            assert.equal(blue.settings.GetValue("callbackManThreadCount"), 3);
            assert.equal(blue.callbackMan._ticker.mainThreadTimeSlice, 0.002);
            assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), true);
            assert.equal(blue.os.IsRegisteredForTicks(blue.callbackMan._ticker), true);
            assert.equal(blue.os.IsRegisteredForTicks(library._settingsTicker), false, "the library's tick starts last");
            await wait;
            return this;
        });
    const initialized = library.Initialize({ configuration: configuration({ resMan: { maxConcurrentLoads: 17 } }) });
    await new Promise(resolve => setImmediate(resolve));
    release();
    assert.equal(await initialized, library);
    assert.deepEqual(events, [ "policy", "sof" ]);
    assert.deepEqual([ blue.resMan, blue.paths, blue.os, blue.callbackMan, blue.desMan ], original);
    assert.equal(blue.os.IsRegisteredForTicks(library._settingsTicker), true);
    assert.equal(blue.os._tickers.filter(entry => entry.cookie === "BeCallbackMan").length, 1);
    assert.equal(blue.os._tickers.filter(entry => entry.cookie === "BeResMan").length, 1);
});

test("Library child failure propagates without rolling back completed Blue startup", async t =>
{
    const library = fixture(t);
    const failure = new Error("synthetic SOF readiness failure");
    t.mock.method(library.sof, "Initialize", async () => { throw failure; });
    await assert.rejects(library.Initialize({ configuration: configuration() }), error => error === failure);
    assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), true);
    assert.equal(blue.os.IsRegisteredForTicks(blue.callbackMan._ticker), true);
    assert.equal(blue.os.IsRegisteredForTicks(library._settingsTicker), false);
    assert.notEqual(library.backend.al, null, "explicit Shutdown releases the acquired backend");
    await library.Shutdown();
    assert.equal(library.backend.al, null);
    assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), true);
});

test("the library's SOF is its door, lazy by default, and starts with the library", async t =>
{
    const library = fixture(t);
    assert.equal(library.sof.constructor, CjsLibrarySOF);
    assert.equal(library.sof.lazyData, true);
    const initialize = t.mock.method(library.sof, "Initialize", async () => library.sof);
    await library.Initialize({ configuration: configuration() });
    assert.equal(initialize.mock.callCount(), 1);
    assert.equal("sof" in blue, false, "Blue holds no SOF");
});

test("Library shutdown releases its own ticker and backend while Blue stays initialized", async t =>
{
    const library = fixture(t);
    await library.Initialize({ configuration: configuration() });
    const original = [ blue.resMan, blue.os, blue.callbackMan ];
    assert.equal(blue.os.IsRegisteredForTicks(library._settingsTicker), true);
    await library.Shutdown();
    assert.deepEqual([ blue.resMan, blue.os, blue.callbackMan ], original);
    assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), true);
    assert.equal(blue.os.IsRegisteredForTicks(blue.callbackMan._ticker), true);
    assert.equal(blue.os.IsRegisteredForTicks(library._settingsTicker), false);
});

test("Blue exports no replaceable service installer", () =>
{
    assert.equal(Object.hasOwn(blueModule, "installBlueServices"), false);
});
