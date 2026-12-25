// The set shader (custom/interior/setquad.fx), a set's part of the shipped
// res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth that also reads the shadow map atlas:
// it compiles for WebGPU at every tier, has the five techniques a space object is drawn with, the two casters carry
// the avatars' casters' states, and Main binds the atlas, which no variant of quadv5 does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../src/resource/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { readEffectAnalysis } from "../../src/resource/formats/carbonEffect/index.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";

const EFFECT = "/custom/interior/setquad.fx";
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
