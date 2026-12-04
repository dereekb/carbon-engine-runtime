import assert from "node:assert/strict";
import test from "node:test";
import { Tr2VideoAdapter } from "../../../src/core/platform/Tr2VideoAdapter.js";
import { Backend } from "../../../src/core/platform/backendSelection.js";
import { CjsBrowserBackend } from "../../../src/core/platform/CjsBrowserBackend.js";
import { Tr2RenderContextALStub } from "../../../src/trinityal/stub/Tr2RenderContextALStub/Tr2RenderContextALStub.js";

function selected(name, evidence = {}, configuration = {})
{
    return { effective: name, candidates: [{ name, evidence, configuration }] };
}

test("acquisition refuses missing canvas and unknown backend before touching APIs", async () =>
{
    await assert.rejects(CjsBrowserBackend.create({ report: selected(Backend.WEBGPU) }), /requires a canvas/);
    const canvas = { getContext: () => assert.fail("must not acquire") };
    await assert.rejects(CjsBrowserBackend.create({ canvas, report: selected("unknown") }), /Unknown selected backend/);
});

test("stub acquisition produces a real sized AL back buffer and preserves the device-facing surface", async t =>
{
    const previous = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: {
        gpu: { requestAdapter: () => assert.fail("stub must not acquire graphics") }
    } });
    t.after(() => previous ? Object.defineProperty(globalThis, "navigator", previous) : delete globalThis.navigator);
    for (const canvas of [null, { width: 17, height: 9, getContext: () => assert.fail("stub must not ask for a context") }])
    {
        const backend = await CjsBrowserBackend.create({ canvas, report: selected(Backend.GPU_FREE) });
        try
        {
            assert.equal(backend.constructor, CjsBrowserBackend);
            assert.equal(backend.al.constructor, Tr2RenderContextALStub);
            assert.equal(backend.canvas, canvas);
            assert.equal(backend.name, Backend.GPU_FREE);
            assert.equal(backend.al.GetDefaultBackBuffer().GetWidth(), canvas?.width ?? 1);
            assert.equal(backend.al.GetDefaultBackBuffer().GetHeight(), canvas?.height ?? 1);
            assert.equal(backend._step.destinationTarget, backend.renderTarget);
            assert.equal(backend._step.clearTargetOnFailure, false);
            assert.equal(typeof backend.Render, "function");
            assert.deepEqual(backend.GetEffectConfiguration(), {});
            backend.Resize(21, 13);
            assert.equal(backend.al.GetDefaultBackBuffer().GetWidth(), 21);
            assert.equal(backend.al.GetDefaultBackBuffer().GetHeight(), 13);
        }
        finally
        {
            backend.Destroy();
        }
        assert.equal(backend._destroyed, true);
        assert.equal(backend.renderTarget._attachedRenderTarget, null);
    }
});

test("changed WebGL limit releases exactly the acquired context without fallback", async () =>
{
    const calls = [];
    const attributes = { alpha: true, antialias: false, depth: false, stencil: false };
    const gl = {
        MAX_TEXTURE_IMAGE_UNITS: 100,
        getParameter(key)
        {
            calls.push(["limit", key]);
            return 8;
        },
        getExtension(name)
        {
            calls.push(["extension", name]);
            return { loseContext: () => calls.push(["release"]) };
        }
    };
    const canvas = {
        getContext(name, inputs)
        {
            calls.push(["context", name, inputs]);
            return gl;
        }
    };
    const report = selected(Backend.WEBGL2, { contextAttributes: attributes,
        enabledExtensions: [], limits: { MAX_TEXTURE_IMAGE_UNITS: 16 } });
    await assert.rejects(CjsBrowserBackend.create({ canvas, report }), /limit MAX_TEXTURE_IMAGE_UNITS no longer matches/);
    assert.deepEqual(calls, [["context", "webgl2", attributes], ["limit", 100],
        ["extension", "WEBGL_lose_context"], ["release"]]);
});

test("selected WebGPU acquisition routes to its actual owner", async t =>
{
    const { CjsLibraryBackendWebgpu } = await import("../../../src/core/CjsLibraryBackendWebgpu.js");
    const output = {}, canvas = {}, report = selected(Backend.WEBGPU);
    const call = t.mock.method(CjsLibraryBackendWebgpu, "create", async () => output);
    assert.equal(await CjsBrowserBackend.create({ canvas, report, alphaMode: "premultiplied" }), output);
    assert.deepEqual(call.mock.calls.map(item => item.arguments), [[{ canvas, entry: report.candidates[0], alphaMode: "premultiplied" }]]);
});

test("selected WebGL acquisition routes to its actual owner", async t =>
{
    const { CjsLibraryBackendWebgl } = await import("../../../src/core/CjsLibraryBackendWebgl.js");
    const output = {}, canvas = {}, report = selected(Backend.WEBGL2);
    const call = t.mock.method(CjsLibraryBackendWebgl, "create", async () => output);
    assert.equal(await CjsBrowserBackend.create({ canvas, report }), output);
    assert.deepEqual(call.mock.calls.map(item => item.arguments), [[{ canvas, entry: report.candidates[0] }]]);
});

test("selected stub acquisition routes to the substantive stub owner without canvas", async t =>
{
    const { CjsLibraryBackendStub } = await import("../../../src/core/CjsLibraryBackendStub.js");
    const output = {}, report = selected(Backend.GPU_FREE);
    const call = t.mock.method(CjsLibraryBackendStub, "create", async () => output);
    assert.equal(await CjsBrowserBackend.create({ report }), output);
    assert.deepEqual(call.mock.calls.map(item => item.arguments), [[{ canvas: null }]]);
});


test("WebGPU wrapper construction failure destroys the unwrapped device exactly once", async t =>
{
    let destroyed = 0;
    const device = { destroy: () => destroyed++ };
    const adapter = { info: {}, features: new Set(), limits: {}, requestDevice: async () => device };
    const previous = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { gpu: { requestAdapter: async () => adapter } } });
    t.after(() => previous ? Object.defineProperty(globalThis, "navigator", previous) : delete globalThis.navigator);
    const snapshot = await Tr2VideoAdapter.FromGPUAdapter(adapter);
    const report = selected(Backend.WEBGPU, { adapter: snapshot }, { deviceDescriptor: {} });
    const canvas = { getContext: () => assert.fail("wrapper construction fails before canvas use") };
    await assert.rejects(CjsBrowserBackend.create({ canvas, report }), /a GPUDevice is required/);
    assert.equal(destroyed, 1);
});

test("WebGL composition failure releases once after validation succeeds", async () =>
{
    const calls = [];
    const gl = {
        getExtension(name)
        {
            calls.push(name);
            return name === "WEBGL_lose_context" ? { loseContext: () => calls.push("release") } : null;
        }
    };
    const canvas = { getContext: () => gl };
    const report = selected(Backend.WEBGL2, { contextAttributes: {}, enabledExtensions: [], limits: {} }, { textureUnitBudget: {} });
    await assert.rejects(CjsBrowserBackend.create({ canvas, report }), /Content HDR targets require/);
    assert.deepEqual(calls, ["EXT_color_buffer_float", "WEBGL_lose_context", "release"]);
});
