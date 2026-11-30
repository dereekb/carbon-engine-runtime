import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../src/resource/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { CjsFxEffectCompilerWebGL2 } from "../../src/resource/shader/compiler/core/EffectCompilerWebGL2/index.js";
import { LIBRARY_ROOT } from "../../scripts/shadercompiler/cbuffer-headers.mjs";

// The helpers include Carbon's headers beside the custom library, so files are read from the folder holding both.
const SHADERS_ROOT = dirname(LIBRARY_ROOT);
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
    color += EvaluateShLighting( PerObjectPS.ShLighting, float4( reflect( -view, normal ), 0.0 ) );
#endif

    ShadowData shadowData = GetShadowData( input.position.xy, PerFramePS );
    uint node = GetDynamicLightingListHead( uint2( input.position.xy ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE );
    while( node != 0 )
    {
        ComputedDynamicLight light;
        if( GetSpaceObjectDynamicLight( shadowData, LightIndexBuffer[node], input.worldPosition, PerFramePS, LIGHT_FLAG_AFFECTS_SURFACE, light ) )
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
    const read = path =>
    {
        if (path === EFFECT)
        {
            return SOURCE;
        }
        const file = join(SHADERS_ROOT, path);
        return existsSync(file) ? readFileSync(file, "utf8") : null;
    };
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

        // Both printers refuse a constant-buffer array passed whole to a function ("a whole struct or array is read from constant buffer").
        test(`the V5 SH helper compiles for ${target} at ${tier}`, { todo: "compiler defect: a constant-buffer array cannot be passed whole as an argument" }, () =>
        {
            assertCompiled(target, compile(platform, create, shaderModel, true));
        });
    }
}
