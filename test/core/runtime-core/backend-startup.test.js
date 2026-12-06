import assert from "node:assert/strict";
import test, { beforeEach, afterEach } from "node:test";
import { Backend, CjsLibrary, CjsWebGLProbe, Tr2PlatformInfo, Tr2VideoAdapter } from "../../../npm/dist/core/index.js";
import { CjsLibraryBackendWebgpu } from "../../../npm/dist/core/CjsLibraryBackendWebgpu.js";
import { CjsLibraryBackend } from "../../../npm/dist/core/CjsLibraryBackend.js";
import { CjsLibraryBackendWebgl } from "../../../npm/dist/core/CjsLibraryBackendWebgl.js";
import { CjsLibraryBackendStub } from "../../../npm/dist/core/CjsLibraryBackendStub.js";
import { blue, BlueResMan, BluePaths, BlueOS } from "../../../npm/dist/blue/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/stub/Tr2RenderContextALStub/Tr2RenderContextALStub.js";
import { Tny } from "../../../npm/dist/wrap/services/Tny.js";
import { TriSettingsRegistrar } from "../../../npm/dist/trinity/core/TriSettingsRegistrar.js";
import { SettingCategory } from "../../../npm/dist/global/blueexposure/meta.js";
import "../../support/frameLoop.js";

let previousServices;
beforeEach(() =>
{
    previousServices = Object.fromEntries([ "resMan", "paths", "os", "sof", "characterLibrary", "audio" ]
        .map(name => [ name, blue[name] ]));
});
afterEach(() => Object.assign(blue, previousServices));

/** Selects isolated references in test setup, then uses the actual Library startup. */
async function initialize(library, options)
{
    for (const name of [ "resMan", "paths", "os" ])
        if (Object.hasOwn(options, name)) blue[name] = options[name];
    return library.Initialize(options);
}

function services()
{
    return { resMan: new BlueResMan(), paths: new BluePaths(), os: new BlueOS(), sof: null };
}

function gpuHost(t, adapter)
{
    const previous = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const calls = [];
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: {
        requestAdapter: async (...args) => { calls.push(args); return adapter; },
        getPreferredCanvasFormat: () => "bgra8unorm"
    } } });
    t.after(() => previous ? Object.defineProperty(globalThis, "navigator", previous) : delete globalThis.navigator);
    return calls;
}

async function selectedReport(adapter)
{
    const snapshot = await Tr2VideoAdapter.FromGPUAdapter(adapter);
    return { effective: Backend.WEBGPU, candidates: [{ name: Backend.WEBGPU,
        evidence: { adapter: { deviceIdentifier: snapshot.deviceIdentifier, description: snapshot.description,
            isFallbackAdapter: snapshot.isFallbackAdapter, features: snapshot.features, limits: snapshot.limits } },
        configuration: { deviceDescriptor: { requiredFeatures: ["texture-compression-bc"] } } }] };
}

test("Initialize automatically realizes the live stub without any graphics API and releases it", async t =>
{
    const gpu = gpuHost(t, null);
    t.mock.method(CjsWebGLProbe, "_createCanvas", () => assert.fail("GPU-free must not create a probe canvas"));
    const library = new CjsLibrary();
    t.after(() => library.Shutdown());
    await initialize(library, services());
    assert.equal(library.backend.name, Backend.GPU_FREE);
    assert.equal(library.backend.al.constructor, Tr2RenderContextALStub);
    assert.equal(library.backend.al.GetDefaultBackBuffer().GetWidth(), 1);
    assert.equal(library.backend.GetDecision().committed, true);
    assert.equal(library.GetSettingAvailability("webgpuMaxBufferSize").available, false);
    assert.deepEqual(gpu, []);
    const destroy = t.mock.method(library.backend.al, "Destroy");
    await library.Shutdown();
    assert.equal(destroy.mock.callCount(), 1, "Shutdown releases the backend's AL");
    assert.equal(library.backend.al, null);
    assert.equal(library.backend.GetDecision().committed, false);
});

test("Initialize awaits backend selection before publishing completion", async t =>
{
    let release;
    const paused = new Promise(resolve => { release = resolve; });
    let handled = 0;
    const library = new CjsLibrary({ backends: { decisionHandler: async () => {
        handled++;
        await paused;
        return { backend: Backend.GPU_FREE, configuration: { resMan: { cacheSize: 8 } } };
    } } });
    t.after(() => library.Shutdown());
    const owners = services();
    const pending = initialize(library, owners);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(blue.resMan, owners.resMan);
    assert.equal(library.backend.al, null);
    assert.equal(CjsLibrary.instance, null);
    assert.equal(library.GetConfiguration().initialized, false);
    release();
    assert.equal(await pending, library);
    assert.equal(handled, 1);
    assert.equal(blue.resMan, owners.resMan);
    assert.equal(library.GetConfiguration().configured.resMan.cacheSize, 8);
    const report = library.backend.GetDecision(); report.committed = false;
    assert.equal(library.backend.GetDecision().committed, true);
});

test("handler failure leaves requested state, providers and backend unpublished", async () =>
{
    const error = new Error("decision failed");
    const library = new CjsLibrary({ backends: { decisionHandler: async () => { throw error; } } });
    const before = library.GetConfiguration(), owner = blue.resMan;
    await assert.rejects(initialize(library, services()), actual => actual === error);
    assert.deepEqual(library.GetConfiguration(), before);
    assert.notEqual(blue.resMan, owner, "the test selected its own resource manager");
    assert.equal(library.backend.al, null);
    assert.equal(CjsLibrary.instance, null);
});

test("unregistered handler setting is held by the owner after realization", async t =>
{
    const create = t.mock.method(CjsLibraryBackendStub, "create");
    const library = new CjsLibrary({ backends: { decisionHandler: () => ({ backend: Backend.GPU_FREE,
        configuration: { settings: { nonexistentBackendSetting: true } } }) } });
    t.after(() => library.Shutdown());
    await initialize(library, services());
    assert.equal(create.mock.callCount(), 1);
    assert.equal(library.GetConfiguration().requested.settings.nonexistentBackendSetting, true);
    const owner = { value: false };
    new TriSettingsRegistrar(owner, "value", { name: "nonexistentBackendSetting", category: SettingCategory.DEBUGGING });
    assert.equal(owner.value, true);
    assert.equal(blue.settings.GetDefault("nonexistentBackendSetting"), false);
});

test("post-acquisition failure retains selected owners and backend until explicit Shutdown", async t =>
{
    const owners = services();
    const error = new Error("resource registration refused");
    t.mock.method(owners.resMan, "Register", () => { throw error; });
    const create = t.mock.method(CjsLibraryBackendStub, "create");
    const library = new CjsLibrary({ backends: { decisionHandler: () => ({ backend: Backend.GPU_FREE,
        configuration: { resMan: { cacheSize: 8 } } }) } });
    t.after(() => library.Shutdown());
    await assert.rejects(initialize(library, owners), actual => actual === error);
    assert.equal(create.mock.callCount(), 1);
    assert.notEqual(library.backend.al, null, "the realized backend stays until Shutdown");
    assert.equal(blue.resMan, owners.resMan);
    assert.equal(library.GetConfiguration().requested.resMan.cacheSize, 8);
    assert.equal(library.backend.GetDecision().committed, true);
    assert.equal(library.GetConfiguration().initialized, false);
    await library.Shutdown();
    assert.equal(library.backend.al, null);
    assert.equal(library.backend.GetDecision().committed, false);
});

test("AcquireBackend and Initialize share one decision and one realization", async t =>
{
    let handled = 0;
    const library = new CjsLibrary({ backends: { request: Backend.GPU_FREE,
        decisionHandler: () => { handled++; return { backend: Backend.GPU_FREE }; } } });
    t.after(() => library.Shutdown());
    const create = t.mock.method(CjsLibraryBackendStub, "create");
    const acquired = await library.AcquireBackend();
    await initialize(library, services());
    assert.equal(library.backend, acquired);
    assert.equal(handled, 1);
    assert.equal(create.mock.callCount(), 1);
});

test("fresh adapter matching precedes device request and realizes only the selected API", async t =>
{
    const descriptors = [];
    const device = { features: new Set(), createShaderModule() {}, lost: new Promise(() => {}), destroy() {} };
    const adapter = { info: { vendor: "test", device: "one" }, features: new Set(["texture-compression-bc"]),
        limits: { maxTextureDimension2D: 8192 }, requestDevice: async descriptor => { descriptors.push(descriptor); return device; } };
    const requests = gpuHost(t, adapter);
    const report = await selectedReport(adapter);
    const canvas = { getContext: () => null };
    const backend = new CjsLibraryBackend();
    await assert.rejects(CjsLibraryBackendWebgpu.create(backend, { canvas, entry: report.candidates[0] }), /no WebGPU context/);
    backend.Shutdown();
    assert.equal(requests.length, 1);
    assert.deepEqual(descriptors, [{ requiredFeatures: ["texture-compression-bc"] }]);
    adapter.info.device = "two";
    await assert.rejects(CjsLibraryBackendWebgpu.create(backend, { canvas, entry: report.candidates[0] }), /does not match/);
    assert.equal(descriptors.length, 1);
});

test("WebGPU canvas setup failure leaves the newly acquired device for Shutdown to destroy, without trying WebGL", async t =>
{
    let destroyed = 0;
    const device = { features: new Set(), createShaderModule() {}, lost: new Promise(() => {}), destroy() { destroyed++; } };
    const adapter = { info: {}, features: new Set(), limits: {}, requestDevice: async () => device };
    gpuHost(t, adapter);
    const report = await selectedReport(adapter);
    const contexts = [];
    const backend = new CjsLibraryBackend();
    await assert.rejects(CjsLibraryBackendWebgpu.create(backend, { canvas: { getContext(name) { contexts.push(name); return null; } },
        entry: report.candidates[0] }), /no WebGPU context/);
    backend.Shutdown();
    assert.equal(destroyed, 1);
    assert.deepEqual(contexts, ["webgpu"]);
});

test("WebGL realization uses probe attributes and leaves a context that lost an extension for Shutdown to release", () =>
{
    let released = 0;
    const attributes = { alpha: true, antialias: false, depth: false, stencil: false };
    const gl = { getExtension(name) { return name === "WEBGL_lose_context" ? { loseContext() { released++; } } : null; } };
    const canvas = { getContext(name, options) { assert.equal(name, "webgl2"); assert.deepEqual(options, attributes); return gl; } };
    const entry = { name: Backend.WEBGL2,
        evidence: { contextAttributes: attributes, enabledExtensions: ["EXT_color_buffer_float"], limits: {} }, configuration: {} };
    const backend = new CjsLibraryBackend();
    assert.throws(() => CjsLibraryBackendWebgl.create(backend, { canvas, entry }), /lost probed extension/);
    backend.Shutdown();
    assert.equal(released, 1);
});

test("Tny delegates canvas startup to Initialize and never acquires independently", async t =>
{
    const stopped = new Error("stop at library startup boundary");
    const canvas = {};
    t.mock.method(CjsLibrary.prototype, "AcquireBackend", () => assert.fail("Tny must not select twice"));
    t.mock.method(CjsLibrary.prototype, "Initialize", async function(options) {
        assert.equal(options.canvas, canvas);
        assert.equal(options.alphaMode, "premultiplied");
        assert.equal(options.sof, null);
        throw stopped;
    });
    const host = new Tny();
    await assert.rejects(host.Initialize({ canvas, alphaMode: "premultiplied", services: { sof: null } }), error => error === stopped);
    assert.equal(host.library, null);
    assert.equal(Tny.instance, null);
});

test("Initialize joins an in-flight acquisition rather than selecting twice", async t =>
{
    let release, handled = 0;
    const wait = new Promise(resolve => { release = resolve; });
    const library = new CjsLibrary({ backends: { decisionHandler: async () => {
        handled++; await wait; return { backend: Backend.GPU_FREE };
    } } });
    t.after(() => library.Shutdown());
    const acquiring = library.AcquireBackend();
    const initializing = initialize(library, services());
    await new Promise(resolve => setImmediate(resolve));
    const joined = library.AcquireBackend();
    release();
    assert.equal(await joined, library.backend);
    const backend = await acquiring;
    await initializing;
    assert.equal(handled, 1);
    assert.equal(library.backend, backend);
});

test("registered settings negotiate before publication and effects reach their selected owner", async t =>
{
    const { TriSettingsRegistrar } = await import("../../../npm/dist/trinity/core/TriSettingsRegistrar.js");
    const { CjsWebgpuFormat } = await import("../../../npm/dist/resource/formats/webgpu/CjsWebgpuFormat.js");
    const original = Tr2PlatformInfo.webgpuTextureCompressionBC;
    t.after(() => { Tr2PlatformInfo.webgpuTextureCompressionBC = original; });
    const descriptors = [];
    const device = { features: new Set(), limits: { maxTextureDimension2D: 8192 }, lost: new Promise(() => {}) };
    const adapter = { info: { vendor: "test" }, features: new Set(["texture-compression-bc"]),
        limits: { maxTextureDimension2D: 8192 }, requestDevice: async descriptor => {
            assert.equal(Tr2PlatformInfo.webgpuTextureCompressionBC, original);
            descriptors.push(descriptor); return device;
        } };
    const requests = gpuHost(t, adapter);
    const snapshot = await Tr2VideoAdapter.FromGPUAdapter(adapter);
    snapshot.enabledFeatures = ["texture-compression-bc"];
    const probe = t.mock.method(Tr2PlatformInfo, "Detect", async () => new Tr2PlatformInfo({ backend: Backend.WEBGPU, adapter: snapshot }));
    let destroyed = 0;
    const create = t.mock.method(CjsLibraryBackendWebgpu, "create", backend =>
    {
        backend.name = Backend.WEBGPU;
        backend.al = { Destroy() { destroyed++; } };
        return { enabledFeatures: [], limits: { maxTextureDimension2D: 8192 } };
    });
    const library = new CjsLibrary({ backends: { given: [Backend.WEBGPU], decisionHandler: () => ({ backend: Backend.WEBGPU,
        configuration: { settings: { webgpuTextureCompressionBC: false }, effects: { shaderModel: "hi" } } }) } });
    t.after(() => library.Shutdown());
    await initialize(library, { ...services(), canvas: {} });
    assert.equal(probe.mock.callCount(), 1);
    assert.equal(create.mock.callCount(), 1);
    assert.equal(create.mock.calls[0].arguments[1].entry.configuration.deviceDescriptor.requiredFeatures, undefined);
    assert.equal(requests.length, 0, "the probe here is mocked; realization is the backend class's");
    assert.equal(descriptors.length, 0);
    assert.equal(TriSettingsRegistrar.getSettings().GetValue("webgpuTextureCompressionBC"), false);
    assert.equal(library.GetConfiguration().configured.effects.shaderModel, "hi");
    assert.equal(library.GetConfiguration().configured.effects.target, "webgpu");
    assert.equal(library.GetConfiguration().configured.effects.translator, CjsWebgpuFormat);
    assert.deepEqual(library.backend.GetDecision().realized, { backend: Backend.WEBGPU,
        enabledFeatures: [], limits: { maxTextureDimension2D: 8192 } });
    await library.Shutdown();
    assert.equal(destroyed, 1);
    assert.equal(library.backend.GetDecision().committed, false);
});

test("Tny attaches the selected stub and uses the handler's shader model", async t =>
{
    const { TnyInputMan } = await import("../../../npm/dist/wrap/input/TnyInputMan.js");
    const { EveSpaceScene } = await import("../../../npm/dist/trinity/eve/scene/EveSpaceScene.js");
    const { Tr2Renderer } = await import("../../../npm/dist/trinity/core/Tr2Renderer.js");
    const { TR2SHADERMODEL } = await import("../../../npm/dist/global/consts/graphics/trinityEnums.js");
    // This verifies orchestration; no input events, content loads or host frame loop.
    t.mock.method(TnyInputMan.prototype, "Attach", function() { return this; });
    t.mock.method(EveSpaceScene.prototype, "Initialize", () => {});
    t.mock.method(Tny.prototype, "_Start", () => {});
    const shader = t.mock.method(Tr2Renderer, "SetShaderModel");
    const host = new Tny();
    t.after(() => host._Stop());
    await host.Initialize({ canvas: { width: 1, height: 1 }, services: services(),
        configuration: { backends: { request: Backend.GPU_FREE, decisionHandler: () => ({ backend: Backend.GPU_FREE,
            configuration: { effects: { shaderModel: "hi" } } }) } } });
    assert.equal(Tny.instance, host);
    assert.equal(host.backend.name, Backend.GPU_FREE);
    assert.equal(host.backend.GetDecision().committed, true);
    assert.equal(shader.mock.calls.at(-1).arguments[0], TR2SHADERMODEL.TR2SM_3_0_HI);
    await host.Close();
    assert.equal(Tny.instance, null);
});
