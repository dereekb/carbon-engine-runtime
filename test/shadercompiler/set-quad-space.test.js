// The set shader (custom/interior/setquad.fx), a set's part of the shipped
// res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth that also reads the shadow map atlas:
// it compiles for WebGPU at every tier, has the five techniques a space object is drawn with, the two casters carry
// the avatars' casters' states, and Main binds the atlas, which no variant of quadv5 does. A placed and turned set lands
// where its matrix says in every pass: each compiled vertex stage is drawn in Dawn, one vertex a draw.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../src/resource/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { readEffectAnalysis } from "../../src/resource/formats/carbonEffect/index.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import { getDevice, releaseDevice } from "./support/dawn.js";

after(releaseDevice);

const EFFECT = "/custom/interior/setquad.fx";
const VERTEX = 0;
const PIXEL = 1;

// Carbon's FX names: CULLMODE 22 (CW is stored as 3), COLORWRITEENABLE 168, SLOPESCALEDEPTHBIAS 175, DEPTHBIAS 195.
const ONE = 0x3f800000;
const MINUS_ONE = 0xbf800000;

function compile(shaderModel)
{
    const factory = session =>
    {
        const compiler = new CjsFxEffectCompilerWebGPU(session);
        return { Create: () => compiler.Create(), CompileEffect: (text, defines, result) => compiler.CompileEffect(text, defines, result) };
    };
    const platform = Platform.PLATFORM_WEBGPU;
    const defines = [ new Macro("PLATFORM", GetPlatformIdString(platform)), new Macro("SHADERMODEL", String(shaderModel)) ];
    return CompileEffectFile(EFFECT, { read: readLibraryFile, compilers: new Map([ [ platform, factory ] ]), defines });
}

function readBack(bytes)
{
    const { effectDescription: description } = readEffectAnalysis(bytes, { source: EFFECT });
    return Object.fromEntries(description.techniques.map(t => [ t.name, t.passes[0] ]));
}

const pixelOf = pass => pass.stageInputs.find(s => s.stageType === PIXEL);

for (const [ tier, shaderModel ] of [ [ "sm_lo", 3 ], [ "sm_hi", 4 ], [ "sm_depth", 5 ] ])
{
    test(`the set shader compiles for WebGPU at ${tier}, with the techniques a space object draws with`, () =>
    {
        const { bytes, messages } = compile(shaderModel);
        assert.deepEqual(messages, []);
        assert.deepEqual(Object.keys(readBack(bytes)), [ "Main", "Depth", "Picking", "Shadow", "DynamicLightShadow" ]);
    });
}

const PASSES = readBack(compile(5).bytes);

test("the set shader's Main reads the shadow map atlas, and only the maps a set gives", () =>
{
    const names = [ ...pixelOf(PASSES.Main).resources.values() ].map(r => r.name);
    for (const name of [ "ShadowMapAtlas", "LightBuffer", "LightIndexBuffer", "EveSpaceSceneShadowMap", "SSAOMap", "EveSpaceSceneEnvMap" ]) assert.ok(names.includes(name), name);
    assert.deepEqual(names.filter(n => /Map$/u.test(n) && !/^(EveSpaceScene|SSAO)/u.test(n)).sort(), [ "AlbedoMap", "GlowMap", "NormalMap", "RoughnessMap" ]);
});

test("the set shader's two casters draw depth alone, turned faces only, biased with the way each depth runs", () =>
{
    const states = pass => pass.renderStateValues.map(s => [ s.state, s.value ]);
    assert.deepEqual(states(PASSES.Shadow), [ [ 22, 3 ], [ 168, 0 ], [ 175, ONE ], [ 195, ONE ] ]);
    assert.deepEqual(states(PASSES.DynamicLightShadow), [ [ 22, 3 ], [ 168, 0 ], [ 175, MINUS_ONE ], [ 195, MINUS_ONE ] ]);
    for (const name of [ "Main", "Depth", "Picking" ]) assert.deepEqual(states(PASSES[name]), [], name);
    for (const name of [ "Shadow", "DynamicLightShadow" ]) assert.equal([ ...pixelOf(PASSES[name]).resources.values() ].length, 0, name);
});

// --------------------------------------------------------------------------------------------------
// Where a placed set lands
// --------------------------------------------------------------------------------------------------

// The view: x and y from -16 to 16 m over SIZE texels, z from 0 to 64 m over the depth range.
const SIZE = 64;
const HALF = 16;
const DEPTH = 64;

// A set at [6, 0, 3] turned 35 degrees and tipped 20, and where it stood the frame before.
const PLACE = placed(35, 20, [ 6, 0, 3 ]);
const PLACE_LAST = placed(15, -10, [ 4, 2, 9 ]);

// Tangent x, bitangent y, normal z (Tangents.fxh).
const PACKED_FRAME = [ 0.5, 0.75, 0.75, 0.75 ];
const POINTS = [ [ 0, 0, 0 ], [ 4, 0, 0 ], [ 0, 3, 0 ], [ -2, 1, 5 ] ];

/**
 * A place: the images of the three axes, and the position.
 *
 * @param {number} heading Degrees about y.
 * @param {number} pitch Degrees about the turned x.
 * @param {number[]} position Metres.
 * @returns {number[][]} The x, y and z axes' images and the position, the rows of a row-vector matrix.
 */
function placed(heading, pitch, position)
{
    const [ h, p ] = [ heading, pitch ].map(degrees => degrees * Math.PI / 180);
    const [ sh, ch, sp, cp ] = [ Math.sin(h), Math.cos(h), Math.sin(p), Math.cos(p) ];
    return [ [ ch, 0, -sh ], [ sh * sp, cp, ch * sp ], [ sh * cp, -sp, ch * cp ], position ];
}

/** @returns {number[]} A direction turned as the place is. */
const turn = (place, v) => [ 0, 1, 2 ].map(i => v[0] * place[0][i] + v[1] * place[1][i] + v[2] * place[2][i]);

/** @returns {number[]} A point of the set, in the world. */
const land = (place, v) => turn(place, v).map((x, i) => x + place[3][i]);

/** @returns {number[]} The place's matrix as the engine stores it (RawData.WriteTransposed): a column a register. */
const stored = place => [ 0, 1, 2 ].flatMap(i => place.map(row => row[i])).concat(0, 0, 0, 1);

/**
 * Draws one vertex as a point with a pass's compiled vertex stage, and reads what its pixel is given.
 *
 * @param {object} pass The pass read back from the container.
 * @param {number[]} point The vertex, in the set's own space.
 * @param {boolean} surface Whether the stage gives the surface's varyings too (SetVS), or the position alone (SetPositionVS).
 * @returns {Promise<number[][]>} The pixel's position, normal, tangent, bitangent, world position and last clip position.
 */
async function drawPoint(pass, point, surface)
{
    const device = await getDevice();
    const vertex = new TextDecoder().decode(pass.stageInputs.find(s => s.stageType === VERTEX).sourceProgram.bytes);
    const varyings = surface ? ", @location(1) n : vec3f, @location(2) t : vec3f, @location(3) b : vec3f, @location(5) w : vec3f, @location(6) l : vec4f" : "";
    const rows = surface ? "seen[1] = vec4f(n, 0.0); seen[2] = vec4f(t, 0.0); seen[3] = vec4f(b, 0.0); seen[4] = vec4f(w, 0.0); seen[5] = l;" : "";
    const fragment = `@group(1) @binding(0) var<storage, read_write> seen : array<vec4f, 6>;
@fragment fn main(@builtin(position) p : vec4f${varyings}) -> @location(0) vec4f { seen[0] = p; ${rows} return vec4f(1.0); }`;

    const buffer = (data, usage) =>
    {
        const made = device.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(made, 0, data);
        return made;
    };
    // PerFrameVS (b1): the view and projection of this frame and of the last. PerObjectVS (b3): the place and the last.
    const frame = new Float32Array(46 * 4);
    const view = [ 1 / HALF, 0, 0, 0, 0, 1 / HALF, 0, 0, 0, 0, 1 / DEPTH, 0, 0, 0, 0, 1 ];
    frame.set(view, 4 * 4);
    frame.set(view, 28 * 4);
    const object = new Float32Array(29 * 4);
    object.set(stored(PLACE), 0);
    object.set(stored(PLACE_LAST), 4 * 4);

    device.pushErrorScope("validation");
    const pipeline = device.createRenderPipeline({
        layout: "auto",
        vertex: {
            module: device.createShaderModule({ code: vertex }), entryPoint: "main",
            buffers: [ { arrayStride: 36, attributes: [
                { shaderLocation: 0, offset: 0, format: "float32x3" }, { shaderLocation: 1, offset: 12, format: "float32x4" }, { shaderLocation: 2, offset: 28, format: "float32x2" }
            ] } ]
        },
        fragment: { module: device.createShaderModule({ code: fragment }), entryPoint: "main", targets: [ { format: "rgba8unorm" } ] },
        primitive: { topology: "point-list" }
    });
    const seen = buffer(new Float32Array(24).fill(NaN), GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    const readback = device.createBuffer({ size: seen.size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const bind = (group, buffers) => device.createBindGroup({ layout: pipeline.getBindGroupLayout(group), entries: buffers.map((b, binding) => ({ binding, resource: { buffer: b } })) });
    const target = device.createTexture({ size: [ SIZE, SIZE ], format: "rgba8unorm", usage: GPUTextureUsage.RENDER_ATTACHMENT });
    const encoder = device.createCommandEncoder();
    const draw = encoder.beginRenderPass({ colorAttachments: [ { view: target.createView(), loadOp: "clear", storeOp: "store" } ] });
    draw.setPipeline(pipeline);
    draw.setBindGroup(0, bind(0, [ buffer(frame, GPUBufferUsage.UNIFORM), buffer(object, GPUBufferUsage.UNIFORM) ]));
    draw.setBindGroup(1, bind(1, [ seen ]));
    draw.setVertexBuffer(0, buffer(new Float32Array([ ...point, ...PACKED_FRAME, 0, 0 ]), GPUBufferUsage.VERTEX));
    draw.draw(1);
    draw.end();
    encoder.copyBufferToBuffer(seen, 0, readback, 0, seen.size);
    device.queue.submit([ encoder.finish() ]);
    const error = await device.popErrorScope();
    assert.equal(error, null, error?.message);
    await readback.mapAsync(GPUMapMode.READ);
    const values = [ ...new Float32Array(readback.getMappedRange()) ];
    readback.unmap();
    return [ 0, 1, 2, 3, 4, 5 ].map(i => values.slice(i * 4, i * 4 + 4));
}

/** Asserts that each of the first numbers of `actual` is within `tolerance` of `expected`. */
function near(actual, expected, message, tolerance = 1e-4)
{
    const shown = values => values.map(v => v.toFixed(3)).join(", ");
    assert.ok(expected.every((v, i) => Math.abs(actual[i] - v) <= tolerance), `${message}: [${shown(actual)}], expected [${shown(expected)}]`);
}

for (const [ name, surface ] of [ [ "Main", true ], [ "Depth", true ], [ "Picking", false ], [ "Shadow", false ], [ "DynamicLightShadow", false ] ])
{
    test(`a placed and turned set lands where its matrix says in ${name}`, async () =>
    {
        for (const point of POINTS)
        {
            const [ pixel, normal, tangent, bitangent, world, last ] = await drawPoint(PASSES[name], point, surface);
            const [ x, y, z ] = land(PLACE, point);
            // The rasterizer gives the pixel's centre, half a pixel off at most, and the depth itself.
            near(pixel, [ ( x / HALF + 1 ) * SIZE / 2, ( 1 - y / HALF ) * SIZE / 2 ], `${name} pixel of [${point}]`, 0.501);
            near(pixel.slice(2), [ z / DEPTH ], `${name} depth of [${point}]`);
            if (!surface) continue;
            near(world, [ x, y, z ], `${name} world position of [${point}]`);
            const [ lx, ly, lz ] = land(PLACE_LAST, point);
            near(last, [ lx / HALF, ly / HALF, lz / DEPTH, 1 ], `${name} last clip position of [${point}]`);
            near(tangent, turn(PLACE, [ 1, 0, 0 ]), `${name} tangent`);
            near(bitangent, turn(PLACE, [ 0, 1, 0 ]), `${name} bitangent`);
            near(normal, turn(PLACE, [ 0, 0, 1 ]), `${name} normal`);
        }
    });
}
