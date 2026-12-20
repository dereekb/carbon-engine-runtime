// The layout entry of an integer texture a compiled effect declares. WebGPU binds a `texture_2d<u32>` only through a
// "uint" layout entry (an `<i32>` through "sint"); the compiled block's default is "float", which the device refuses
// when the pipeline is made, so no draw of the effect's pass reaches the screen. The avatar's space effects declare the
// point lights' shadow indices so (`EveSpaceSceneDynamicShadowMap`, Carbon/SpaceScene/DynamicLighting.fxh).

import test from "node:test";
import assert from "node:assert/strict";
import { CjsCarbonEffectReader } from "../../src/resource/format/carbonEffect/CjsCarbonEffectReader.js";
import { readBackendBlock } from "../../src/resource/format/index.js";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../src/resource/shader/compiler/core/EffectCompilerWebGPU/index.js";

const SOURCE = `Texture2D<uint> U;
    Texture2D<int> I;
    Texture2D F;
    SamplerState FSampler { MinFilter = Linear; MagFilter = Linear; MipFilter = Linear; };
    float4 ps( float4 position : SV_Position ) : SV_Target
    {
        int3 at = int3( int2( position.xy ), 0 );
        return float4( float( U.Load( at ).x ), float( I.Load( at ).x ), F.Sample( FSampler, position.xy ).x, 1 );
    }
    technique Main { pass P { PixelShader = compile ps_5_0 ps(); } }`;

/**
 * Compiles the probe for WebGPU and reads its pass's bindings back from the container.
 *
 * @returns {Map<string, object>} Group 0's bindings by generated symbol.
 */
function bindings()
{
    const { bytes, messages } = CompileEffectFile("/custom/probe.fx", {
        read: path => path === "/custom/probe.fx" ? SOURCE : null,
        compilers: new Map([ [ Platform.PLATFORM_WEBGPU, session => new CjsFxEffectCompilerWebGPU(session) ] ]),
        defines: [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU)) ]
    });
    assert.deepEqual(messages, []);
    assert.ok(bytes);
    const pass = new CjsCarbonEffectReader(new Uint8Array(bytes), { source: "/custom/probe.fx" }).readDescription(0).techniques[0].passes[0];
    return new Map(readBackendBlock(pass.backendBlock.bytes).bindGroups[0].bindings.map(binding => [ binding.generatedSymbol, binding ]));
}

test("a Texture2D<uint> binds through a uint layout entry and a Texture2D<int> through a sint one", () =>
{
    const byName = bindings();
    assert.equal(byName.get("U").texture.sampleType, "uint");
    assert.equal(byName.get("I").texture.sampleType, "sint");
});

test("a float texture keeps the block's default sample type", () =>
{
    const texture = bindings().get("F").texture;
    assert.ok(texture === undefined || texture.sampleType === undefined || texture.sampleType === "float");
});
