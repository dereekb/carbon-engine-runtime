// Not in Carbon: what the V5 space entries of the detailed avatar hair,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed
// and skinnedavatarhair_detailed_dxt5n, share beyond their surface
// (AvatarHairDetailedSurface.fxh): the vertex stages (AvatarHairVertex.fxh,
// which the plain hair includes too), the lit colour both Main passes compute
// from the space scene's lights, pass 1's output, and the Shadow pixel stage.
// Each entry fetches its own normal and writes out its own techniques.
//
// The including effect includes SpaceObjectLighting.fxh, SpaceObjectOutput.fxh,
// SpaceObjectShadow.fxh, CharacterSpaceSceneData.fxh and
// AvatarHairDetailedSurface.fxh, declares EveSpaceSceneDataVS PerFrameVS,
// EveSpaceSceneDataPS PerFramePS, CharacterSkinnedObjectDataVS PerObjectVS and
// CharacterObjectDataPS PerObjectPS, and includes SkinVertex.fxh and
// AvatarSpaceEntry.fxh, before it includes this file.

#ifndef AVATAR_HAIR_DETAILED_SPACE_FXH
#define AVATAR_HAIR_DETAILED_SPACE_FXH

// --------------------------------------------------------------------------------------------------
// vertex stages
// --------------------------------------------------------------------------------------------------

#include "AvatarHairVertex.fxh"

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// The surface's colour before output, in both Main passes: the ambient, the
// sun and the tile's transparent-list lights, times the head darkening.
float3 GetAvatarHairDetailedSpaceColor( AvatarHairSurface surface, float3 worldPosition, float3 objectPosition, float2 vpos )
{
    // The shipped multiplier: HairParameters.x and the albedo.
    // Departure: ambient from V5, in place of the interior scene's ambient colour, which the shipped stage raises to 2.2.
    float3 color = GetAvatarSpaceAmbient( surface.normal ) * HairParameters.x * surface.albedo;

    // The sun is one more light, scaled by the interior's sun scale.
    // Departure: the sun added, with its shadow, taken from the cascades at the hair's own place: most detailed hair
    // draws in the transparent batch, whose pixels are not in the depth the screen-space map comes from, so the map
    // holds the scalp's shadow there, which this very hair casts.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float3 sunColor = PerFramePS.SunDiffuseColor.rgb * GetSunShadowAt( worldPosition, vpos, PerFramePS ) * CharacterSpaceSceneData.z;
    color += GetAvatarHairLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // The transparent list in both passes: the effect cannot know which batch
    // it is drawn in, and a pixel of the transparent batch is not in the depth
    // the opaque lists are bounded by. The transparent list chains into the
    // opaque one (ComputeLightLists.fx:324-329), so it holds every light of the
    // tile's opaque list too (DynamicLighting.fxh, LIGHT_LIST_TYPE_TRANSPARENT).
    // Departure: local lights from the transparent tile list, shadowed from the shadow map atlas where the light casts, in place of the interior's ten lights, their falloff and cone.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_TRANSPARENT ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetQuadV5DynamicLightOffSurface( shadowData, LightIndexBuffer[node], worldPosition, SUN_SURFACE_BIAS, PerFramePS, light ) )
        {
            color += GetAvatarHairLight( surface, light.lightDirection, light.lightColor );
        }
    }

    // No ambient occlusion, in either pass: most detailed hair areas draw in
    // the transparent batch, whose pixels are not in the opaque depth SSAO
    // comes from, and the effect cannot tell which batch it is in.
    // The head darkening takes the whole lit colour, after every light, as shipped.
    return color * GetAvatarHairDarkening( objectPosition );
}

// What Main pass 1 writes: the colour fogged by the distance to the eye,
// raised to the scene's gamma brightness and encoded as sRGB, as the shipped
// alpha-blended space objects write theirs
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadglassv5,
// res:/graphics/effect.dx11/managed/space/spaceobject/v5/fx/impact/fxarmorimpactv5),
// with the shipped alpha. Colour only: Carbon binds only the back buffer while
// it draws the transparent list (EveSpaceSceneRenderDriver.cpp:707; the
// velocity map is pushed for the opaque batches alone, EveSpaceScene.cpp:2666-2677).
// Departure: fog, gamma brightness and the sRGB encode, as a blended space object writes them.
// Departure: none of the shipped stage's filmic curve, saturate and power of 1 / 2.2.
float4 GetAvatarHairDetailedBlendedOutput( float3 color, float alpha, float eyeDistance )
{
    color = ApplyFog( color, GetFogFactor( eyeDistance, PerFramePS ), PerFramePS );
    return float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ), alpha );
}

// --------------------------------------------------------------------------------------------------
// Shadow
// --------------------------------------------------------------------------------------------------

// The sun cascades' caster: depth only. The alpha is the shipped Shadow
// stage's, DiffuseMap.a times MaterialDiffuseColor.a combined with the cut mask
// by CutMaskInfluence (a blend below 1, their overlap at 1 and above); every
// pixel under 0.5 is discarded, as in the plain hair's caster, and it writes 0
// as the quad v5 caster does.
// Departure: no 2x2-pixel checkerboard, which the shipped stage cut for a partial shadow in an interior spot map: a sun cascade's texel is centimetres wide, so it printed squares on the hair and the face.
// Departure: the cut at 0.5 whatever DecalClip is, in place of the shipped 0.98 where DecalClip is above 0.5: Main's second pass draws the hair under 0.98, so what shows casts.
// Departure: no caster distance and slope in the colour, which the shipped stage wrote for interior shadow maps.
float4 AvatarHairDetailedShadowPS( SkinShadowVSOutput input ) : SV_Target0
{
    float baseAlpha = DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a * MaterialDiffuseColor.a;
    // As shipped (res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed):
    // the vertex stage writes 0 in TEXCOORD0.zw, so the cut-mask read samples a
    // corner of the map; no content sets the influence.
    float cutMask = CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r;
    float alpha = CutMaskInfluence < 1.0 ? lerp( baseAlpha, cutMask, CutMaskInfluence ) : saturate( baseAlpha + cutMask - 1.0 );
    if( alpha < 0.5 )
    {
        discard;
    }
    return float4( 0.0, 0.0, 0.0, 0.0 );
}

#endif // AVATAR_HAIR_DETAILED_SPACE_FXH
