import assert from "node:assert/strict";
import test from "node:test";
import { blue, BlueResMan, BluePaths, BlueOS, BlueCallbackMan } from "../../../src/blue/index.js";
import * as blueModule from "../../../src/blue/blue.js";
import { cjs } from "../../../src/core/CjsLibrary.js";
import { TriTextureRes } from "../../../src/trinity/resources/texture/TriTextureRes.js";
import { EveSOF } from "../../../src/sof/EveSOF.js";

function fixture(t)
{
    const names = [ "resMan", "paths", "os", "callbackMan", "sof" ];
    const previous = Object.fromEntries(names.map(name => [ name, blue[name] ]));
    Object.assign(blue, {
        resMan: new BlueResMan(), paths: new BluePaths(), os: new BlueOS(),
        callbackMan: new BlueCallbackMan(), sof: null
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
    const sof = {
        async Initialize(received)
        {
            assert.equal(received, blue);
            events.push("sof");
            assert.deepEqual(events, [ "policy", "sof" ]);
            assert.equal(blue.resMan.maxConcurrentLoads, 17);
            assert.equal(blue.settings.GetValue("callbackManThreadCount"), 3);
            assert.equal(blue.callbackMan._ticker.mainThreadTimeSlice, 0.002);
            assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), true);
            assert.equal(blue.os.IsRegisteredForTicks(blue.callbackMan._ticker), true);
            assert.equal(blue.os.IsRegisteredForTicks(library._settingsTicker), false, "the library's tick starts last");
            await wait;
        }
    };
    const initialized = library.Initialize({ configuration: configuration({ resMan: { maxConcurrentLoads: 17 } }), sof });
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
    const sof = {
        async Initialize()
        {
            throw failure;
        }
    };
    await assert.rejects(library.Initialize({ configuration: configuration(), sof }), error => error === failure);
    assert.equal(blue.sof, sof);
    assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), true);
    assert.equal(blue.os.IsRegisteredForTicks(blue.callbackMan._ticker), true);
    assert.equal(blue.os.IsRegisteredForTicks(library._settingsTicker), false);
    assert.notEqual(library.backend.al, null, "explicit Shutdown releases the acquired backend");
    await library.Shutdown();
    assert.equal(library.backend.al, null);
    assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), true);
});

test("Library default SOF retains lazy configuration and receives Blue initialization", async t =>
{
    const library = fixture(t);
    const register = t.mock.method(EveSOF.prototype, "Register");
    const initialize = t.mock.method(EveSOF.prototype, "Initialize", async function(received)
    {
        assert.equal(received, blue);
        assert.equal(received.sof, this);
    });
    await library.Initialize({ configuration: configuration() });
    assert.equal(blue.sof.constructor, EveSOF);
    assert.equal(register.mock.callCount(), 1);
    assert.deepEqual(register.mock.calls[0].arguments, [ { lazyData: true } ]);
    assert.equal(initialize.mock.callCount(), 1);
});

test("Library shutdown releases its own ticker and backend while Blue stays initialized", async t =>
{
    const library = fixture(t);
    await library.Initialize({ configuration: configuration(), sof: null });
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
