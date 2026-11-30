// Not in Carbon: the V5 space version of the linear avatar BRDF,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdflinear,
// for a character drawn in a space scene (avatar shaders plan, item 6). It
// keeps the shipped BRDF, its cube reflection and every shipped material input
// (AvatarMaterial.fxh, AvatarLinearSurface.fxh) and changes only the light source and the output:
// a pixel is lit as the shipped quad v5 space objects are
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth),
// by the scene's ambient, environment map and SH, the sun and the tile's
// opaque local lights, and it writes what they write, fogged sRGB colour and
// the velocity map.
//
// Techniques: Main; Depth, the space depth pass, which writes the shading
// normal; Picking, as shipped; Shadow, the sun cascades' caster. The shipped
// vertex stages and Picking pixel stage are byte-identical to the skins', so
// SkinVertex.fxh and SkinPicking.fxh serve this effect too.

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "../character/CharacterSpaceSceneData.fxh"
#include "AvatarLinearSurface.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh) read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "SkinPicking.fxh"

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The surface's colour before fog and output: the ambient, the sun, the
// tile's local lights and the cube reflection, times the ambient occlusion;
// then the glow.
float3 GetAvatarLinearSpaceColor( AvatarLinearSurface surface, float3 worldPosition, float2 vpos )
{
    // Ambient light as cppctamber ruled (avatar shaders plan, Ambient):
    // AmbientColor plus the environment map (weighted by AmbientColor.a) plus
    // the SH, each looked up with the shading normal. The last two are the quad
    // v5 stage's diffuse ambient; AmbientColor.rgb it does not read. The
    // shipped stage multiplies its ambient by the albedo alone, without
    // FresnelLookupMap's blue, and so does this.
    // Departure: ambient from V5, in place of the interior scene's ambient colour raised to 2.2.
    float3 ambient = PerFramePS.AmbientColor.rgb + GetEnvironmentDiffuse( surface.normal, PerFramePS ) * PerFramePS.AmbientColor.a + EvaluateShLighting( PerObjectPS.ShLighting, float4( surface.normal, 1.0 ) ) * ( 1.0 / PI );
    float3 color = surface.albedo * ambient;

    // The sun is one more light, scaled by the interior's sun scale.
    // Departure: the sun added, with its shadow.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float3 sunColor = PerFramePS.SunDiffuseColor.rgb * GetSunShadow( vpos ) * CharacterSpaceSceneData.z;
    color += GetAvatarLinearLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // Departure: local lights from the opaque tile list only, unshadowed, in place of the interior lights, their falloff and cone, their four spot shadow maps and noise map.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetQuadV5DynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, light ) )
        {
            color += GetAvatarLinearLight( surface, light.lightDirection, light.lightColor );
        }
    }

    // The material's own reflection, as shipped: not the scene's environment map.
    if( MaterialCubeReflection.x > 0.0 )
    {
        color += GetAvatarLinearReflection( surface );
    }

    // The whole lit colour, before the glow, as the quad v5 stage.
    // Departure: SSAO added.
    color *= GetAmbientOcclusion( vpos );
    // Departure from the quad v5 stage, which adds its glow after the fog: here the fog takes a share of the glow.
    return color + SkinGlowColor.rgb * surface.glow;
}

struct AvatarLinearSpaceOutput
{
    float4 color : SV_Target0;
    // Departure: the velocity target added, as a space object writes it.
    float4 velocity : SV_Target1;
};

AvatarLinearSpaceOutput AvatarLinearMainPS( SkinVSOutput input )
{
    AvatarLinearSurface surface = GetAvatarLinearSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 color = GetAvatarLinearSpaceColor( surface, input.worldPosition, input.position.xy );

    float alpha = CombineCutMaskAlpha( surface.baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    if( DecalClip > 0.5 && alpha < 0.753 )
    {
        discard;
    }

    // Departure: fog, gamma brightness and the sRGB encode, as a space object writes them.
    // Departure: no filmic curve and power of 1 / 2.2.
    // Departure: alpha 1, in place of the cut-mask alpha.
    color = ApplyFog( color, GetFogFactor( input.eyeOffset.w, PerFramePS ), PerFramePS );
    AvatarLinearSpaceOutput output;
    output.color = float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ), 1.0 );
    output.velocity = float4( GetVelocity( input.position.xy, input.lastClipPosition, PerFramePS ), 0.0, 1.0 );
    return output;
}

// --------------------------------------------------------------------------------------------------
// Depth
// --------------------------------------------------------------------------------------------------

// The space depth pass draws Depth (EveSpaceScene.cpp:2189-2190) into a normal
// map read as SpaceSceneNormalMap when SSAO needs one
// (EveSpaceSceneRenderDriver.cpp:973-987), so it clips where Main clips and
// writes Main's shading normal as the quad v5 Depth stage writes its
// normal-mapped one: n * 0.5 + 0.5, alpha 1.
// Departure: a Depth technique, which the shipped effect does not have.
float4 AvatarLinearDepthPS( SkinDepthVSOutput input ) : SV_Target0
{
    float3 texNormal = DecodeAvatarNormal( NormalMap.Sample( GlowMapSampler, input.texCoord.xy ).xy );
    float3 normal = normalize( GetBumpedNormal( texNormal, input.normal, input.tangent, input.binormal, CharacterSpaceSceneData.x ) );

    float alpha = CombineCutMaskAlpha( DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    if( DecalClip > 0.5 && alpha < 0.753 )
    {
        discard;
    }
    return float4( normal * 0.5 + 0.5, 1.0 );
}

// --------------------------------------------------------------------------------------------------
// Shadow
// --------------------------------------------------------------------------------------------------

// The sun cascades' caster: depth only. It cuts as the shipped Shadow stage
// does, the cut mask alone combined with an alpha of 1 (no DiffuseMap),
// discarded below 0.753 where DecalClip is above 0.5, and writes 0 as the
// quad v5 caster does.
// Departure: no caster distance and slope in the colour, which the shipped stage wrote for interior shadow maps.
float4 AvatarLinearShadowPS( SkinShadowVSOutput input ) : SV_Target0
{
    float alpha = CombineCutMaskAlpha( 1.0, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    if( DecalClip > 0.5 && alpha < 0.753 )
    {
        discard;
    }
    return float4( 0.0, 0.0, 0.0, 0.0 );
}

// --------------------------------------------------------------------------------------------------
// techniques
// --------------------------------------------------------------------------------------------------
technique Main
{
    pass P0
    {
        // Departure: the interior Main pass's blend states (a separate additive alpha blend, ONE/ONE) dropped.
        VertexShader = compile vs_5_0 SkinVS();
        PixelShader = compile ps_5_0 AvatarLinearMainPS();
    }
}

technique Depth
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinDepthVS();
        PixelShader = compile ps_5_0 AvatarLinearDepthPS();
    }
}

technique Picking
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinPickingVS();
        PixelShader = compile ps_5_0 SkinPickingPS();
    }
}

// Departure: the quad v5 Shadow pass's states; the shipped pass sets none.
technique Shadow
{
    pass P0
    {
        CullMode = CW;
        ColorWriteEnable = 0;
        DepthBias = 1.0;
        SlopeScaleDepthBias = 1.0;
        VertexShader = compile vs_5_0 SkinShadowVS();
        PixelShader = compile ps_5_0 AvatarLinearShadowPS();
    }
}
