import { test } from "node:test";
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { CachingIncludeHandler } from "../../src/resource/shader/compiler/core/CachingIncludeHandler/index.js";
import { GetPlatformIdString, Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../src/resource/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { CjsFxEffectCompilerWebGL2 } from "../../src/resource/shader/compiler/core/EffectCompilerWebGL2/index.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";

// Opened where the library build opens an effect, so its includes reach Carbon's headers as the build's do.
const EFFECT = "/custom/interior/interior-v5-helpers.fx";

// A Main pass that calls every helper as a character shader in a space scene would; EVALUATE_SH adds the SH lookups.
const SOURCE = `
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "../../carbon/include/Carbon/SpaceScene/PerObjectData.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;

float4x4 WorldMat;
float4x4 WorldMatLast;
EveSpaceObjectDataPS PerObjectPS;

struct VSOutput
{
    float4 position : SV_Position;
    float3 worldPosition : TEXCOORD0;
    float3 normal : TEXCOORD1;
    float fogDepth : TEXCOORD2;
    float4 lastClipPosition : TEXCOORD3;
};

struct PSOutput
{
    float4 color : SV_Target0;
    float4 velocity : SV_Target1;
};

VSOutput MainVS( float3 position : POSITION, float3 normal : NORMAL )
{
    VSOutput output;
    float4 worldPosition = mul( float4( position, 1.0 ), WorldMat );
    output.position = mul( worldPosition, PerFrameVS.ViewProjectionMat );
    output.worldPosition = worldPosition.xyz;
    output.normal = mul( normal, (float3x3)WorldMat );
    output.fogDepth = GetFogDepth( worldPosition.xyz, PerFrameVS );
    output.lastClipPosition = mul( mul( float4( position, 1.0 ), WorldMatLast ), PerFrameVS.ViewProjectionLast );
    return output;
}

PSOutput MainPS( VSOutput input )
{
    float3 normal = normalize( input.normal );
    float3 color = PerFramePS.AmbientColor.rgb;
#if EVALUATE_SH
    float3 view = normalize( ExtractEyePosFromViewMatrix( PerFramePS.ViewInverseTransposeMat ) - input.worldPosition );
    color *= EvaluateShLighting( PerObjectPS.ShLighting, float4( normal, 1.0 ) );
    // The shipped stage rotates the reflection by EnvMapRotationMat before its SH lookup; the diffuse lookup is not rotated.
    float3 reflection = mul( reflect( -view, normal ), (float3x3)PerFramePS.EnvMapRotationMat );
    color += EvaluateShLighting( PerObjectPS.ShLighting, float4( reflection, 0.0 ) );
#endif

    ShadowData shadowData = GetShadowData( input.position.xy, PerFramePS );
    uint node = GetDynamicLightingListHead( uint2( input.position.xy ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE );
    while( node != 0 )
    {
        ComputedDynamicLight light;
        if( GetQuadV5DynamicLight( shadowData, LightIndexBuffer[node], input.worldPosition, PerFramePS, light ) )
        {
            color += light.lightColor * saturate( dot( normal, light.lightDirection ) );
        }
        node = LightIndexBuffer[node + 1];
    }

    float fogFactor = GetFogFactor( input.fogDepth, PerFramePS );
    color = ApplyFog( color, fogFactor, PerFramePS );

    PSOutput output;
    output.color = float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ), 1.0 );
    output.velocity = float4( GetVelocity( input.position.xy, input.lastClipPosition, PerFramePS ), 0.0, 1.0 );
    return output;
}

technique Main
{
    pass P0
    {
        VertexShader = compile vs_5_0 MainVS();
        PixelShader = compile ps_5_0 MainPS();
    }
}
`;

const TARGETS = [
    [ "WebGPU", Platform.PLATFORM_WEBGPU, session => new CjsFxEffectCompilerWebGPU(session) ],
    [ "WebGL2", Platform.PLATFORM_WEBGL2, session => new CjsFxEffectCompilerWebGL2(session) ]
];

// Carbon's build.py SHADERMODEL for .sm_lo, .sm_hi and .sm_depth, as compile-library.mjs passes it.
const TIERS = [ [ "sm_lo", 3 ], [ "sm_hi", 4 ], [ "sm_depth", 5 ] ];

/**
 * Compiles the test effect for one target and tier, keeping each permutation's EffectData.
 *
 * @param {number} platform The target platform.
 * @param {(session: object) => object} create Makes the target's compiler.
 * @param {number} shaderModel The SHADERMODEL value.
 * @param {boolean} evaluateSh Whether the pixel stage evaluates the per-object SH lighting.
 * @returns {{ bytes: Uint8Array|null, messages: string[], results: object[] }} The container, messages and EffectData.
 */
function compile(platform, create, shaderModel, evaluateSh)
{
    const read = path => (path === EFFECT ? SOURCE : readLibraryFile(path));
    const results = [];
    const factory = session =>
    {
        const compiler = create(session);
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
    const defines = [
        new Macro("PLATFORM", GetPlatformIdString(platform)),
        new Macro("SHADERMODEL", String(shaderModel)),
        new Macro("EVALUATE_SH", evaluateSh ? "1" : "0")
    ];
    const { bytes, messages } = CompileEffectFile(EFFECT, { read, compilers: new Map([ [ platform, factory ] ]), defines });
    return { bytes, messages, results };
}

/**
 * Asserts the test effect compiled and its pixel stage writes both targets.
 *
 * @param {string} target "WebGPU" or "WebGL2".
 * @param {{ bytes: Uint8Array|null, messages: string[], results: object[] }} compiled What compile returned.
 */
function assertCompiled(target, { bytes, messages, results })
{
    assert.deepEqual(messages, []);
    assert.ok(bytes);

    const pixel = results[0].techniques[0].passes[0].stages.find(stage => stage.type === 1);
    const shaderData = typeof pixel.shaderData === "string" ? pixel.shaderData : new TextDecoder().decode(pixel.shaderData);
    // The colour and the velocity map.
    assert.match(shaderData, target === "WebGPU" ? /@location\(1\)/u : /layout\(location = 1\)/u);
}

for (const [ target, platform, create ] of TARGETS)
{
    for (const [ tier, shaderModel ] of TIERS)
    {
        test(`the V5 light, fog, output and velocity helpers compile for ${target} at ${tier}`, () =>
        {
            assertCompiled(target, compile(platform, create, shaderModel, false));
        });

        test(`the V5 SH helper compiles for ${target} at ${tier}`, () =>
        {
            const compiled = compile(platform, create, shaderModel, true);
            assertCompiled(target, compiled);

            // PerObjectPS.ShLighting, cb4 registers 15-21, is passed by value as a copy of its registers.
            const pixel = compiled.results[0].techniques[0].passes[0].stages.find(stage => stage.type === 1);
            const shaderData = typeof pixel.shaderData === "string" ? pixel.shaderData : new TextDecoder().decode(pixel.shaderData);
            const registers = [ 15, 16, 17, 18, 19, 20, 21 ].map(r => (target === "WebGPU" ? `cb4[${r}]` : `ps_cb4[${r}]`)).join(", ");
            assert.ok(shaderData.includes(target === "WebGPU" ? `array<vec4<f32>, 7>(${registers})` : `vec4[7](${registers})`));
        });
    }
}

test("the library build reads Carbon's headers from a custom header's ../../carbon/include path", () =>
{
    const handler = new CachingIncludeHandler(readLibraryFile);
    const header = handler.Open("/custom/interior/SpaceObjectOutput.fxh");
    assert.ok(header);

    // Read from custom/ itself, the .. went above the root and folded away, so this was not found.
    const carbon = handler.Open("../../carbon/include/Carbon/Math.fxh", { buffer: header.data, offset: 1 });
    assert.equal(carbon.fullPath, "/carbon/include/Carbon/Math.fxh");
    assert.ok(carbon.data.text.length > 1);
});
