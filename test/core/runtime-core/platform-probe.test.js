import assert from "node:assert/strict";
import test from "node:test";
import { CjsWebGLProbe, Tr2PlatformInfo, Tr2VideoAdapter } from "../../../npm/dist/core/index.js";
import { TEXTURE_FORMATS } from "../../../npm/dist/trinityal/webgpu/core/textureLayout.js";

function webgl(extensions = [])
{
    const calls = [];
    const context = {
        getSupportedExtensions: () => extensions,
        getExtension(name)
        {
            calls.push(name);
            assert.equal(name, "WEBGL_lose_context", "claims must not enable texture extensions");
            return { loseContext() { calls.push("released"); } };
        }
    };
    const OffscreenCanvas = class
    {
        constructor(width, height) { assert.deepEqual([ width, height ], [ 1, 1 ]); }
        getContext(type) { assert.equal(type, "webgl2"); return context; }
    };
    return { OffscreenCanvas, calls, context };
}

function gpuAdapter(features = [])
{
    const calls = [];
    const device = { features: new Set(), limits: { maxTextureDimension2D: 8192 }, destroy() { calls.push("destroy"); } };
    const adapter = {
        info: { vendor: "synthetic" },
        features: new Set(features),
        limits: { maxTextureDimension2D: 16384 },
        async requestDevice(descriptor)
        {
            calls.push(descriptor);
            device.features = new Set(descriptor.requiredFeatures);
            return device;
        }
    };
    return { adapter, device, calls };
}

test("plain Node remains GPU-free when format proofs are requested", async () =>
{
    const report = await Tr2PlatformInfo.Detect({ prove: true });
    assert.equal(report.backend, Tr2PlatformInfo.Backend.GPU_FREE);
    assert.equal(report.adapter, null);
    assert.deepEqual(report.webgl.formatClaims, {});
});

test("an explicit null canvas never contacts either GPU API", async () =>
{
    const report = await Tr2PlatformInfo.Detect({
        canvas: null, prove: true,
        gpu: { requestAdapter() { assert.fail("GPU-free path requested an adapter"); } },
        OffscreenCanvas: class { constructor() { assert.fail("GPU-free path created a canvas"); } }
    });
    assert.equal(report.backend, Tr2PlatformInfo.Backend.GPU_FREE);
    assert.equal(report.adapter, null);
    assert.equal(report.webgl, null);
});

test("WebGPU claims use the AL catalog and distinguish advertised from enabled features", async () =>
{
    const { adapter, device, calls } = gpuAdapter([ "shader-f16", "timestamp-query", "texture-compression-bc", "float32-filterable" ]);
    const report = await Tr2PlatformInfo.Detect({ adapter, webgl: false });
    assert.deepEqual(Object.keys(report.adapter.formatClaims), Array.from(TEXTURE_FORMATS.keys()));
    assert.deepEqual(calls, [ { requiredFeatures: [ "float32-filterable", "texture-compression-bc", "timestamp-query" ] }, "destroy" ]);
    assert.equal(report.adapter.features.includes("shader-f16"), true);
    assert.equal(report.adapter.enabledFeatures.includes("shader-f16"), false, "advertised, not enabled");
    assert.equal(report.adapter.enabledFeatures.includes("timestamp-query"), true, "enabled for the GPU timers");
    assert.equal(report.adapter.limits.maxTextureDimension2D, 16384);
    assert.equal(report.adapter.deviceLimits.maxTextureDimension2D, 8192);
    assert.deepEqual(report.adapter.formatClaims["bc7-rgba-unorm"], { sample: true, filter: true, render: false, texture3D: false });
    assert.equal(report.adapter.formatClaims.rgba32float.filter, true);
    adapter.features.clear();
    device.limits.maxTextureDimension2D = 1;
    assert.equal(report.adapter.deviceLimits.maxTextureDimension2D, 8192);
    assert.equal(report.adapter.features.length, 4);
});

test("missing BC and float32 filtering claims do not erase core format support", async () =>
{
    const { adapter } = gpuAdapter();
    const report = await Tr2VideoAdapter.detect(adapter);
    assert.deepEqual(report.formatClaims["bc1-rgba-unorm-srgb"], { sample: false, filter: false, render: false, texture3D: false });
    assert.deepEqual(report.formatClaims.rgba32float, { sample: true, filter: false, render: true, texture3D: true });
    assert.equal(report.formatClaims.rgba16float.filter, true);
    assert.equal(report.formatClaims["rgba8unorm-srgb"].sample, true);
});

test("BC 3D is a separate advertised feature", async () =>
{
    const { adapter } = gpuAdapter([ "texture-compression-bc", "texture-compression-bc-sliced-3d" ]);
    const report = await Tr2VideoAdapter.detect(adapter);
    assert.equal(report.formatClaims["bc4-r-unorm"].texture3D, true);
});

test("a WebGPU device rejection is reported while WebGL remains independently available", async () =>
{
    const { adapter } = gpuAdapter();
    adapter.requestDevice = async () => { throw new Error("device refused"); };
    const gl = webgl();
    const report = await Tr2PlatformInfo.Detect({ adapter, OffscreenCanvas: gl.OffscreenCanvas });
    assert.equal(report.adapter, null);
    assert.equal(report.probeError, "device refused");
    assert.equal(report.webgl.available, true);
    assert.deepEqual(gl.calls, [ "WEBGL_lose_context", "released" ]);
});

test("the disposable device is released even if reading its snapshot fails", async () =>
{
    const { adapter, device, calls } = gpuAdapter();
    Object.defineProperty(device, "limits", { get() { throw new Error("snapshot refused"); } });
    await assert.rejects(Tr2VideoAdapter.detect(adapter), /snapshot refused/);
    assert.equal(calls.at(-1), "destroy");
});

test("the adapter query forwards options and does not retain the host adapter", async () =>
{
    const { adapter } = gpuAdapter();
    const adapterOptions = { powerPreference: "low-power" };
    let requests = 0;
    const report = await Tr2PlatformInfo.Detect({ webgl: false, adapterOptions, gpu: {
        async requestAdapter(options) { requests++; assert.equal(options, adapterOptions); return adapter; }
    } });
    assert.equal(requests, 1);
    assert.notEqual(report.adapter, adapter);
    assert.equal("requestDevice" in report.adapter, false);
});

test("WebGL claims separate BC families, sRGB, 3D, filtering and rendering", () =>
{
    const gl = webgl([ "WEBGL_compressed_texture_s3tc", "EXT_texture_compression_rgtc", "OES_texture_float_linear" ]);
    const report = CjsWebGLProbe.Detect({ OffscreenCanvas: gl.OffscreenCanvas });
    assert.deepEqual(report.formatClaims["bc1-rgba-unorm"], { sample: true, filter: true, render: false, texture3D: false });
    assert.equal(report.formatClaims["bc1-rgba-unorm-srgb"].sample, false);
    assert.equal(report.formatClaims["bc5-rg-snorm"].sample, true);
    assert.equal(report.formatClaims["bc7-rgba-unorm"].sample, false);
    assert.deepEqual(report.formatClaims.rgba32float, { sample: true, filter: true, render: false, texture3D: true });
    assert.equal(report.formatClaims.rgba16float.render, false);
    assert.equal(report.formatClaims["rgba8unorm-srgb"].sample, true);
    assert.deepEqual(gl.calls, [ "WEBGL_lose_context", "released" ]);
    const detached = report.GetData();
    detached.formatClaims.rgba32float.sample = false;
    assert.equal(report.formatClaims.rgba32float.sample, true);
});

test("WebGL float renderability and filtering are independent claims", () =>
{
    const gl = webgl([ "EXT_color_buffer_float" ]);
    const report = CjsWebGLProbe.Detect({ OffscreenCanvas: gl.OffscreenCanvas });
    assert.equal(report.formatClaims.rgba32float.render, true);
    assert.equal(report.formatClaims.rgba32float.filter, false);
    assert.equal(report.formatClaims.rgba16float.filter, true);
});

test("WebGL releases its private context when reading extensions fails", () =>
{
    const gl = webgl();
    gl.context.getSupportedExtensions = () => { throw new Error("extensions refused"); };
    const report = CjsWebGLProbe.Detect({ OffscreenCanvas: gl.OffscreenCanvas });
    assert.equal(report.available, false);
    assert.equal(report.probeError, "extensions refused");
    assert.deepEqual(gl.calls, [ "WEBGL_lose_context", "released" ]);
});
