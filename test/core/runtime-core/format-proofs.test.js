import test from "node:test";
import assert from "node:assert/strict";
import { CreateProofBatch, CompareProofBatch, CreateProofFixture, ExpectedProofPixels, ProofPattern, DisplayProofPixel } from "../../../src/core/platform/formatProofs.js";
import { ProveWebGLFormats } from "../../../src/core/platform/webglFormatProofs.js";
import { TEXTURE_FORMATS } from "../../../src/trinityal/webgpu/core/textureLayout.js";

const claims = {
    rgba8unorm: { sample: true, filter: true, render: true, texture3D: true },
    "bc7-rgba-unorm": { sample: true, filter: true, render: false, texture3D: false }
};

function ExpectedAtlas(batch)
{
    const bytes = new Uint8Array(batch.cases.length * 32 * 32 * 4);
    for (const entry of batch.cases) bytes.set(entry.expected, entry.index * 32 * 32 * 4);
    return bytes;
}

test("proof records never promote untested or unclaimed usages", () =>
{
    const batch = CreateProofBatch(claims);
    assert.equal(batch.cases.length, 5);
    const results = CompareProofBatch(batch, ExpectedAtlas(batch));
    assert.equal(results.rgba8unorm.sample.status, "proven");
    assert.equal(results.rgba8unorm.texture3D.status, "unproven");
    assert.equal(results["bc7-rgba-unorm"].render.status, "not-claimed");
});

test("forced corruption fails exactly one format/usage while preserving claims", () =>
{
    const original = structuredClone(claims);
    const batch = CreateProofBatch(claims);
    const pixels = ExpectedAtlas(batch);
    const target = batch.cases.find(entry => entry.format === "bc7-rgba-unorm" && entry.usage === "filter");
    const offset = target.index * 32 * 32 * 4;
    pixels[offset] = pixels[offset] < 128 ? 255 : 0;
    const results = CompareProofBatch(batch, pixels);
    const failed = Object.entries(results).flatMap(([format, usages]) => Object.entries(usages).filter(([, value]) => value.status === "failed").map(([usage]) => [format, usage]));
    assert.deepEqual(failed, [["bc7-rgba-unorm", "filter"]]);
    assert.ok(results["bc7-rgba-unorm"].filter.maximumError > 127);
    assert.equal(results["bc7-rgba-unorm"].sample.status, "proven");
    assert.deepEqual(claims, original);
});

test("a GPU error is local to its case and has no fabricated observed maximum", () =>
{
    const batch = CreateProofBatch(claims);
    batch.cases[1].error = "synthetic GPU validation failure";
    const results = CompareProofBatch(batch, ExpectedAtlas(batch));
    assert.equal(results.rgba8unorm.filter.status, "failed");
    assert.equal(results.rgba8unorm.filter.maximumError, null);
    assert.equal(results.rgba8unorm.render.status, "proven");
});

test("linear-filter expectations differ from nearest for every current format", () =>
{
    for (const format of [ ...TEXTURE_FORMATS.keys(), "rg32float" ])
    {
        const fixture = CreateProofFixture(format);
        const nearest = ExpectedProofPixels(format, "sample", fixture);
        const linear = ExpectedProofPixels(format, "filter", fixture);
        let maximum = 0;
        for (let i = 0; i < linear.length; i++) maximum = Math.max(maximum, Math.abs(linear[i] - nearest[i]));
        assert.ok(maximum > 3, `${format}: filter case must reject nearest substitution (${maximum})`);
    }
});

test("all catalog fixtures and mode-spanning BC patterns produce finite expectations", () =>
{
    for (const format of [ ...TEXTURE_FORMATS.keys(), "rg32float" ])
    {
        const fixture = CreateProofFixture(format);
        assert.equal(fixture.values.length, 4096);
        assert.ok(fixture.values.every(Number.isFinite), format);
        assert.deepEqual(fixture.data, CreateProofFixture(format).data, `${format}: deterministic`);
    }
});

test("BC4 decoder replication is adjusted to the GPU's missing channel defaults", () =>
{
    const fixture = CreateProofFixture("bc4-r-snorm");
    for (let i = 0; i < fixture.values.length; i += 4)
    {
        assert.equal(fixture.values[i + 1], 0);
        assert.equal(fixture.values[i + 2], 0);
        assert.equal(fixture.values[i + 3], 1);
    }
});

test("float render patterns include negative and above-one values without clipping in the metric", () =>
{
    assert.deepEqual(ProofPattern(0, 7, true), [-2, 1.5, 1.5, 1]);
    assert.deepEqual(DisplayProofPixel("rgba32float", [-2, 1.5, 0, 1]), [64, 175, 128, 255]);
});

test("tolerances are independent data and a zero tolerance remains zero", () =>
{
    const batch = CreateProofBatch(claims, { rgba8unorm: { sample: 0 } });
    assert.equal(batch.cases[0].tolerance, 0);
    const pixels = ExpectedAtlas(batch); pixels[0]++;
    assert.equal(CompareProofBatch(batch, pixels).rgba8unorm.sample.status, "failed");
    assert.throws(() => CreateProofBatch(claims, { rgba8unorm: { sample: -1 } }), /tolerance/);
});

test("incomplete readback is rejected instead of comparing undefined pixels", () =>
{
    assert.throws(() => CompareProofBatch(CreateProofBatch(claims), new Uint8Array()), /Incomplete/);
});

test("empty or unsupported catalogs issue no proof cases", () =>
{
    assert.equal(CreateProofBatch({}).cases.length, 0);
    const batch = CreateProofBatch({ rgba8unorm: { sample: false, filter: false, render: false, texture3D: false } });
    assert.equal(batch.cases.length, 0);
    assert.equal(CompareProofBatch(batch, new Uint8Array()).rgba8unorm.sample.status, "not-claimed");
});

// A synthetic GL boundary supplies pixels independently of calls so these tests
// qualify error attribution, not shader or format support.
function ErrorContext(options = {})
{
    const catalog = { rgba8unorm: { sample: true, filter: true, render: false, texture3D: false } };
    const errors = [];
    let uploads = 0;
    let readbacks = 0;
    const gl = {
        NO_ERROR: 0, FRAMEBUFFER_COMPLETE: 0x8cd5,
        getError: () => errors.shift() ?? 0,
        isContextLost: () => false,
        createTexture: () => ({}), createFramebuffer: () => ({}),
        createProgram: () => ({}), createShader: () => ({}),
        getShaderParameter: () => true, getProgramParameter: () => true,
        checkFramebufferStatus: () => 0x8cd5,
        getUniformLocation: () => ({}),
        clear()
        {
            if (options.setupError) errors.push(0x502);
        },
        texImage2D()
        {
            if (++uploads !== 1) return;
            if (options.caseErrors) errors.push(0x500, 0x501);
            if (options.throwUpload) throw new Error("synthetic upload exception");
        },
        readPixels(x, y, width, height, format, type, pixels)
        {
            readbacks++;
            pixels.set(ExpectedAtlas(CreateProofBatch(catalog)));
        }
    };
    for (const name of [ "disable", "pixelStorei", "bindTexture", "texStorage2D", "bindFramebuffer",
        "framebufferTexture2D", "clearColor", "shaderSource", "compileShader", "attachShader", "linkProgram",
        "activeTexture", "texParameteri", "viewport", "useProgram", "uniform1i", "drawArrays",
        "deleteFramebuffer", "deleteTexture", "deleteProgram", "deleteShader" ]) gl[name] = () => {};
    return { gl, catalog, uploads: () => uploads, readbacks: () => readbacks };
}

test("WebGL setup errors abort the batch instead of failing its first format", () =>
{
    const context = ErrorContext({ setupError: true });
    assert.throws(() => ProveWebGLFormats(context.gl, context.catalog), /setup errors: 0x502/);
    assert.equal(context.uploads(), 0);
    assert.equal(context.readbacks(), 0);
    assert.equal(context.gl.getError(), context.gl.NO_ERROR);
});

for (const throwUpload of [ false, true ])
{
    test(`WebGL drains all case errors before the next case (upload throws: ${throwUpload})`, () =>
    {
        const context = ErrorContext({ caseErrors: true, throwUpload });
        const result = ProveWebGLFormats(context.gl, context.catalog);
        assert.equal(result.formatProofs.rgba8unorm.sample.status, "failed");
        assert.match(result.formatProofs.rgba8unorm.sample.reason, /0x500, 0x501/);
        if (throwUpload) assert.match(result.formatProofs.rgba8unorm.sample.reason, /upload exception/);
        assert.equal(result.formatProofs.rgba8unorm.filter.status, "proven");
        assert.equal(context.readbacks(), 1);
        assert.equal(context.gl.getError(), context.gl.NO_ERROR);
    });
}
