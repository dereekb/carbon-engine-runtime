// The V5 space version of the two-material single-pass skin
// (custom/interior/skinnedavatarbrdfsinglepassskin_double.fx) compiles for both targets at every tier, and its
// container, read back as the runtime reads it, keeps the shipped effect's material inputs: the 21 constants with
// their types, defaults and sRGB flags, the material textures with their annotations and sRGB flags, the samplers'
// states, and the quad v5 Shadow pass's render states. The expected values are those of the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double (build 3759378), read
// with our own effect reader.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../src/resource/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { CjsFxEffectCompilerWebGL2 } from "../../src/resource/shader/compiler/core/EffectCompilerWebGL2/index.js";
import { readEffectAnalysis } from "../../src/resource/formats/carbonEffect/index.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";

const EFFECT = "/custom/interior/skinnedavatarbrdfsinglepassskin_double.fx";

const TARGETS = [
    [ "WebGPU", Platform.PLATFORM_WEBGPU, session => new CjsFxEffectCompilerWebGPU(session) ],
    [ "WebGL2", Platform.PLATFORM_WEBGL2, session => new CjsFxEffectCompilerWebGL2(session) ]
];

// Carbon's build.py SHADERMODEL for .sm_lo, .sm_hi and .sm_depth, as compile-library.mjs passes it.
const TIERS = [ [ "sm_lo", 3 ], [ "sm_hi", 4 ], [ "sm_depth", 5 ] ];

// WebGL2's Main pixel stage binds 17 texture units (the skin's 9 maps, the environment map, the sun shadow and SSAO
// maps, and the V5 lights' 3 textures and 2 buffers), over its 16.
const WEBGL2_MAIN_TODO = "plan item 3, shared texture packing: WebGL2's Main pixel stage needs 17 texture units";

// The shipped constants: type 0 (float), dimension, default, sRGB. MaterialDiffuseColor is the Shadow stage's.
const SHIPPED_CONSTANTS = {
    TransformUV0: [ 4, [ 0, 0, 1, 1 ], false ],
    MaterialSpecularCurve: [ 4, [ 0, 50, 0, 0 ], false ],
    MaterialCutoutColor: [ 4, [ 0, 0, 0, 0 ], false ],
    MaterialSpecularFactors: [ 4, [ 1, 0, 0, 0 ], false ],
    WrinkleDarkeningFactor: [ 4, [ 1, 1, 0, 0 ], false ],
    WrinkleNormalStrength1: [ 4, [ 0, 0, 0, 0 ], false ],
    WrinkleNormalStrength2: [ 4, [ 0, 0, 0, 0 ], false ],
    WrinkleNormalStrength3: [ 4, [ 0, 0, 0, 0 ], false ],
    WrinkleParams: [ 4, [ 1, 1, 0, 0 ], false ],
    CutMaskInfluence: [ 1, [ 0 ], false ],
    SkinGlowThreshold: [ 1, [ 2 ], false ],
    SkinGlowSpecularAlpha: [ 1, [ 0 ], false ],
    SkinGlowColor: [ 4, [ 1, 1, 1, 1 ], false ],
    MaterialSpecularColor: [ 4, [ 1, 1, 1, 1 ], true ],
    MaterialLibraryID: [ 4, [ 0, 0, 0, 0 ], false ],
    DecalClip: [ 1, [ 0 ], false ],
    Material2SpecularFactors: [ 4, [ 0.5, 1, 0, 0 ], false ],
    Material2SpecularCurve: [ 4, [ 5, 20, 1, 0 ], false ],
    Material2SpecularColor: [ 4, [ 1, 1, 1, 1 ], false ],
    Material2LibraryID: [ 4, [ 0, 0, 0, 0 ], false ],
    MaterialDiffuseColor: [ 4, [ 1, 1, 1, 1 ], true ]
};

// The shipped container's per-parameter annotation table for the 21 constants, in its order: name and value, a boolean
// for a bool annotation and a string for a string one.
const SHIPPED_ANNOTATIONS = {
    TransformUV0: [ [ "SasUiDescription", "Transformation data of UV set #0" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
    MaterialSpecularCurve: [ [ "Component1", "Secondary Highlight Specular Power" ], [ "Component2", "Primary Highlight Specular Power" ], [ "Component3", "Secondary Highlight intensity" ], [ "Component4", "Specular power for black" ], [ "Group", "Material" ], [ "SasUiDescription", "( Secondary Highlight Specular Power, Primary Highlight Specular Power, Secondary Highlight intensity, Specular Power Gamma )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
    MaterialCutoutColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The diffuse alpha fade out color" ], [ "SasUiVisible", true ], [ "UIWidget", "Color" ] ],
    MaterialSpecularFactors: [ [ "Component2", "Skin Specular strength" ], [ "Component3", "Specular alpha Gamma (do nothing = 0.0)" ], [ "Group", "Material" ], [ "SasUiDescription", "( unused, Specular strength, Specular Alpha Gamma, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
    WrinkleDarkeningFactor: [ [ "Component1", "Wrinklemap alpha darkening" ], [ "Component2", "Correctionmap alpha darkening" ], [ "Component3", "-" ], [ "Component4", "-" ], [ "Group", "Portrait Shader" ], [ "SasUiDescription", "The wrinkle darkening factors" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
    WrinkleNormalStrength1: [ [ "Group", "Portrait Shader" ], [ "SasUiVisible", true ] ],
    WrinkleNormalStrength2: [ [ "Group", "Portrait Shader" ], [ "SasUiVisible", true ] ],
    WrinkleNormalStrength3: [ [ "Group", "Portrait Shader" ], [ "SasUiVisible", true ] ],
    WrinkleParams: [ [ "Component1", "Normal Wrinklemap multiplier" ], [ "Component2", "Normal Correctionmap multiplier" ], [ "Component3", "-" ], [ "Component4", "-" ], [ "Group", "Portrait Shader" ], [ "SasUiDescription", "( WrinkleMap, CorrectionMap, -, - )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
    CutMaskInfluence: [ [ "Group", "Cutmask" ], [ "SasUiDescription", "" ], [ "SasUiVisible", true ] ],
    SkinGlowThreshold: [ [ "Group", "SkinGlow" ], [ "SasUiDescription", "Gloss map over this value becomes skin glow" ], [ "SasUiVisible", true ] ],
    SkinGlowSpecularAlpha: [ [ "Group", "SkinGlow" ], [ "SasUiDescription", "This is the glossiness value for glowing areas." ], [ "SasUiVisible", true ] ],
    SkinGlowColor: [ [ "Group", "SkinGlow" ], [ "SasUiDescription", "Skin Glow color" ], [ "SasUiVisible", true ], [ "UIWidget", "Color" ] ],
    MaterialSpecularColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The specular color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ],
    MaterialLibraryID: [ [ "Component1", "ID" ], [ "Group", "Material" ], [ "SasUiDescription", "( ID from Material Library, unused, unused, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
    DecalClip: [ [ "Group", "DecalClip" ], [ "SasUiDescription", "Decal clipping = 1.0, Opaque clipping = 0.0" ], [ "SasUiVisible", true ] ],
    Material2SpecularFactors: [ [ "Component1", "Additive Factor" ], [ "Component2", "Mult Factor" ], [ "Group", "Material2" ], [ "SasUiDescription", "( Add factor, Mult factor, unused, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
    Material2SpecularCurve: [ [ "Component1", "Specular1 Power" ], [ "Component2", "Specular2 Power" ], [ "Component3", "Specular1/Specular2 Ratio" ], [ "Group", "Material2" ], [ "SasUiDescription", "( Specular1 Power, Specular2 Power, Specular1/Specular2 ratio, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
    Material2SpecularColor: [ [ "Group", "Material2" ], [ "SasUiDescription", "The specular color" ], [ "SasUiVisible", true ], [ "UIWidget", "Color" ] ],
    Material2LibraryID: [ [ "Component1", "ID" ], [ "Group", "Material2" ], [ "SasUiDescription", "( ID from Material Library, unused, unused, unused )" ], [ "SasUiVisible", true ], [ "UIWidget", "VectorMixed" ] ],
    MaterialDiffuseColor: [ [ "Group", "Material" ], [ "SasUiDescription", "The material diffuse color" ], [ "SasUiVisible", true ], [ "Tr2sRGB", true ], [ "UIWidget", "Color" ] ]
};

// The shipped material textures: sRGB, and the annotations (all bool true).
const SHIPPED_TEXTURES = {
    NormalMap: [ false, [ "SasUiVisible" ] ],
    WrinkleNormalMap: [ false, [ "SasUiVisible" ] ],
    WrinkleNormalCorrectionMap: [ false, [ "SasUiVisible" ] ],
    WrinkleDiffuseMap: [ false, [ "SasUiVisible" ] ],
    WrinkleZoneMap: [ false, [ "SasUiVisible" ] ],
    SpecularMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
    DiffuseMap: [ true, [ "SasUiVisible", "Tr2sRGB" ] ],
    FresnelLookupMap: [ false, [ "SasUiVisible" ] ],
    CutMaskMap: [ false, [ "SasUiVisible" ] ]
};

// What each technique's pixel stage binds beyond the material: the V5 Main pass's scene inputs.
const MAIN_SCENE_RESOURCES = [ "EveSpaceSceneEnvMap", "EveSpaceSceneShadowMap", "SSAOMap", "LightProfileArray", "ShadowMapAtlas", "EveSpaceSceneDynamicShadowMap", "LightIndexBuffer", "LightBuffer" ];
const PIXEL_RESOURCES = {
    Main: [ ...Object.keys(SHIPPED_TEXTURES), ...MAIN_SCENE_RESOURCES ],
    Depth: [ "NormalMap", "WrinkleNormalMap", "WrinkleNormalCorrectionMap", "WrinkleZoneMap", "DiffuseMap", "CutMaskMap" ],
    Picking: [],
    Shadow: [ "DiffuseMap", "CutMaskMap" ]
};

// The shipped samplers' states (Carbon's enums): minFilter, magFilter, mipFilter, addressU, addressV, addressW, maxAnisotropy.
const SKIN_SAMPLER = [ 3, 2, 2, 1, 1, 3, 4 ];
const FRESNEL_SAMPLER = [ 2, 2, 0, 3, 3, 3, 16 ];

const ONE = 0x3f800000;

/**
 * Compiles an effect source for one target and tier.
 *
 * @param {number} platform The target platform.
 * @param {(session: object) => object} create Makes the target's compiler.
 * @param {number} shaderModel The SHADERMODEL value.
 * @param {(path: string) => string} [read] Reads the library; the library's files by default.
 * @returns {{ bytes: Uint8Array|null, messages: string[] }} The container and messages.
 */
function compile(platform, create, shaderModel, read = readLibraryFile)
{
    const factory = session =>
    {
        const compiler = create(session);
        return { Create: () => compiler.Create(), CompileEffect: (text, defines, result) => compiler.CompileEffect(text, defines, result) };
    };
    const defines = [ new Macro("PLATFORM", GetPlatformIdString(platform)), new Macro("SHADERMODEL", String(shaderModel)) ];
    return CompileEffectFile(EFFECT, { read, compilers: new Map([ [ platform, factory ] ]), defines });
}

/**
 * The effect's source without its Main technique, for the techniques WebGL2 can bind today.
 *
 * @param {string} path The full path the include handler resolved.
 * @returns {string} The file.
 */
function readWithoutMain(path)
{
    const text = readLibraryFile(path);
    return path === EFFECT ? text.replace(/technique Main\s*\{\s*pass P0\s*\{[^}]*\}\s*\}/u, "") : text;
}

/**
 * The read-back container: each technique's pixel stage, the pass's render states, and the binding manifest.
 *
 * @param {Uint8Array} bytes The container.
 * @returns {{ description: object, manifest: object, stage: (technique: string, type: number) => object }} The parts.
 */
function readBack(bytes)
{
    const { effectDescription: description, bindingManifest: manifest } = readEffectAnalysis(bytes, { source: EFFECT });
    const stage = (technique, type) => description.techniques.find(t => t.name === technique).passes[0].stageInputs.find(s => s.stageType === type);
    return { description, manifest, stage };
}

/**
 * A constant's default, as floats.
 *
 * @param {object} stage The stage input.
 * @param {object} constant The constant.
 * @returns {number[]} The default.
 */
function defaultOf(stage, constant)
{
    const view = new DataView(stage.constantValues.buffer, stage.constantValues.byteOffset, stage.constantValues.byteLength);
    return Array.from({ length: constant.dimension }, (_, i) => view.getFloat32(constant.offset + i * 4, true));
}

for (const [ target, platform, create ] of TARGETS)
{
    for (const [ tier, shaderModel ] of TIERS)
    {
        const todo = target === "WebGL2" ? WEBGL2_MAIN_TODO : undefined;
        test(`the space skin double compiles for ${target} at ${tier}`, { todo }, () =>
        {
            const { bytes, messages } = compile(platform, create, shaderModel);
            assert.deepEqual(messages, []);
            assert.deepEqual(readBack(bytes).description.techniques.map(t => t.name), [ "Main", "Depth", "Picking", "Shadow" ]);
        });
    }
}

for (const [ tier, shaderModel ] of TIERS)
{
    test(`the space skin double's Depth, Picking and Shadow compile for WebGL2 at ${tier}`, () =>
    {
        const { bytes, messages } = compile(Platform.PLATFORM_WEBGL2, TARGETS[1][2], shaderModel, readWithoutMain);
        assert.deepEqual(messages, []);
        assert.deepEqual(readBack(bytes).description.techniques.map(t => t.name), [ "Depth", "Picking", "Shadow" ]);
    });
}

const webgpu = readBack(compile(Platform.PLATFORM_WEBGPU, TARGETS[0][2], 5).bytes);

test("the material constants are the shipped 21, with the shipped types, defaults and sRGB flags", () =>
{
    const seen = new Map();
    for (const technique of webgpu.description.techniques)
    {
        for (const stage of technique.passes[0].stageInputs.filter(s => s.exists))
        {
            for (const constant of stage.constants.filter(c => !c.isAutoregister && c.name !== "CharacterSpaceSceneData"))
            {
                const found = [ constant.type, constant.dimension, defaultOf(stage, constant), constant.isSRGB ];
                assert.deepEqual(found, [ 0, ...SHIPPED_CONSTANTS[constant.name] ?? [ "not shipped" ] ], `${technique.name} ${constant.name}`);
                seen.set(constant.name, found);
            }
        }
    }
    assert.deepEqual([ ...seen.keys() ].sort(), Object.keys(SHIPPED_CONSTANTS).sort());
    assert.equal(seen.size, 21);
});

test("each material constant carries the shipped annotations, by name, type and value", () =>
{
    assert.deepEqual(Object.keys(SHIPPED_ANNOTATIONS).sort(), Object.keys(SHIPPED_CONSTANTS).sort());
    // Carbon's annotation types: 0 bool, 3 string.
    const read = a => [ a.name, a.type, a.type === 0 ? a.boolValue : a.stringValue ];
    for (const [ name, expected ] of Object.entries(SHIPPED_ANNOTATIONS))
    {
        const found = webgpu.description.annotations.get(name);
        assert.deepEqual(found.map(read), expected.map(([ n, v ]) => [ n, typeof v === "boolean" ? 0 : 3, v ]), name);
    }
});

test("the Main pixel stage reads the shipped Main's 20 constants; MaterialDiffuseColor is the Shadow stage's alone", () =>
{
    const names = stage => stage.constants.filter(c => !c.isAutoregister && c.name !== "CharacterSpaceSceneData").map(c => c.name).sort();
    assert.deepEqual(names(webgpu.stage("Main", 1)), Object.keys(SHIPPED_CONSTANTS).filter(n => n !== "MaterialDiffuseColor").sort());
    assert.deepEqual(names(webgpu.stage("Shadow", 1)), [ "CutMaskInfluence", "MaterialDiffuseColor" ]);
    assert.deepEqual(names(webgpu.stage("Main", 0)), [ "TransformUV0" ]);
});

test("each pixel stage binds the textures its technique needs, the material ones with the shipped sRGB flags and annotations", () =>
{
    for (const [ technique, expected ] of Object.entries(PIXEL_RESOURCES))
    {
        const resources = [ ...webgpu.stage(technique, 1).resources.values() ];
        assert.deepEqual(resources.map(r => r.name).sort(), [ ...expected ].sort(), technique);
        for (const resource of resources.filter(r => SHIPPED_TEXTURES[r.name]))
        {
            assert.equal(resource.isSRGB, SHIPPED_TEXTURES[resource.name][0], `${technique} ${resource.name}`);
            assert.equal(resource.isAutoregister, false);
        }
    }
    for (const [ name, [ , annotations ] ] of Object.entries(SHIPPED_TEXTURES))
    {
        const found = webgpu.description.annotations.get(name);
        assert.deepEqual(found.map(a => [ a.name, a.boolValue ]), annotations.map(a => [ a, true ]), name);
    }
});

test("the skin's samplers keep the shipped states: DiffuseMapSampler dynamic, the others static", () =>
{
    const main = webgpu.manifest.stages.find(s => s.techniqueName === "Main" && s.stageName === "pixel");
    const states = b => [ "minFilter", "magFilter", "mipFilter", "addressU", "addressV", "addressW", "maxAnisotropy" ].map(k => b.carbon.sampler[k]);
    const samplers = main.bindings.filter(b => b.kind === "sampler");
    const diffuse = samplers.find(b => b.metadataName === "DiffuseMapSampler");
    assert.deepEqual(states(diffuse), SKIN_SAMPLER);
    assert.equal(diffuse.carbon.sampler.isDynamic, true);
    assert.ok(samplers.some(b => b.metadataName === null && !b.carbon.sampler.isDynamic && states(b).join() === SKIN_SAMPLER.join()));
    // FresnelLookupMap's static sampler; its states equal LightProfileSampler's, so the two are one record.
    assert.ok(samplers.some(b => !b.carbon.sampler.isDynamic && states(b).join() === FRESNEL_SAMPLER.join()));
});

// The container's sampler records per pixel stage, by name. Carbon's MergeSamplers points a static sampler at an earlier
// one with equal states, so in Main DiffuseScatterSampler (FresnelLookupMap's) is LightProfileSampler's record, which
// the V5 lights declare first; in the shipped interior container, without those lights, it is its own record.
const STAGE_SAMPLERS = {
    Main: [ "EveSpaceSceneEnvMapSampler", "LightProfileSampler", "ShadowMapAtlasSampler", "GlowMapSampler", "DiffuseMapSampler" ],
    Depth: [ "GlowMapSampler", "DiffuseMapSampler" ],
    Picking: [],
    Shadow: [ "GlowMapSampler", "DiffuseMapSampler" ]
};

test("the sampler records carry the shipped names: GlowMapSampler static, DiffuseMapSampler dynamic, DiffuseScatterSampler's states", () =>
{
    const states = s => [ "minFilter", "magFilter", "mipFilter", "addressU", "addressV", "addressW", "maxAnisotropy" ].map(k => s.sampler[k]);
    for (const [ technique, expected ] of Object.entries(STAGE_SAMPLERS))
    {
        const records = new Map([ ...webgpu.stage(technique, 1).samplers.values() ].map(s => [ s.name, s ]));
        assert.deepEqual([ ...records.keys() ], expected, technique);
        if (!expected.length) continue;
        assert.deepEqual([ states(records.get("GlowMapSampler")), records.get("GlowMapSampler").isDynamic ], [ SKIN_SAMPLER, false ], technique);
        assert.deepEqual([ states(records.get("DiffuseMapSampler")), records.get("DiffuseMapSampler").isDynamic ], [ SKIN_SAMPLER, true ], technique);
    }
    const scatter = [ ...webgpu.stage("Main", 1).samplers.values() ].find(s => s.name === "LightProfileSampler");
    assert.deepEqual([ states(scatter), scatter.isDynamic ], [ FRESNEL_SAMPLER, false ]);
});

test("Shadow takes the quad v5 caster's states (CullMode CW, ColorWriteEnable 0, DepthBias 1, SlopeScaleDepthBias 1); the others none", () =>
{
    const states = name => webgpu.description.techniques.find(t => t.name === name).passes[0].renderStateValues.map(s => [ s.state, s.value ]);
    // Carbon's FX names: CULLMODE 22 (CW is stored as 3), COLORWRITEENABLE 168, SLOPESCALEDEPTHBIAS 175, DEPTHBIAS 195.
    assert.deepEqual(states("Shadow"), [ [ 22, 3 ], [ 168, 0 ], [ 175, ONE ], [ 195, ONE ] ]);
    for (const name of [ "Main", "Depth", "Picking" ])
    {
        assert.deepEqual(states(name), [], name);
    }
});

test("Picking keeps the shipped autoregistered objectId, areaId and PickingComponents", () =>
{
    const constants = webgpu.stage("Picking", 1).constants.map(c => [ c.name, c.isAutoregister ]);
    assert.deepEqual(constants, [ [ "objectId", true ], [ "areaId", true ], [ "PickingComponents", true ] ]);
});

// Carbon known defect CE-285: a constant's annotations are read only in the first stage that uses it
// (EffectCompilerMetal.cpp:3660-3669; ours CjsFxEffectCompilerWebGPU, EffectCompilerMetal), so a later stage loses
// its AutoRegister and Tr2sRGB flags. Reproduced and pinned.
test("pinned: CharacterSpaceSceneData is autoregistered in Main's pixel stage and not in Depth's", () =>
{
    const flag = technique => webgpu.stage(technique, 1).constants.find(c => c.name === "CharacterSpaceSceneData").isAutoregister;
    assert.equal(flag("Main"), true);
    assert.equal(flag("Depth"), false);
});

test("pinned: MaterialSpecularColor is sRGB in Main, and Depth does not read it, so the defect cannot reach it there", () =>
{
    assert.equal(webgpu.stage("Main", 1).constants.find(c => c.name === "MaterialSpecularColor").isSRGB, true);
    assert.equal(webgpu.stage("Depth", 1).constants.find(c => c.name === "MaterialSpecularColor"), undefined);
});
