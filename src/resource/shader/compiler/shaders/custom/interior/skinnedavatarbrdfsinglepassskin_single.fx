// Not in Carbon: the V5 space version of the single-material single-pass skin,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_single,
// for a character drawn in a space scene. It
// matches the shipped effect's skin BRDF and every shipped material input
// (AvatarMaterial.fxh, AvatarCutoutGlow.fxh, SkinSurface.fxh, SkinSingleSurface.fxh) and changes only the light source and the output:
// a pixel is lit as the shipped quad v5 space objects are
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth),
// by the scene's ambient, environment map and SH, the sun and the tile's
// opaque local lights, and it writes what they write, fogged sRGB colour and
// the velocity map.
//
// Techniques: Main; Depth, the space depth pass, which writes the shading
// normal; Picking, as the shipped space V5 Picking; Shadow, the sun cascades' caster; SSSSS,
// the sharp light Tr2SSSSS keeps out of its subsurface blur, which also marks the skin for it.

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "../character/CharacterSpaceSceneData.fxh"
#include "SkinSingleSurface.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh) and AvatarSpaceEntry.fxh read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "SkinPicking.fxh"
#include "AvatarSpaceEntry.fxh"
#include "SkinDepth.fxh"

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The surface's colour before fog and output: the ambient, the sun and the
// tile's local lights, times the ambient occlusion; then the glow.
float3 GetSkinSingleSpaceColor( SkinSingleSurface surface, float3 worldPosition, float2 vpos )
{
    // Skin gets no environment reflection.
    float3 ambient = GetAvatarSpaceAmbient( surface.normal );
    float3 color = surface.albedo * ambient;

    // The sun is one more light, scaled by the interior's sun scale.
    // Departure: the sun added, with its shadow.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float3 sunColor = PerFramePS.SunDiffuseColor.rgb * GetSunShadow( vpos ) * CharacterSpaceSceneData.z;
    color += GetSkinSingleLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // Departure: local lights from the opaque tile list only, unshadowed, in place of the interior's ten lights, their falloff and cone, their four spot shadow maps and noise map.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetQuadV5DynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, light ) )
        {
            color += GetSkinSingleLight( surface, light.lightDirection, light.lightColor );
        }
    }

    color = ApplyAvatarSpaceOcclusion( color, vpos );
    return ApplyMaterialGlow( color, surface.glow );
}

AvatarSpaceOutput SkinSingleMainPS( SkinVSOutput input )
{
    SkinSingleSurface surface = GetSkinSingleSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 color = GetSkinSingleSpaceColor( surface, input.worldPosition, input.position.xy );

    float alpha = CombineCutMaskAlpha( surface.baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, DecalClip > 0.5 );

    return GetAvatarSpaceOutput( color, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
}

// --------------------------------------------------------------------------------------------------
// SSSSS
// --------------------------------------------------------------------------------------------------

// Departure: an SSSSS technique, which marks skin for the scene's screen-space subsurface scattering (Tr2SSSSS)
// and gives it the light to keep sharp: the specular of the sun and the tile's local lights, times the ambient
// occlusion and the fog's share, in Main's light before its gamma brightness and sRGB encode; alpha 1, full strength.
float4 SkinSingleSeparableSpecularPS( SkinVSOutput input ) : SV_Target0
{
    SkinSingleSurface surface = GetSkinSingleSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float alpha = CombineCutMaskAlpha( surface.baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, DecalClip > 0.5 );

    float2 vpos = input.position.xy;
    float3 sunColor = PerFramePS.SunDiffuseColor.rgb * GetSunShadow( vpos ) * CharacterSpaceSceneData.z;
    float3 specular = GetSkinSingleSpecularLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetQuadV5DynamicLight( shadowData, LightIndexBuffer[node], input.worldPosition, PerFramePS, light ) )
        {
            specular += GetSkinSingleSpecularLight( surface, light.lightDirection, light.lightColor );
        }
    }

    specular = ApplyAvatarSpaceOcclusion( specular, vpos );
    return float4( specular * GetFogFactor( input.eyeOffset.w, PerFramePS ), 1.0 );
}

// --------------------------------------------------------------------------------------------------
// Shadow
// --------------------------------------------------------------------------------------------------

// The sun cascades' caster: depth only. It cuts as the shipped Shadow stage
// does, the cut mask alone combined with an alpha of 1 (no DiffuseMap),
// discarded below 0.753 whatever DecalClip is, and writes 0 as the quad v5
// caster does.
// Departure: no caster distance and slope in the colour, which the shipped stage wrote for interior shadow maps.
float4 SkinSingleShadowPS( SkinShadowVSOutput input ) : SV_Target0
{
    float alpha = CombineCutMaskAlpha( 1.0, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, true );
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
        PixelShader = compile ps_5_0 SkinSingleMainPS();
    }
}

technique Depth
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinDepthVS();
        PixelShader = compile ps_5_0 SkinDepthPS();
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

// Departure: the quad v5 Shadow pass's states, in place of the shipped pass's blend off.
technique Shadow
{
    pass P0
    {
        CullMode = CW;
        ColorWriteEnable = 0;
        DepthBias = 1.0;
        SlopeScaleDepthBias = 1.0;
        VertexShader = compile vs_5_0 SkinShadowVS();
        PixelShader = compile ps_5_0 SkinSingleShadowPS();
    }
}

// Departure: the SSSSS technique, drawn over the skin Main drew, into Tr2SSSSS's separable specular target.
technique SSSSS
{
    pass P0
    {
        ZEnable = true;
        ZWriteEnable = false;
        ZFunc = EQUAL;
        AlphaBlendEnable = false;
        VertexShader = compile vs_5_0 SkinVS();
        PixelShader = compile ps_5_0 SkinSingleSeparableSpecularPS();
    }
}
