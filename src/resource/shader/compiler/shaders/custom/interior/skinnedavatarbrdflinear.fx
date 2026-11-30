// Not in Carbon: the V5 space version of the linear avatar BRDF,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdflinear,
// for a character drawn in a space scene (avatar shaders plan, item 6). It
// keeps the shipped BRDF, its cube reflection and every shipped material input
// (AvatarMaterial.fxh, AvatarCutoutGlow.fxh, AvatarLinearSurface.fxh) and changes only the light source and the output:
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

// The vertex stages (SkinVertex.fxh) and AvatarSpaceEntry.fxh read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "SkinPicking.fxh"
#include "AvatarSpaceEntry.fxh"

// The sun and the tile's local lights through this effect's light response.
AVATAR_SPACE_LIGHTS( AvatarLinearSurface, GetAvatarLinearLight )

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The surface's colour before fog and output: the ambient, the sun, the
// tile's local lights and the cube reflection, times the ambient occlusion;
// then the glow.
float3 GetAvatarLinearSpaceColor( AvatarLinearSurface surface, float3 worldPosition, float2 vpos )
{
    // The shipped stage multiplies its ambient by the albedo alone, without
    // FresnelLookupMap's blue, and so does this.
    float3 ambient = GetAvatarSpaceAmbient( surface.normal );
    float3 color = surface.albedo * ambient;

    color = GetAvatarSpaceLights( surface, color, worldPosition, vpos );

    // The material's own reflection, as shipped: not the scene's environment map.
    if( MaterialCubeReflection.x > 0.0 )
    {
        color += GetAvatarLinearReflection( surface );
    }

    color = ApplyAvatarSpaceOcclusion( color, vpos );
    // Departure from the quad v5 stage, which adds its glow after the fog: here the fog takes a share of the glow.
    return color + SkinGlowColor.rgb * surface.glow;
}

AvatarSpaceOutput AvatarLinearMainPS( SkinVSOutput input )
{
    AvatarLinearSurface surface = GetAvatarLinearSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 color = GetAvatarLinearSpaceColor( surface, input.worldPosition, input.position.xy );

    float alpha = CombineCutMaskAlpha( surface.baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, DecalClip > 0.5 );

    return GetAvatarSpaceOutput( color, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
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
    ClipCutMask( alpha, DecalClip > 0.5 );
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
    ClipCutMask( alpha, DecalClip > 0.5 );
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

SKIN_PICKING_TECHNIQUE

AVATAR_SPACE_SHADOW_TECHNIQUE( SkinShadowVS, AvatarLinearShadowPS )
