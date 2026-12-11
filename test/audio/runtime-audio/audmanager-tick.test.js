import assert from "node:assert/strict";
import test from "node:test";
import { blue, BluePaths, BlueResMan, CjsBlueResFileSystemFetch } from "../../../npm/dist/blue/index.js";
import { AudManager, AudGameObjResource, AudStaticDataRepository, AudSettings, CjsAudioSystem, CjsAudioMan, CjsWebAudioSoundEngine } from "../../../npm/dist/audio/index.js";
import { CjsWwiseSoundEngineStub } from "../../../npm/dist/global/audio/CjsWwiseSoundEngineStub.js";
import { cjs } from "../../../npm/dist/core/CjsLibrary.js";
import { trinity } from "../../../npm/dist/trinity/index.js";
import { AudioBufferRes } from "../../../npm/dist/audio/resources/index.js";
import { CjsBnkFormat } from "../../../npm/dist/resource/formats/bnk/CjsBnkFormat.js";
import { MusicEngineWith } from "../../support/audioStub.js";

function Context()
{
    const nodes = [];
    function Node()
    {
        const node = { gain: { value: 1 }, connections: [], disconnected: 0,
            connect(target) { this.connections.push(target); },
            disconnect() { this.disconnected++; this.connections.length = 0; } };
        nodes.push(node);
        return node;
    }
    return { nodes, currentTime: 0, destination: {}, closed: 0,
        createGain: Node,
        createDynamicsCompressor()
        {
            return Object.assign(Node(), { threshold: {}, knee: {}, ratio: {}, attack: {}, release: {} });
        },
        close() { this.closed++; } };
}

function SystemFixture(t)
{
    const previous = [AudGameObjResource.manager, AudGameObjResource.staticDataRepository, AudGameObjResource.backend];
    const context = Context();
    const system = new CjsAudioSystem({ createContext: () => context,
        audioMetadata: { Events: {}, SoundBanks: {}, WemFileIDs: {} } });
    system.Attach();
    t.after(() =>
    {
        system.Dispose();
        blue.os.UnregisterForTicks(system.manager, "Audio::Tick");
        [AudGameObjResource.manager, AudGameObjResource.staticDataRepository, AudGameObjResource.backend] = previous;
    });
    return { system, context };
}

function Fixture(t)
{
    const previous = [AudGameObjResource.manager, AudGameObjResource.staticDataRepository, AudGameObjResource.backend];
    const manager = new AudManager();
    const repository = new AudStaticDataRepository();
    repository.Initialize({ Events: {}, SoundBanks: {}, WemFileIDs: {} });
    const backend = new CjsWwiseSoundEngineStub();
    AudGameObjResource.manager = manager;
    AudGameObjResource.staticDataRepository = repository;
    AudGameObjResource.backend = backend;
    const fixture = { manager, backend, ended: false };
    t.after(() =>
    {
        blue.os.UnregisterForTicks(manager, "Audio::Tick");
        try
        {
            if (!fixture.ended) manager.Disable();
        }
        finally
        {
            [AudGameObjResource.manager, AudGameObjResource.staticDataRepository, AudGameObjResource.backend] = previous;
        }
    });
    return fixture;
}

test("AudManager Enable registers its native Audio::Tick callback and a pump renders once", t =>
{
    const { manager, backend } = Fixture(t);
    manager.Enable();
    assert.equal(manager.enabled, true);
    assert.equal(blue.os.IsRegisteredForTicks(manager), true);
    assert.equal(backend._renderCount, 0);
    blue.os.PumpOS();
    assert.equal(backend._renderCount, 1);
});

test("AudManager repeated Enable and disable/re-enable retain exactly one native tick", t =>
{
    const { manager, backend } = Fixture(t);
    manager.Enable();
    manager.Enable();
    blue.os.PumpOS();
    assert.equal(backend._renderCount, 1);
    manager.Disable();
    assert.equal(blue.os.IsRegisteredForTicks(manager), false);
    blue.os.PumpOS();
    assert.equal(backend._renderCount, 1);
    manager.Enable();
    blue.os.PumpOS();
    assert.equal(backend._renderCount, 2);
});

test("AudManager failed initialization does not register or render", t =>
{
    const { manager, backend } = Fixture(t);
    t.mock.method(backend, "Init", () => false);
    manager.Enable();
    assert.equal(manager.GetState(), "uninitialized");
    assert.equal(blue.os.IsRegisteredForTicks(manager), false);
    blue.os.PumpOS();
    assert.equal(backend._renderCount, 0);
});

test("AudManager direct OnTick preserves Process render and log work", t =>
{
    const { manager, backend } = Fixture(t);
    const events = [];
    manager.log = { Flush() { events.push("flush"); } };
    t.mock.method(backend, "RenderAudio", () => events.push("render"));
    manager.Enable();
    manager.OnTick(123, 456, "Audio::Tick");
    assert.deepEqual(events, ["render", "flush"]);
});

test("WebAudio engine construction is inert; Init owns nodes and Term retains the host context", () =>
{
    const context = Context();
    const repository = new AudStaticDataRepository();
    repository.Initialize({Events:{},SoundBanks:{},WemFileIDs:{}});
    const backend = new CjsWebAudioSoundEngine({ context, repository });
    assert.equal(context.nodes.length, 0);
    assert.equal(backend.IsInitialized(), false);
    assert.equal(backend.Init(new AudSettings()), true);
    assert.equal(backend.IsInitialized(), true);
    assert.equal(context.nodes.length, 3);
    backend.Init(new AudSettings());
    assert.equal(context.nodes.length, 3, "repeat Init does not create another engine graph");
    backend.Term();
    assert.equal(backend.IsInitialized(), false);
    assert.ok(context.nodes.every(node => node.disconnected === 1));
    assert.equal(context.closed, 0);
});

test("silent engine Term clears owned playback, banks and controls", () =>
{
    const backend = new CjsWwiseSoundEngineStub();
    backend.Init();
    backend.LoadBank("x.bnk");
    backend.RegisterGameObj(7);
    backend.PostEvent(1, 7, 0, null, "x");
    backend.SetGlobalState("state", "value");
    backend.Term();
    assert.equal(backend.IsInitialized(), false);
    assert.equal(backend.IsBankLoaded("x.bnk"), false);
    assert.equal(backend.GetGameObject(7), null);
    assert.deepEqual(backend.GetPlayingIDs(), []);
    assert.equal(backend.GetGlobalState("state"), null);
});

test("direct native manager FinalDelete unregisters, terminates once and ends explicit children", t =>
{
    const fixture = Fixture(t);
    const { manager, backend } = fixture;
    manager.Enable();
    // Existing Blue registration makes the missing native destructor observable even on the BEFORE tree.
    blue.os.RegisterForTicks(manager, "Audio::Tick");
    const prioritization = manager.soundPrioritization;
    const settings = manager._spatialAudioSettings;
    let termCalls = 0;
    if (typeof backend.Term === "function")
    {
        const term = backend.Term;
        t.mock.method(backend, "Term", function()
        {
            termCalls++;
            assert.equal(blue.os.IsRegisteredForTicks(manager), false, "Disable precedes Term");
            return term.call(this);
        });
    }
    assert.equal(blue.desMan.FinalDelete(manager), true);
    fixture.ended = true;
    assert.equal(blue.os.IsRegisteredForTicks(manager), false);
    assert.equal(manager.GetState(), "uninitialized");
    assert.equal(termCalls, 1);
    assert.equal(blue.desMan.FinalDelete(prioritization), false);
    assert.equal(blue.desMan.FinalDelete(settings), false);
    assert.equal(blue.desMan.FinalDelete(manager), false);
    assert.equal(termCalls, 1);
});

test("system Disable remains reusable and Dispose ends its native manager and backend", t =>
{
    const { system, context } = SystemFixture(t);
    assert.equal(system.Enable(), true);
    const backend = system.backend;
    let renders = 0;
    t.mock.method(backend, "RenderAudio", () => renders++);
    blue.os.PumpOS();
    assert.equal(renders, 1);
    system.Disable();
    blue.os.PumpOS();
    assert.equal(renders, 1);
    assert.equal(system.Enable(), true);
    blue.os.PumpOS();
    assert.equal(renders, 2);
    system.Dispose();
    assert.equal(system.manager.GetState(), "uninitialized");
    assert.equal(backend.IsInitialized(), false);
    assert.equal(blue.os.IsRegisteredForTicks(system.manager), false);
    blue.os.PumpOS();
    assert.equal(renders, 2);
    assert.equal(context.closed, 0);
});

test("Library Shutdown reaches actual audio wrapper and native termination before future ticks", async t =>
{
    const { system, context } = SystemFixture(t);
    const audio = cjs.audio;
    const oldSystem = audio._system;
    const oldGesture = audio._gesture;
    const oldRemove = globalThis.removeEventListener;
    const removed = [];
    const gesture = () => {};
    audio._system = system;
    audio._gesture = gesture;
    globalThis.removeEventListener = (...args) => removed.push(args);
    t.after(() =>
    {
        audio._system = oldSystem;
        audio._gesture = oldGesture;
        if (oldRemove === undefined) delete globalThis.removeEventListener;
        else globalThis.removeEventListener = oldRemove;
    });
    t.mock.method(trinity, "Shutdown", () => {});
    t.mock.method(cjs.backend, "Shutdown", () => {});
    assert.equal(system.Enable(), true);
    const backend = system.backend;
    let renders = 0;
    t.mock.method(backend, "RenderAudio", () => renders++);
    blue.os.PumpOS();
    assert.equal(renders, 1);
    await cjs.Shutdown();
    assert.deepEqual(removed, [["pointerdown", gesture, true], ["keydown", gesture, true]]);
    assert.equal(audio._system, null);
    assert.equal(system.backend, null);
    assert.equal(system.manager.GetState(), "uninitialized");
    assert.equal(backend.IsInitialized(), false);
    assert.equal(blue.os.IsRegisteredForTicks(system.manager), false);
    blue.os.PumpOS();
    assert.equal(renders, 1);
    assert.equal(context.closed, 0);
});

test("standalone audio wrapper Shutdown follows the same native ending without Library", t =>
{
    const { system, context } = SystemFixture(t);
    const audio = new CjsAudioMan();
    audio._system = system;
    assert.equal(system.Enable(), true);
    audio.Shutdown();
    assert.equal(audio._system, null);
    assert.equal(blue.os.IsRegisteredForTicks(system.manager), false);
    assert.equal(system.manager.GetState(), "uninitialized");
    assert.equal(context.closed, 0);
});

test("failed engine Init followed by success composes music before Enable wakes objects", t =>
{
    const { system } = SystemFixture(t);
    const init = CjsWebAudioSoundEngine.prototype.Init;
    let attempts = 0;
    let musicCompositions = 0;
    let attemptsAtComposition = null;
    t.mock.method(CjsWebAudioSoundEngine.prototype, "Init", function(settings)
    {
        return ++attempts === 1 ? false : init.call(this, settings);
    });
    system._createMusicEngine = options =>
    {
        musicCompositions++;
        attemptsAtComposition = attempts;
        assert.equal(options.destination, system.backend.masterGain);
        assert.notEqual(options.destination, null);
        return MusicEngineWith({});
    };
    assert.equal(system.Enable(), false);
    assert.equal(musicCompositions, 0);
    assert.equal(blue.os.IsRegisteredForTicks(system.manager), false);
    assert.equal(system.Enable(), true);
    assert.equal(musicCompositions, 1);
    assert.equal(attemptsAtComposition, 2);
    assert.equal(blue.os.IsRegisteredForTicks(system.manager), true);
    system.Enable();
    assert.equal(musicCompositions, 1);
    assert.equal(attempts, 2);
});

test("an unattached system cannot initialize a different system's installed backend", t =>
{
    const { system: owner } = SystemFixture(t);
    assert.equal(owner.Enable(), true);
    const installed = AudGameObjResource.backend;
    let contextCalls = 0;
    const stranger = new CjsAudioSystem({
        createContext: () => { contextCalls++; return Context(); },
        audioMetadata: { Events: {}, SoundBanks: {}, WemFileIDs: {} }
    });
    assert.equal(stranger.Enable(), false);
    assert.equal(contextCalls, 0);
    assert.equal(AudGameObjResource.backend, installed);
    assert.equal(AudGameObjResource.manager, owner.manager);
    assert.equal(blue.os.IsRegisteredForTicks(stranger.manager), false);
    stranger.Dispose();
    assert.equal(AudGameObjResource.backend, installed);
    assert.equal(AudGameObjResource.manager, owner.manager);
    assert.equal(installed.IsInitialized(), true);
});

test("a competing system cannot replace a live audio owner and the unused Detach doors are absent", t =>
{
    const { system: first } = SystemFixture(t);
    assert.equal(first.Enable(), true);
    const engine = first.backend;
    const second = new CjsAudioSystem();
    assert.throws(() => second.Attach(), /Another audio system is attached/);
    assert.equal(second._attached, false);
    assert.equal(AudGameObjResource.manager, first.manager);
    assert.equal(AudGameObjResource.backend, engine);
    assert.equal(first.Attach(), first, "repeated attachment of the same owner is harmless");
    assert.equal(engine.IsInitialized(), true);
    assert.equal(typeof first.Detach, "undefined");
    assert.equal(typeof CjsAudioMan.prototype.Detach, "undefined");
    second.Dispose();
    assert.equal(AudGameObjResource.manager, first.manager);
    assert.equal(AudGameObjResource.backend, engine);
});

test("complete shutdown permits fresh attachment and repeated old cleanup leaves the new owner intact", async t =>
{
    const previousPaths = blue.paths, previousResMan = blue.resMan;
    const bytes = Uint8Array.from([66,75,72,68,4,0,0,0,150,0,0,0]);
    blue.paths = new BluePaths();
    blue.paths.RegisterFileSystem(new CjsBlueResFileSystemFetch({paths:{res:"https://banks.invalid/"},fetch:async (_url,options)=>
    {
        const [,a,b]=/^bytes=(\d+)-(\d+)$/u.exec(options.headers.Range);
        const start=Number(a),end=Math.min(Number(b),bytes.length-1);
        return new Response(bytes.slice(start,end+1),{status:206,headers:{"Content-Range":`bytes ${start}-${end}/${bytes.length}`}});
    }}));
    blue.resMan = new BlueResMan();
    blue.resMan.RegisterFormat(CjsBnkFormat);
    blue.resMan.RegisterExtension("bnk",AudioBufferRes,CjsBnkFormat);
    t.after(()=>{try {blue.resMan.Clear();} finally {blue.paths=previousPaths;blue.resMan=previousResMan;}});
    const { system: first } = SystemFixture(t);
    assert.equal(first.Enable(), true);
    const firstEngine = first.backend;
    first.Dispose();
    assert.equal(firstEngine.IsInitialized(), false);
    assert.equal(AudGameObjResource.manager, null);
    assert.equal(blue.os.IsRegisteredForTicks(first.manager), false);
    const second = new CjsAudioSystem({ createContext: Context,
        audioMetadata: { Events: {}, SoundBanks: {}, WemFileIDs: {} } });
    t.after(() => second.Dispose());
    second.Attach();
    assert.equal(second.Enable(), true);
    const secondEngine = second.backend;
    second.manager.LoadBank("held.bnk");
    assert.equal(second.manager.GetSoundBankStatus("held.bnk"), "loading");
    await blue.resMan.Wait();
    await new Promise(resolve => setImmediate(resolve));
    first.Dispose();
    assert.equal(firstEngine.IsInitialized(), false);
    assert.equal(secondEngine.IsInitialized(), true);
    assert.equal(second.manager.GetSoundBankStatus("held.bnk"), "loaded");
    assert.equal(AudGameObjResource.manager, second.manager);
    assert.equal(AudGameObjResource.backend, secondEngine);
});

test("an attached system whose static manager differs cannot initialize that other owner", t =>
{
    const { system } = SystemFixture(t);
    const installed = new CjsWwiseSoundEngineStub();
    const other = new AudManager();
    AudGameObjResource.manager = other;
    AudGameObjResource.backend = installed;
    assert.equal(system._attached, true);
    assert.equal(system.Enable(), false);
    assert.equal(system.backend, null);
    assert.equal(installed.IsInitialized(), false);
    assert.equal(AudGameObjResource.manager, other);
});
