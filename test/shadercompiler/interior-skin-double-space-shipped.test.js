// The V5 space skin double (custom/interior/skinnedavatarbrdfsinglepassskin_double.fx) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double.sm_depth (its three tiers
// share their bytecode), translated to WGSL by the format reader, on Dawn.
//
// - The skin BRDF: one light of the same direction and colour on both sides. The shipped side has one interior light
//   whose attenuation, spot and spot-shadow terms are exactly 1 and no ambient; ours has the sun (sun scale 1, no
//   shadow), no tile lights and no ambient, environment or SH. Both read every varying from one storage record per
//   pixel, and every map at that pixel's texel, so both see the same bits. The colour compared is the one before
//   the output curves: the shipped stage is tapped where it adds the glow, ours through GetSkinDoubleSpaceColor in
//   a test technique. Negative controls change one input of ours and must differ. The shipped stage's acos is fxc's
//   polynomial and ours WGSL's acos; one test substitutes the polynomial into our printed stage to show that is the
//   only difference left.
// - The clip: Main and Depth discard the pixels the shipped Main discards, and Shadow those the shipped Shadow does.
// - The vertex stages: ours, on a skinned grid, gives the shipped stage's varyings, and writes no velocity where
//   nothing moved.
//
// Game files are never committed: the shipped container is read through tools-core's service and the file skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../src/resource/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { readEffectAnalysis } from "../../src/resource/formats/carbonEffect/index.js";
import { CjsWebgpuFormat } from "../../src/resource/formats/webgpu/index.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import { mat4, quat } from "../../src/global/math/index.js";
import { getDevice, releaseDevice } from "./support/dawn.js";
import { clientResources } from "../support/clientResources.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double.sm_depth";
const EFFECT = "/custom/interior/interior-skin-double-space-tap.fx";

// Our effect, plus a technique whose pixel stage writes the colour Main has before fog and output.
const SOURCE = `
#include "skinnedavatarbrdfsinglepassskin_double.fx"

float4 SkinDoubleTapPS( SkinDoubleVSOutput input ) : SV_Target0
{
    SkinDoubleSurface surface = GetSkinDoubleSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetSkinDoubleSpaceColor( surface, input.worldPosition, input.position.xy ), 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinDoubleVS();
        PixelShader = compile ps_5_0 SkinDoubleTapPS();
    }
}
`;

const W = 64;
const H = 48;
const SENTINEL = -12345;
const DIFFUSE_TOLERANCE = 1e-6;
const SPECULAR_TOLERANCE = 2e-4;
const f = Math.fround;

// ---------------------------------------------------------------- compiling both sides
/**
 * Compiles our effect with the tap technique for WebGPU at sm_depth.
 *
 * @returns {Map<string, { vertex: string, pixel: string, constants: object[], defaults: Uint8Array }>} Each
 *   technique's stages, with its pixel stage's constants and default bytes.
 */
function compileOurs()
{
    const read = path => (path === EFFECT ? SOURCE : readLibraryFile(path));
    const results = [];
    const factory = session =>
    {
        const compiler = new CjsFxEffectCompilerWebGPU(session);
        return {
            Create: () => compiler.Create(),
            CompileEffect: (text, defines, result) =>
            {
                const ok = compiler.CompileEffect(text, defines, result);
                results.push(result);
                return ok;
            }
        };
    };
    const defines = [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU)), new Macro("SHADERMODEL", "5") ];
    const { messages } = CompileEffectFile(EFFECT, { read, compilers: new Map([ [ Platform.PLATFORM_WEBGPU, factory ] ]), defines });
    assert.deepEqual(messages, []);
    const techniques = new Map();
    for (const technique of results[0].techniques)
    {
        const { stages } = technique.passes[0];
        const text = stage => (typeof stage.shaderData === "string" ? stage.shaderData : new TextDecoder().decode(stage.shaderData));
        const vertex = stages.find(stage => stage.type === 0), pixel = stages.find(stage => stage.type === 1);
        techniques.set(technique.name, {
            vertex: text(vertex),
            pixel: text(pixel),
            vertexConstants: { constants: vertex.constants, defaults: vertex.defaultValues },
            constants: pixel.constants,
            defaults: pixel.defaultValues
        });
    }
    return techniques;
}

/**
 * The shipped container's Main and Shadow passes, translated, with their pixel stages' constants and defaults.
 *
 * @param {Uint8Array} bytes The shipped container.
 * @returns {Map<string, object>} The two techniques, as compileOurs gives ours.
 */
function translateShipped(bytes)
{
    const { effectDescription } = readEffectAnalysis(bytes, { source: SHIPPED });
    const techniques = new Map();
    for (const name of [ "Main", "Shadow" ])
    {
        const built = CjsWebgpuFormat.buildEffect(bytes, { source: SHIPPED, mode: "selected", selection: { techniqueName: name, passIndex: 0, stageNames: [ "vertex", "pixel" ] } });
        const code = stageName => built.wgsl.shaders.find(shader => shader.stageName === stageName).code;
        const stages = effectDescription.techniques.find(t => t.name === name).passes[0].stageInputs;
        const pixel = stages.find(s => s.stageType === 1), vertex = stages.find(s => s.stageType === 0);
        techniques.set(name, {
            vertex: code("vertex"),
            pixel: code("pixel"),
            vertexConstants: { constants: vertex.constants, defaults: vertex.constantValues },
            constants: pixel.constants,
            defaults: pixel.constantValues
        });
    }
    return techniques;
}

/**
 * The shipped Main pixel stage, writing the colour it has after the light loop and the glow, before its filmic curve
 * and power of 1 / 2.2: the sum that adds SkinGlowColor (cb0 register 12) to the lights.
 *
 * @param {string} pixel The translated stage.
 * @returns {string} The tapped stage.
 */
function tapShipped(pixel)
{
    const glow = [ ...pixel.matchAll(/let (value\d+): vec3<f32> = \(\(vec3<f32>\(cb0\[12\]\.x, cb0\[12\]\.y, cb0\[12\]\.z\)/gu) ];
    assert.equal(glow.length, 1, "the glow sum");
    const write = [ ...pixel.matchAll(/let swizzleWrite0 = exp2\([^;]*\);/gu) ];
    assert.equal(write.length, 1, "the colour write");
    return pixel.replace(write[0][0], `let swizzleWrite0 = ${glow[0][1]};`);
}

/**
 * Our printed pixel stage with the skin lobe's tan( acos( x ) ) as fxc lowers acos in the shipped stage: the
 * polynomial sqrt( 1 - |x| ) * ( ( ( -0.0187293 |x| + 0.074261 ) |x| - 0.2121144 ) |x| + 1.5707288 ), mirrored for
 * x < 0 (Abramowitz and Stegun 4.4.45), then sin over cos. Our compiler prints WGSL's acos, so this isolates what
 * that difference costs; it changes nothing else.
 *
 * @param {string} pixel Our printed pixel stage.
 * @returns {string} The stage with fxc's acos.
 */
function withFxcAcos(pixel)
{
    const calls = pixel.match(/tan\(acos\((\w+)\)\)/gu);
    assert.equal(calls.length, 1, "the skin lobe's tan( acos( x ) )");
    const lowered = `
fn cjsTestFxcTanAcos(x: f32) -> f32
{
    let a = abs(x);
    let s = sqrt(1.0 - a);
    let p = ((-0.018729299 * a + 0.074261) * a - 0.21211439) * a + 1.5707288;
    let angle = p * s + select(0.0, s * p * -2.0 + 3.1415927, x < -x);
    return sin(angle) / cos(angle);
}
`;
    return pixel.replace(/tan\(acos\((\w+)\)\)/u, "cjsTestFxcTanAcos($1)") + lowered;
}

// ---------------------------------------------------------------- device and resources
const resources = await clientResources();
const skip = resources.skip ?? false;

let device;
let nearest;
let comparison;
const dummies = {};

/**
 * Parses a WGSL module's group-zero resources into bind group layout entries.
 *
 * @param {string} code The WGSL.
 * @param {number} visibility The shader stage.
 * @param {string} stage "vertex" or "pixel", which keys the stage's own resources.
 * @returns {object[]} The entries: binding, name, stage, layout and the WGSL type.
 */
function parseBindings(code, visibility, stage)
{
    const out = [];
    const re = /@group\((\d+)\)\s*@binding\((\d+)\)\s*var(<[^>]+>)?\s+(\w+)\s*:\s*([^;]+);/gu;
    for (const [ , group, binding, space, name, type ] of code.matchAll(re))
    {
        if (+group !== 0) continue;
        const entry = { binding: +binding, name, stage, visibility, type: type.trim() };
        if (space?.includes("uniform")) entry.layout = { buffer: { type: "uniform" } };
        else if (space?.includes("storage")) entry.layout = { buffer: { type: "read-only-storage" } };
        else if (/^sampler_comparison/u.test(type)) entry.layout = { sampler: { type: "comparison" } };
        else if (/^sampler/u.test(type)) entry.layout = { sampler: { type: "non-filtering" } };
        else if (/^texture_depth_2d/u.test(type)) entry.layout = { texture: { sampleType: "depth", viewDimension: "2d" } };
        else
        {
            const viewDimension = /cube/u.test(type) ? "cube" : /2d_array/u.test(type) ? "2d-array" : "2d";
            const sampleType = /<u32>/u.test(type) ? "uint" : /<i32>/u.test(type) ? "sint" : "unfilterable-float";
            entry.layout = { texture: { sampleType, viewDimension } };
        }
        out.push(entry);
    }
    return out;
}

const uniformBuffer = data =>
{
    const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
};

const storageBuffer = data =>
{
    const buffer = device.createBuffer({ size: Math.max(16, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
};

const texture = (format, w, h, data, bytesPerTexel, { layers = 1, dimension = "2d" } = {}) =>
{
    const made = device.createTexture({ size: [ w, h, layers ], format, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    device.queue.writeTexture({ texture: made }, data, { bytesPerRow: w * bytesPerTexel, rowsPerImage: h }, [ w, h, layers ]);
    return made.createView({ dimension });
};

/** A 1x1 rgba32float texture of one value. */
const solid = value => texture("rgba32float", 1, 1, new Float32Array(value), 16);

/**
 * The resource for a binding: the caller's by "stage:name" or by name, else a zero of the binding's type.
 *
 * @param {object} entry A parseBindings entry.
 * @param {object} bound The caller's resources.
 * @returns {GPUBuffer|GPUTextureView|GPUSampler} The resource.
 */
function resourceFor(entry, bound)
{
    const given = bound[`${entry.stage}:${entry.name}`] ?? bound[entry.name];
    if (given) return given;
    const { type } = entry;
    if (entry.layout.buffer?.type === "uniform") return uniformBuffer(new Float32Array(4 * +/, (\d+)>/u.exec(type)[1]));
    if (entry.layout.buffer) return storageBuffer(new Uint32Array(64));
    if (entry.layout.sampler) return entry.layout.sampler.type === "comparison" ? comparison : nearest;
    if (/^texture_depth_2d/u.test(type)) return dummies.depth;
    if (/cube/u.test(type)) return dummies.cube;
    if (/2d_array/u.test(type)) return dummies.array;
    if (/<u32>/u.test(type)) return dummies.uint;
    return dummies.zero;
}

/**
 * A constant buffer of registers, from register rows.
 *
 * @param {number} count The registers.
 * @param {Object<number, number[]>} rows The rows to set, by register.
 * @returns {Float32Array} The data.
 */
function registers(count, rows)
{
    const data = new Float32Array(count * 4);
    for (const [ r, values ] of Object.entries(rows)) data.set(values.map(f), +r * 4);
    return data;
}

/**
 * A stage's local constants: its defaults with some set by name.
 *
 * @param {{ constants: object[], defaults: Uint8Array }} stage A compiled or shipped stage.
 * @param {string} code The stage's WGSL, which sizes cb0.
 * @param {Object<string, number[]>} values The constants to set.
 * @returns {Float32Array} The data.
 */
function localConstants(stage, code, values)
{
    const count = +/var<uniform> cb0\s*:\s*array<vec4<f32>, (\d+)>/u.exec(code)[1];
    const data = new Float32Array(count * 4);
    new Uint8Array(data.buffer).set(stage.defaults.subarray(0, Math.min(stage.defaults.byteLength, data.byteLength)));
    for (const constant of stage.constants)
    {
        if (values[constant.name]) data.set(values[constant.name].map(f), constant.offset / 4);
    }
    return data;
}

/**
 * Creates a render pipeline for a vertex and pixel pair.
 *
 * @param {string} vertex The vertex WGSL.
 * @param {string} pixel The pixel WGSL.
 * @param {{ buffers?: object[], records?: boolean, targets?: number }} options Vertex buffers, or one point per
 *   record; and the colour targets.
 * @returns {Promise<object>} The pipeline and its group-zero bindings.
 */
async function pipeline(vertex, pixel, { buffers = [], records = false, targets = 1 })
{
    const byBinding = new Map();
    for (const entry of [ ...parseBindings(vertex, GPUShaderStage.VERTEX, "vertex"), ...parseBindings(pixel, GPUShaderStage.FRAGMENT, "pixel") ])
    {
        const had = byBinding.get(entry.binding);
        if (had) had.visibility |= entry.visibility;
        else byBinding.set(entry.binding, entry);
    }
    const bindings = [ ...byBinding.values() ].sort((a, b) => a.binding - b.binding);
    const group0 = device.createBindGroupLayout({ entries: bindings.map(b => ({ binding: b.binding, visibility: b.visibility, ...b.layout })) });
    const layouts = [ group0 ];
    if (records) layouts.push(device.createBindGroupLayout({ entries: [ { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } } ] }));
    device.pushErrorScope("validation");
    const made = device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: layouts }),
        vertex: { module: device.createShaderModule({ code: vertex }), entryPoint: "main", buffers },
        fragment: { module: device.createShaderModule({ code: pixel }), entryPoint: "main", targets: Array.from({ length: targets }, () => ({ format: "rgba32float" })) },
        primitive: { topology: records ? "point-list" : "triangle-list", cullMode: "none" }
    });
    const error = await device.popErrorScope();
    assert.equal(error, null, error?.message);
    return { pipeline: made, group0, bindings, targets, records };
}

/**
 * Draws into cleared rgba32float targets and reads them back.
 *
 * @param {object} entry A pipeline() result.
 * @param {object} bound The resources by name.
 * @param {{ records?: Float32Array, vertexBuffer?: GPUBuffer, vertexCount?: number }} geometry The records, or the vertices.
 * @returns {Promise<Float32Array[]>} The targets.
 */
async function draw(entry, bound, { records, vertexBuffer, vertexCount })
{
    device.pushErrorScope("validation");
    const entries = entry.bindings.map(b =>
    {
        const resource = resourceFor(b, bound);
        return { binding: b.binding, resource: resource instanceof GPUBuffer ? { buffer: resource } : resource };
    });
    const group = device.createBindGroup({ layout: entry.group0, entries });
    const targets = Array.from({ length: entry.targets }, () => device.createTexture({ size: [ W, H ], format: "rgba32float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC }));
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({ colorAttachments: targets.map(t => ({ view: t.createView(), loadOp: "clear", storeOp: "store", clearValue: [ SENTINEL, SENTINEL, SENTINEL, SENTINEL ] })) });
    pass.setPipeline(entry.pipeline);
    pass.setBindGroup(0, group);
    if (entry.records)
    {
        pass.setBindGroup(1, device.createBindGroup({ layout: entry.pipeline.getBindGroupLayout(1), entries: [ { binding: 0, resource: { buffer: storageBuffer(records) } } ] }));
        pass.draw(W * H);
    }
    else
    {
        pass.setVertexBuffer(0, vertexBuffer);
        pass.draw(vertexCount);
    }
    pass.end();
    const reads = targets.map(t =>
    {
        const buffer = device.createBuffer({ size: W * H * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        encoder.copyTextureToBuffer({ texture: t }, { buffer, bytesPerRow: W * 16 }, [ W, H ]);
        return buffer;
    });
    device.queue.submit([ encoder.finish() ]);
    const error = await device.popErrorScope();
    assert.equal(error, null, error?.message);
    const out = [];
    for (const buffer of reads)
    {
        await buffer.mapAsync(GPUMapMode.READ);
        out.push(new Float32Array(buffer.getMappedRange().slice(0)));
        buffer.destroy();
    }
    targets.forEach(t => t.destroy());
    return out;
}

// ---------------------------------------------------------------- per-pixel records
// A record: the pixel, the two texture coordinates, normal, tangent, binormal, eye minus position and its length,
// world position, last-frame clip position; eight vec4.
const RECORD = `struct Rec { pixel: vec4<f32>, uv: vec4<f32>, normal: vec4<f32>, tangent: vec4<f32>, binormal: vec4<f32>, toEye: vec4<f32>, world: vec4<f32>, lastClip: vec4<f32> };
@group(1) @binding(0) var<storage, read> recs: array<Rec>;
fn clipOf(p: vec4<f32>) -> vec4<f32> { return vec4<f32>(p.x / ${W}.0 * 2.0 - 1.0, 1.0 - p.y / ${H}.0 * 2.0, 0.5, 1.0); }`;

// The shipped stages read TEXCOORD0-5 at locations 1-6.
const RECORD_SHIPPED_VS = `${RECORD}
struct Out { @builtin(position) pos: vec4<f32>, @location(1) o1: vec4<f32>, @location(2) o2: vec4<f32>, @location(3) o3: vec4<f32>, @location(4) o4: vec4<f32>, @location(5) o5: vec4<f32>, @location(6) o6: vec4<f32> };
@vertex fn main(@builtin(vertex_index) i: u32) -> Out
{
    let r = recs[i];
    var o: Out;
    o.pos = clipOf(r.pixel);
    o.o1 = r.uv;
    o.o2 = vec4<f32>(r.normal.xyz, 0.0);
    o.o3 = vec4<f32>(r.tangent.xyz, 0.0);
    o.o4 = vec4<f32>(r.binormal.xyz, 0.0);
    o.o5 = r.toEye;
    o.o6 = vec4<f32>(r.world.xyz, 0.0);
    return o;
}`;

const RECORD_FIELDS = { texCoord: "uv", normal: "normal", tangent: "tangent", binormal: "binormal", eyeOffset: "toEye", worldPosition: "world", lastClipPosition: "lastClip" };

/**
 * A record vertex stage for one of our pixel stages, writing each varying it reads at its location.
 *
 * @param {string} pixel Our pixel WGSL.
 * @returns {string} The vertex WGSL.
 */
function recordOursVS(pixel)
{
    const stageIn = /struct cjs__StageInData_\d+\s*\{([^}]*)\}/u.exec(pixel)[1];
    const members = [ ...stageIn.matchAll(/@location\((\d+)\) cjs__(\w+?)_\d+ : (vec[34])<f32>,/gu) ];
    assert.ok(members.length > 0 && members.every(([ , , name ]) => RECORD_FIELDS[name]));
    const fields = members.map(([ , location, name, type ]) => `@location(${location}) ${name}: ${type}<f32>`).join(", ");
    const writes = members.map(([ , , name, type ]) => `o.${name} = r.${RECORD_FIELDS[name]}${type === "vec3" ? ".xyz" : ""};`).join("\n    ");
    return `${RECORD}
struct Out { @builtin(position) pos: vec4<f32>, ${fields} };
@vertex fn main(@builtin(vertex_index) i: u32) -> Out
{
    let r = recs[i];
    var o: Out;
    o.pos = clipOf(r.pixel);
    ${writes}
    return o;
}`;
}

/**
 * A deterministic number in [0, 1) from a pixel and a seed.
 *
 * @param {number} x The pixel x.
 * @param {number} y The pixel y.
 * @param {number} s The seed.
 * @returns {number} The number.
 */
function hash(x, y, s)
{
    let h = (x * 374761393 + y * 668265263 + s * 2147483647) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const norm = v => v.map(x => x / Math.hypot(...v));

/**
 * The records: each pixel at its texel's centre, with a normal leaning toward the light, a skewed and scaled tangent
 * frame, and an eye 1 to 20 units away. Every world position is the origin, so the shipped light's direction is the
 * same at every pixel.
 *
 * @param {number} seed The hash seed.
 * @param {number[]} toward The direction normals lean to.
 * @returns {Float32Array} The records.
 */
function makeRecords(seed, toward)
{
    const data = new Float32Array(W * H * 32);
    for (let y = 0; y < H; y++)
    {
        for (let x = 0; x < W; x++)
        {
            const rnd = k => hash(x, y, seed + k) * 2 - 1;
            const n = norm(toward.map((v, k) => 0.7 * v + rnd(k)));
            const t = [ 0, 1, 2 ].map(k => (0.8 + 0.4 * hash(x, y, seed + 9)) * rnd(3 + k));
            const b = [ 0, 1, 2 ].map(k => (0.8 + 0.4 * hash(x, y, seed + 10)) * rnd(6 + k));
            const dir = norm(n.map((v, k) => 0.8 * v + rnd(11 + k)));
            const dist = 1 + 19 * hash(x, y, seed + 14);
            const toEye = dir.map(v => f(v * dist));
            const u = (x + 0.5) / W, v = (y + 0.5) / H;
            data.set([ x + 0.5, y + 0.5, 0, 0, u, v, u, v, ...n, 0, ...t, 0, ...b, 0, ...toEye, f(Math.hypot(...toEye)), 0, 0, 0, 0, 0, 0, 0.5, 1 ], (y * W + x) * 32);
        }
    }
    return data;
}

/**
 * The per-pixel maps: random texels, with the shipped edge cases mixed in. Every 37th pixel's normal map is (1, 1),
 * whose unbent xy has length above 1, so where its cutout is full the shading normal is NaN (CE-284).
 *
 * @param {number} seed The hash seed.
 * @param {{ specular?: boolean }} options Whether SpecularMap has colour (else only its alpha).
 * @returns {{ maps: object, nanNormal: boolean[] }} The texture views by name, and which pixels have the CE-284 normal.
 */
function makeMaps(seed, { specular = true } = {})
{
    const rgba = fill =>
    {
        const data = new Float32Array(W * H * 4);
        for (let p = 0; p < W * H; p++) data.set(fill(p % W, Math.floor(p / W), p), p * 4);
        return texture("rgba32float", W, H, data, 16);
    };
    const r = (x, y, k) => hash(x, y, seed + k);
    const weights = [ 0, 0.2, 0.45, 0.5, 0.55, 0.8, 0.85, 0.9, 1 ];
    const nanNormal = [];
    const maps = {
        NormalMap: rgba((x, y, p) =>
        {
            // MaterialCutoutColor.w is 1.6, so the cutout is full where DiffuseMap.a reaches 0.625.
            nanNormal[p] = p % 37 === 0 && f(r(x, y, 28)) * f(1.6) >= 1;
            const m = r(x, y, 1) < 0.5 ? weights[Math.floor(r(x, y, 2) * weights.length)] : r(x, y, 3);
            return p % 37 === 0 ? [ 1, 1, 0, m ] : [ 0.1 + 0.8 * r(x, y, 4), 0.1 + 0.8 * r(x, y, 5), 0, m ];
        }),
        WrinkleNormalMap: rgba((x, y) => [ r(x, y, 6), r(x, y, 7), r(x, y, 8), r(x, y, 9) ]),
        WrinkleNormalCorrectionMap: rgba((x, y) => [ r(x, y, 10), r(x, y, 11), r(x, y, 12), r(x, y, 13) ]),
        WrinkleDiffuseMap: rgba((x, y) => [ r(x, y, 14), r(x, y, 15), r(x, y, 16), 1 ]),
        WrinkleZoneMap: rgba((x, y) => [ r(x, y, 17), r(x, y, 18), r(x, y, 19), r(x, y, 20) ]),
        SpecularMap: rgba((x, y) => [ ...(specular ? [ r(x, y, 21), r(x, y, 22), r(x, y, 23) ] : [ 0, 0, 0 ]), 0.85 * r(x, y, 24) ]),
        DiffuseMap: rgba((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ]),
        CutMaskMap: rgba((x, y) => [ r(x, y, 29), 0, 0, 1 ])
    };
    const fresnel = new Float32Array(16 * 32 * 4);
    for (let i = 0; i < 16 * 32; i++) fresnel.set([ hash(i, 0, seed + 30), hash(i, 1, seed + 31), 0, 1 ], i * 4);
    maps.FresnelLookupMap = texture("rgba32float", 16, 32, fresnel, 16);
    return { maps, nanNormal };
}

// The material, the same on both sides.
const MATERIAL = {
    MaterialSpecularCurve: [ 0.35, 40, 0.7, 0 ],
    MaterialCutoutColor: [ 0.6, 0.3, 0.2, 1.6 ],
    MaterialSpecularFactors: [ 0.9, 0.6, 0, 0 ],
    WrinkleDarkeningFactor: [ 0.8, 0.6, 0, 0 ],
    WrinkleNormalStrength1: [ 0.3, 0.2, 0.1, 0.4 ],
    WrinkleNormalStrength2: [ 0.1, 0.3, 0.2, 0.1 ],
    WrinkleNormalStrength3: [ 0.2, 0.1, 0.3, 0.2 ],
    WrinkleParams: [ 0.9, 0.7, 0, 0 ],
    SkinGlowSpecularAlpha: [ 0.4 ],
    SkinGlowColor: [ 0.7, 0.4, 0.2, 1 ],
    MaterialSpecularColor: [ 0.8, 0.7, 0.6, 1 ],
    MaterialLibraryID: [ 5, 0, 0, 0 ],
    Material2SpecularFactors: [ 0.5, 1.2, 0, 0 ],
    Material2SpecularCurve: [ 6, 24, 0.8, 0 ],
    Material2SpecularColor: [ 0.5, 0.6, 0.9, 1 ],
    Material2LibraryID: [ 17, 0, 0, 0 ]
};

// The first material's and the second's inputs swapped: a negative control.
const SWAPPED = {
    MaterialSpecularCurve: MATERIAL.Material2SpecularCurve,
    Material2SpecularCurve: MATERIAL.MaterialSpecularCurve,
    MaterialSpecularFactors: MATERIAL.Material2SpecularFactors,
    Material2SpecularFactors: MATERIAL.MaterialSpecularFactors,
    MaterialSpecularColor: MATERIAL.Material2SpecularColor,
    Material2SpecularColor: MATERIAL.MaterialSpecularColor,
    MaterialLibraryID: MATERIAL.Material2LibraryID,
    Material2LibraryID: MATERIAL.MaterialLibraryID
};

// The light: its position from the origin, a length whose square root is exact, and its colour.
const LIGHTS = [
    { position: [ 3, 4, 0 ], distance: 5 },
    { position: [ -2, 1, 2 ], distance: 3 }
];
const LIGHT_COLOR = [ 1.3, 0.9, 0.6 ];
const direction = light => light.position.map(v => f(v / light.distance));

/**
 * The shipped side's resources: one interior light at the light's position, radius 1e6 and falloff 64, so its
 * attenuation is exactly 1; its spot cone (cosines 3 and 2) gives a spot term of exactly 1; every spot-shadow map is
 * 1 and the light far beyond its depth, so its shadow is exactly 1; the scene ambient is 0.
 *
 * @param {object} shipped The shipped Main technique.
 * @param {object} c The case.
 * @returns {object} The resources by name.
 */
function shippedResources(shipped, c)
{
    const lights = new Float32Array(79 * 4);
    new Int32Array(lights.buffer)[0] = 1;
    for (let k = 0; k < 4; k++)
    {
        lights.set([ ...c.light.position, 1e6, ...LIGHT_COLOR, 64, 0, 0, 3, 2 ], (1 + 6 * k) * 4);
        lights.set([ 0, 0, 0, 0.5, 0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0, 0, 1 ], (63 + 4 * k) * 4);
    }
    const bound = {
        "pixel:cb0": uniformBuffer(localConstants(shipped, shipped.pixel, { ...MATERIAL, ...c.material })),
        cb2: uniformBuffer(registers(15, { 4: [ 0, 0, 0, 0 ], 9: [ 0, 0, 0, c.cull ], 14: [ 0, 0, 1, 1 ] })),
        cb4: uniformBuffer(lights),
        t7: dummies.one, t8: dummies.one, t9: dummies.one, t10: dummies.one, t11: dummies.noise
    };
    const names = [ "NormalMap", "WrinkleNormalMap", "WrinkleNormalCorrectionMap", "WrinkleDiffuseMap", "WrinkleZoneMap", "SpecularMap", "DiffuseMap" ];
    names.forEach((name, i) => { bound[`t${i}`] = c.maps[name]; });
    bound.t12 = c.maps.FresnelLookupMap;
    bound.t13 = c.maps.CutMaskMap;
    return bound;
}

/**
 * Our side's resources: the sun along the shipped light's direction with its colour, unshadowed, sun scale 1; no
 * tile lights; ambient, environment map and SH 0; SSAO 1; fog 0 and gamma 1.
 *
 * @param {object} ours One of our techniques.
 * @param {object} c The case; c.ours overrides our side's material and c.sunDirection its sun.
 * @returns {object} The resources by name.
 */
function oursResources(ours, c)
{
    return {
        "pixel:cb0": uniformBuffer(localConstants(ours, ours.pixel, { ...MATERIAL, ...c.material, ...c.ours, CharacterSpaceSceneData: [ c.cull, 1, 1, 0 ] })),
        "pixel:cb2": uniformBuffer(registers(118, { 12: [ ...(c.sunDirection ?? direction(c.light)), 0 ], 13: [ ...LIGHT_COLOR, 0 ], 14: [ 0, 0, 0, 0 ], 15: [ 0, 0, 0, 0 ], 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ] })),
        EveSpaceSceneShadowMap: dummies.one,
        SSAOMap: dummies.one,
        ...c.maps
    };
}

/**
 * Compares two colour targets over the pixels both cover.
 *
 * @param {Float32Array} a The shipped side's colour.
 * @param {Float32Array} b Our side's colour.
 * @param {boolean[]} [only] The pixels to compare; all by default.
 * @returns {object} The pixel count, coverage mismatches, non-finite count, largest absolute difference and largest
 *   relative difference (against the larger magnitude, over values above 1e-4), and how many exceed the specular
 *   tolerance (2e-4 relative plus 1e-6).
 */
function compare(a, b, only)
{
    const r = { cases: 0, covOnlyOne: 0, nonFinite: 0, maxAbs: 0, maxRel: 0, overSpecular: 0 };
    for (let p = 0; p < W * H; p++)
    {
        if (only && !only[p]) continue;
        const coveredA = a[p * 4] !== SENTINEL, coveredB = b[p * 4] !== SENTINEL;
        if (coveredA !== coveredB) { r.covOnlyOne++; continue; }
        if (!coveredA) continue;
        r.cases++;
        for (let c = 0; c < 3; c++)
        {
            const x = a[p * 4 + c], y = b[p * 4 + c];
            if (!Number.isFinite(x) || !Number.isFinite(y)) { r.nonFinite++; continue; }
            const d = Math.abs(x - y), m = Math.max(Math.abs(x), Math.abs(y));
            r.maxAbs = Math.max(r.maxAbs, d);
            if (m > 1e-4) r.maxRel = Math.max(r.maxRel, d / m);
            if (d > SPECULAR_TOLERANCE * m + 1e-6) r.overSpecular++;
        }
    }
    return r;
}

let shipped;
let ours;
const pipelines = {};
const measured = [];

/**
 * Builds the device, both sides' programs and the pipelines.
 */
async function setup()
{
    shipped = translateShipped(await resources.Read(SHIPPED));
    ours = compileOurs();
    device = await getDevice();
    nearest = device.createSampler({ magFilter: "nearest", minFilter: "nearest", mipmapFilter: "nearest", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
    comparison = device.createSampler({ compare: "greater" });
    dummies.zero = solid([ 0, 0, 0, 0 ]);
    dummies.one = solid([ 1, 1, 1, 1 ]);
    dummies.noise = solid([ 0.3, 0.3, 0.3, 0.3 ]);
    dummies.uint = texture("r32uint", 1, 1, new Uint32Array([ 0 ]), 4);
    dummies.cube = texture("rgba32float", 1, 1, new Float32Array(24), 16, { layers: 6, dimension: "cube" });
    dummies.array = texture("r32float", 1, 1, new Float32Array([ 0 ]), 4, { layers: 1, dimension: "2d-array" });
    dummies.depth = device.createTexture({ size: [ 1, 1 ], format: "depth32float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT }).createView();

    pipelines.shippedTap = await pipeline(RECORD_SHIPPED_VS, tapShipped(shipped.get("Main").pixel), { records: true });
    pipelines.shippedMain = await pipeline(RECORD_SHIPPED_VS, shipped.get("Main").pixel, { records: true });
    pipelines.shippedShadow = await pipeline(RECORD_SHIPPED_VS, shipped.get("Shadow").pixel, { records: true });
    pipelines.oursTap = await pipeline(recordOursVS(ours.get("Tap").pixel), ours.get("Tap").pixel, { records: true });
    pipelines.oursTapFxcAcos = await pipeline(recordOursVS(ours.get("Tap").pixel), withFxcAcos(ours.get("Tap").pixel), { records: true });
    pipelines.oursMain = await pipeline(recordOursVS(ours.get("Main").pixel), ours.get("Main").pixel, { records: true, targets: 2 });
    pipelines.oursDepth = await pipeline(recordOursVS(ours.get("Depth").pixel), ours.get("Depth").pixel, { records: true });
    pipelines.oursShadow = await pipeline(recordOursVS(ours.get("Shadow").pixel), ours.get("Shadow").pixel, { records: true });
}

if (!skip) await setup();

/**
 * Draws one case through the tapped shipped stage and our tap.
 *
 * @param {object} c The case: light, cull, maps, records, material, and our side's overrides.
 * @returns {Promise<object>} The comparison, over all pixels and over the CE-284 pixels.
 */
async function drawLit(c)
{
    const [ a ] = await draw(pipelines.shippedTap, shippedResources(shipped.get("Main"), c), { records: c.records });
    const [ b ] = await draw(c.fxcAcos ? pipelines.oursTapFxcAcos : pipelines.oursTap, oursResources(ours.get("Tap"), c), { records: c.records });
    return { all: compare(a, b), nan: compare(a, b, c.nanNormal), a, b };
}

/**
 * A lit case.
 *
 * @param {number} seed The seed.
 * @param {object} options The light, cull direction, material overrides and whether SpecularMap has colour.
 * @returns {object} The case.
 */
function litCase(seed, { light = LIGHTS[0], cull = 1, material = {}, specular = true } = {})
{
    const { maps, nanNormal } = makeMaps(seed, { specular });
    return { light, cull, material, maps, nanNormal, records: makeRecords(seed, direction(light)) };
}

// ---------------------------------------------------------------- tests
test("with no specular colour, our skin's diffuse matches the shipped stage's to 1e-6", { skip }, async () =>
{
    for (const [ seed, light, cull ] of [ [ 101, LIGHTS[0], 1 ], [ 202, LIGHTS[1], -1 ] ])
    {
        const { all } = await drawLit(litCase(seed, { light, cull, specular: false }));
        measured.push([ "diffuse", seed, all ]);
        assert.equal(all.cases, W * H);
        assert.equal(all.covOnlyOne, 0);
        assert.equal(all.nonFinite, 0);
        assert.ok(all.maxAbs <= DIFFUSE_TOLERANCE, `diffuse differs by ${all.maxAbs}`);
    }
});

const LIT_CASES = [
    [ 303, { light: LIGHTS[0], cull: 1 } ],
    [ 404, { light: LIGHTS[1], cull: -1, material: { SkinGlowThreshold: [ 0.6 ], TransformUV0: [ 0.1, -0.2, 1.3, 0.9 ] } } ]
];

// Measured 3.3e-4 relative on 3 of 18,432 channels (case 404): the shipped stage's acos is fxc's polynomial, ours
// WGSL's acos, and the skin lobe's exp( -tan^2 / m^2 ) magnifies the difference where m is small. The next test
// shows that is the whole difference.
test("our skin's diffuse and specular match the shipped stage's to 2e-4 relative, with glow and a UV transform", { skip, todo: "compiler: fxc lowers acos to a polynomial, ours prints WGSL acos" }, async () =>
{
    for (const [ seed, options ] of LIT_CASES)
    {
        const { all } = await drawLit(litCase(seed, options));
        measured.push([ "lit", seed, all ]);
        assert.equal(all.cases, W * H);
        assert.equal(all.nonFinite, 0);
        assert.equal(all.overSpecular, 0, `largest relative difference ${all.maxRel}`);
    }
});

test("with fxc's acos lowering in our printed stage, diffuse and specular match the shipped stage's to 2e-5 relative", { skip }, async () =>
{
    for (const [ seed, options ] of LIT_CASES)
    {
        const { all } = await drawLit({ ...litCase(seed, options), fxcAcos: true });
        measured.push([ "lit, fxc acos", seed, all ]);
        assert.equal(all.cases, W * H);
        assert.equal(all.nonFinite, 0);
        assert.ok(all.maxRel <= 2e-5 && all.maxAbs <= 1e-5, `largest differences ${all.maxRel} relative, ${all.maxAbs} absolute`);
    }
});

test("CE-284: where the shading normal is NaN, ours writes the shipped stage's finite colour", { skip }, async () =>
{
    const c = litCase(505);
    const { nan } = await drawLit(c);
    measured.push([ "CE-284", 505, nan ]);
    // The pixels whose cutout is full: DiffuseMap.a * 1.6 of at least 1.
    assert.ok(nan.cases > 15, `${nan.cases} CE-284 pixels`);
    assert.equal(nan.nonFinite, 0);
    assert.equal(nan.overSpecular, 0);
});

test("negative controls: our materials swapped, or our sun turned, differ from the shipped stage", { skip }, async () =>
{
    const c = litCase(303);
    assert.equal((await drawLit(c)).all.overSpecular, 0);
    const swapped = (await drawLit({ ...c, ours: SWAPPED })).all;
    const turned = (await drawLit({ ...c, sunDirection: direction(LIGHTS[1]) })).all;
    measured.push([ "swapped", 303, swapped ], [ "turned", 303, turned ]);
    assert.ok(swapped.maxRel > 1e-2 && swapped.overSpecular > 100, `swapped: ${swapped.maxRel}`);
    assert.ok(turned.maxRel > 1e-2 && turned.overSpecular > 100, `turned: ${turned.maxRel}`);
});

test("Main and Depth discard the pixels the shipped Main discards, and Shadow those the shipped Shadow discards", { skip }, async () =>
{
    const { maps } = makeMaps(606);
    const records = makeRecords(606, direction(LIGHTS[0]));
    const covered = target => Array.from({ length: W * H }, (_, p) => target[p * 4] !== SENTINEL);
    const count = mask => mask.filter(Boolean).length;
    // Over all the settings, how many pixels the clipped draws kept and discarded, so the comparisons are not empty.
    const totals = { mainKept: 0, mainDiscarded: 0, shadowKept: 0, shadowDiscarded: 0 };
    for (const DecalClip of [ 0, 1 ])
    {
        for (const CutMaskInfluence of [ 0, 0.35, 1, 1.4 ])
        {
            for (const opacity of [ 1, 0.85 ])
            {
                const material = { DecalClip: [ DecalClip ], CutMaskInfluence: [ CutMaskInfluence ], MaterialDiffuseColor: [ 1, 1, 1, opacity ] };
                const c = { light: LIGHTS[0], cull: 1, maps, material };
                const label = `DecalClip ${DecalClip}, CutMaskInfluence ${CutMaskInfluence}, opacity ${opacity}`;

                const [ shippedMain ] = await draw(pipelines.shippedMain, shippedResources(shipped.get("Main"), c), { records });
                const [ oursMain ] = await draw(pipelines.oursMain, oursResources(ours.get("Main"), c), { records });
                const [ oursDepth ] = await draw(pipelines.oursDepth, oursResources(ours.get("Depth"), c), { records });
                assert.deepEqual(covered(oursMain), covered(shippedMain), `Main, ${label}`);
                assert.deepEqual(covered(oursDepth), covered(shippedMain), `Depth, ${label}`);
                const kept = count(covered(shippedMain));
                if (DecalClip)
                {
                    totals.mainKept += kept;
                    totals.mainDiscarded += W * H - kept;
                }
                else
                {
                    assert.equal(kept, W * H, `Main keeps ${kept}, ${label}`);
                }

                const shadowBound = { "pixel:cb0": uniformBuffer(localConstants(shipped.get("Shadow"), shipped.get("Shadow").pixel, material)), cb2: uniformBuffer(registers(15, { 14: [ 0, 0, 1, 10 ] })), t0: maps.DiffuseMap, t1: maps.CutMaskMap };
                const [ shippedShadow ] = await draw(pipelines.shippedShadow, shadowBound, { records });
                const [ oursShadow ] = await draw(pipelines.oursShadow, oursResources(ours.get("Shadow"), c), { records });
                assert.deepEqual(covered(oursShadow), covered(shippedShadow), `Shadow, ${label}`);
                const cast = count(covered(shippedShadow));
                totals.shadowKept += cast;
                totals.shadowDiscarded += W * H - cast;
            }
        }
    }
    measured.push([ "coverage", 606, totals ]);
    for (const [ name, value ] of Object.entries(totals)) assert.ok(value > 1000, `${name} ${value}`);
});

// ---------------------------------------------------------------- vertex stages on a skinned grid
const GRID = 12;
const JOINTS = [ 3, 17, 40, 68 ];

/**
 * A skinned grid: per vertex the position, four weights, four joint indices, two texture coordinates, normal,
 * tangent and binormal, in the shipped stage's input order (also ours), 24 floats.
 *
 * @returns {{ buffer: GPUBuffer, count: number }} The triangles.
 */
function makeGrid()
{
    const vertex = (i, j) =>
    {
        const u = i / GRID, v = j / GRID, x = u * 2 - 1, y = v * 2 - 1;
        const w = [ 0.1 + u, 0.1 + v, 0.3, 0.2 ];
        const s = w.reduce((a, b) => a + b, 0);
        return { p: [ x, y, 0.3 * Math.sin(2.1 * x) * Math.cos(1.3 * y) ], w: w.map(k => k / s), uv0: [ u, v ], uv1: [ v, 1 - u ],
            n: [ 0.2 * x, -0.1 * y, 1 ], t: [ 1, 0.1 * y, -0.2 ], b: [ 0.05, 1, 0.1 * x ] };
    };
    const triangles = [];
    for (let j = 0; j < GRID; j++)
    {
        for (let i = 0; i < GRID; i++)
        {
            for (const [ di, dj ] of [ [ 0, 0 ], [ 1, 0 ], [ 1, 1 ], [ 0, 0 ], [ 1, 1 ], [ 0, 1 ] ]) triangles.push(vertex(i + di, j + dj));
        }
    }
    const data = new ArrayBuffer(triangles.length * 96);
    const floats = new Float32Array(data), uints = new Uint32Array(data);
    triangles.forEach((g, k) =>
    {
        const o = k * 24;
        floats.set([ ...g.p, ...g.w ], o);
        uints.set(JOINTS, o + 7);
        floats.set([ ...g.uv0, ...g.n, ...g.t, ...g.b, ...g.uv1 ], o + 11);
    });
    const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buffer, 0, data);
    return { buffer, count: triangles.length };
}

const GRID_LAYOUT = [ { arrayStride: 96, attributes: [
    { shaderLocation: 0, offset: 0, format: "float32x3" }, { shaderLocation: 1, offset: 12, format: "float32x4" },
    { shaderLocation: 2, offset: 28, format: "uint32x4" }, { shaderLocation: 3, offset: 44, format: "float32x2" },
    { shaderLocation: 4, offset: 52, format: "float32x3" }, { shaderLocation: 5, offset: 64, format: "float32x3" },
    { shaderLocation: 6, offset: 76, format: "float32x3" }, { shaderLocation: 7, offset: 88, format: "float32x2" } ] } ];

/**
 * The scene's matrices as registers, through runtime math in Carbon's row-vector layout: a camera, the object's world
 * transform, and four joints. A matrix a shader reads column-major, as mul( v, M ), is stored transposed; the skinned
 * world matrix holds Carbon's rows, as Tr2PerObjectDataSkinned writes it.
 *
 * @returns {object} The register rows.
 */
function sceneRegisters()
{
    const view = mat4.lookAtCarbon(mat4.create(), [ 0.3, 0.25, 2.6 ], [ 0, 0, 0 ], [ 0, 1, 0 ]);
    const projection = mat4.perspectiveFovCarbon(mat4.create(), 0.9, W / H, 0.5, 50);
    const viewProjection = mat4.multiply(mat4.create(), projection, view);
    const inverseView = mat4.invert(mat4.create(), view);
    const world = mat4.fromRotationTranslationScale(mat4.create(), quat.setAxisAngle(quat.create(), norm([ 0.3, 1, 0.2 ]), 0.4), [ 0.1, -0.05, 0.2 ], [ 1.1, 0.9, 1.05 ]);
    const columns = m => [ 0, 1, 2, 3 ].map(c => [ m[c], m[4 + c], m[8 + c], m[12 + c] ]);
    const rows = m => [ 0, 1, 2, 3 ].map(r => Array.from(m.subarray(r * 4, r * 4 + 4)));
    const joints = {};
    JOINTS.forEach((index, k) =>
    {
        const joint = mat4.fromRotationTranslationScale(mat4.create(), quat.setAxisAngle(quat.create(), norm([ k, 1, 0.5 ]), 0.2 * (k + 1)), [ 0.05 * k, -0.03 * k, 0.02 ], [ 1 + 0.05 * k, 1, 1 - 0.04 * k ]);
        columns(joint).slice(0, 3).forEach((row, i) => { joints[index * 3 + i] = row; });
    });
    return { viewProjection: columns(viewProjection), inverseView: rows(inverseView), world: rows(world), joints };
}

/**
 * A pixel stage that writes two of a vertex stage's varyings to two targets, a vec3 with w 0.
 *
 * @param {string} inputs The input struct members.
 * @param {[string, string]} names The two members.
 * @returns {string} The WGSL.
 */
function dumpPS(inputs, names)
{
    const widen = name => (inputs.includes(`${name}: vec3`) ? `vec4<f32>(i.${name}, 0.0)` : `i.${name}`);
    return `struct In { ${inputs} };
struct Out { @location(0) a: vec4<f32>, @location(1) b: vec4<f32> };
@fragment fn main(i: In) -> Out { var o: Out; o.a = ${widen(names[0])}; o.b = ${widen(names[1])}; return o; }`;
}

const SHIPPED_VARYINGS = "@location(1) uv: vec4<f32>, @location(2) n: vec4<f32>, @location(3) t: vec4<f32>, @location(4) b: vec4<f32>, @location(5) e: vec4<f32>, @location(6) p: vec4<f32>";
const OURS_VARYINGS = "@location(0) uv: vec4<f32>, @location(1) n: vec3<f32>, @location(2) t: vec3<f32>, @location(3) b: vec3<f32>, @location(4) e: vec4<f32>, @location(5) p: vec3<f32>";

test("our Main vertex stage gives the shipped one's varyings on a skinned grid, and no velocity where nothing moved", { skip }, async () =>
{
    const grid = makeGrid();
    const scene = sceneRegisters();
    const transform = [ 0.1, -0.2, 1.3, 0.9 ];

    const shippedVS = { cb1: registers(10, { ...Object.fromEntries(scene.inverseView.map((r, i) => [ i, r ])), ...Object.fromEntries(scene.viewProjection.map((r, i) => [ 6 + i, r ])) }),
        cb3: registers(212, { ...scene.joints, ...Object.fromEntries(scene.world.map((r, i) => [ 207 + i, r ])) }) };
    const oursFrame = () => registers(46, { ...Object.fromEntries(scene.inverseView.map((r, i) => [ i, r ])), ...Object.fromEntries(scene.viewProjection.map((r, i) => [ 4 + i, r ])), ...Object.fromEntries(scene.viewProjection.map((r, i) => [ 28 + i, r ])) });
    const oursObject = moved =>
    {
        const last = moved ? scene.world.map((r, i) => (i === 3 ? [ r[0] + 0.05, r[1] - 0.04, r[2], r[3] ] : r)) : scene.world;
        const lastJoints = Object.fromEntries(Object.entries(scene.joints).map(([ r, v ]) => [ 216 + +r, v ]));
        return registers(427, { ...scene.joints, ...Object.fromEntries(scene.world.map((r, i) => [ 207 + i, r ])), ...lastJoints, ...Object.fromEntries(last.map((r, i) => [ 423 + i, r ])) });
    };

    const shippedBound = { "vertex:cb0": uniformBuffer(registers(1, { 0: transform })), cb1: uniformBuffer(shippedVS.cb1), cb3: uniformBuffer(shippedVS.cb3) };
    const oursBound = { "vertex:cb0": uniformBuffer(registers(1, { 0: transform })), cb1: uniformBuffer(oursFrame()), cb3: uniformBuffer(oursObject(false)) };
    const geometry = { vertexBuffer: grid.buffer, vertexCount: grid.count };

    let worst = 0;
    let coverageMismatch = 0;
    for (const names of [ [ "uv", "n" ], [ "t", "b" ], [ "e", "p" ] ])
    {
        const a = await draw(await pipeline(shipped.get("Main").vertex, dumpPS(SHIPPED_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), shippedBound, geometry);
        const b = await draw(await pipeline(ours.get("Main").vertex, dumpPS(OURS_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), oursBound, geometry);
        for (let target = 0; target < 2; target++)
        {
            const width = names[target] === "uv" || names[target] === "e" ? 4 : 3;
            for (let p = 0; p < W * H; p++)
            {
                const coveredA = a[target][p * 4] !== SENTINEL, coveredB = b[target][p * 4] !== SENTINEL;
                if (coveredA !== coveredB) { coverageMismatch++; continue; }
                if (!coveredA) continue;
                for (let c = 0; c < width; c++)
                {
                    const x = a[target][p * 4 + c], y = b[target][p * 4 + c];
                    worst = Math.max(worst, Math.abs(x - y) / Math.max(1, Math.abs(x)));
                }
            }
        }
        if (names[0] === "uv") assert.ok(a[0].filter((v, i) => i % 4 === 0 && v !== SENTINEL).length > 500);
    }
    measured.push([ "varyings", 0, { worst, coverageMismatch } ]);
    assert.ok(worst < 2e-6, `varyings differ by ${worst}`);
    assert.equal(coverageMismatch, 0);

    // Our Main, with last frame's joints, world and view projection those of this frame: no velocity; with last
    // frame's world moved: velocity.
    const main = await pipeline(ours.get("Main").vertex, ours.get("Main").pixel, { buffers: GRID_LAYOUT, targets: 2 });
    const frame = { "pixel:cb2": uniformBuffer(registers(118, { 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ] })) };
    const still = await draw(main, { ...oursBound, ...frame }, geometry);
    const moved = await draw(main, { ...oursBound, cb3: uniformBuffer(oursObject(true)), ...frame }, geometry);
    const stillCovered = still[1].filter((v, i) => i % 4 === 0 && v !== SENTINEL);
    assert.ok(stillCovered.length > 500);
    assert.ok(stillCovered.every(v => v === 0));
    assert.ok(still[1].every((v, i) => i % 4 !== 1 || v === 0 || v === SENTINEL));
    const movedCount = moved[1].filter((v, i) => i % 4 === 0 && v !== SENTINEL && v !== 0).length;
    assert.ok(movedCount > 500, `${movedCount} moving pixels`);
});

test("report the measured differences", { skip }, () =>
{
    for (const [ name, seed, r ] of measured) console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
});
