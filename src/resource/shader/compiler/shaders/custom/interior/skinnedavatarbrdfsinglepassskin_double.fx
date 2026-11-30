// Not in Carbon: the V5 space version of the two-material single-pass skin,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double,
// for a character drawn in a space scene (avatar shaders plan, item 6). It
// keeps the shipped skin BRDF and every shipped material input
// (AvatarMaterial.fxh, AvatarCutoutGlow.fxh, SkinSurface.fxh, SkinDoubleSurface.fxh) and changes only the light source and the output:
// a pixel is lit as the shipped quad v5 space objects are
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth),
// by the scene's ambient, environment map and SH, the sun and the tile's
// opaque local lights, and it writes what they write, fogged sRGB colour and
// the velocity map.
//
// Techniques: Main; Depth, the space depth pass, which writes the shading
// normal; Picking, as shipped; Shadow, the sun cascades' caster.

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "../character/CharacterSpaceSceneData.fxh"
#include "SkinDoubleSurface.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh) and AvatarSpaceEntry.fxh read the per-frame and per-object data declared above.
#include "SkinVertex.fxh"
#include "SkinPicking.fxh"
#include "AvatarSpaceEntry.fxh"

// The sun and the tile's local lights through this effect's light response.
AVATAR_SPACE_LIGHTS( SkinDoubleSurface, GetSkinDoubleLight )
#include "SkinDepth.fxh"

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The surface's colour before glow, fog and output: the ambient, the sun and
// the tile's local lights, times the ambient occlusion; then the glow.
float3 GetSkinDoubleSpaceColor( SkinDoubleSurface surface, float3 worldPosition, float2 vpos )
{
    // Skin gets no environment reflection.
    float3 ambient = GetAvatarSpaceAmbient( surface.normal );
    float3 color = surface.albedo * ambient;

    color = GetAvatarSpaceLights( surface, color, worldPosition, vpos );

    color = ApplyAvatarSpaceOcclusion( color, vpos );
    // Departure from the quad v5 stage, which adds its glow after the fog: here the fog takes a share of the glow.
    return color + SkinGlowColor.rgb * surface.glow;
}

AvatarSpaceOutput SkinDoubleMainPS( SkinVSOutput input )
{
    SkinDoubleSurface surface = GetSkinDoubleSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 color = GetSkinDoubleSpaceColor( surface, input.worldPosition, input.position.xy );

    float alpha = CombineCutMaskAlpha( surface.baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    ClipCutMask( alpha, DecalClip > 0.5 );

    return GetAvatarSpaceOutput( color, input.eyeOffset.w, input.position.xy, input.lastClipPosition );
}

// --------------------------------------------------------------------------------------------------
// Shadow
// --------------------------------------------------------------------------------------------------

// The sun cascades' caster: depth only. It cuts as the shipped Shadow stage
// does, DiffuseMap.a times MaterialDiffuseColor.a combined with the cut mask,
// discarded below 0.753 whatever DecalClip is, and writes 0 as the quad v5
// caster does.
// Departure: no caster distance and slope in the colour, which the shipped stage wrote for interior shadow maps.
float4 SkinDoubleShadowPS( SkinShadowVSOutput input ) : SV_Target0
{
    float baseAlpha = DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a * MaterialDiffuseColor.w;
    float alpha = CombineCutMaskAlpha( baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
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
        PixelShader = compile ps_5_0 SkinDoubleMainPS();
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

SKIN_PICKING_TECHNIQUE

AVATAR_SPACE_SHADOW_TECHNIQUE( SkinShadowVS, SkinDoubleShadowPS )
