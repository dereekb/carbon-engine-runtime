// Not in Carbon: what the V5 space entries of the detailed avatar hair,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed
// and skinnedavatarhair_detailed_dxt5n, share beyond their surface
// (AvatarHairDetailedSurface.fxh): the vertex stages, the lit colour both Main
// passes compute from the space scene's lights, pass 1's output, and the
// Shadow pixel stage. Each entry fetches its own normal and writes out its
// own techniques.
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

// The shipped vertex stage's input: the skins' without the second texture-coordinate set.
struct AvatarHairVSInput
{
    float3 position : POSITION;
    float4 blendWeights : BLENDWEIGHT;
    uint4 blendIndices : BLENDINDICES;
    float2 texCoord0 : TEXCOORD0;
    float3 normal : NORMAL;
    float3 tangent : TANGENT;
    float3 binormal : BINORMAL;
};

// SkinVSOutput with the shipped stage's TEXCOORD7.
struct AvatarHairVSOutput
{
    float4 position : SV_Position;
    float4 texCoord : TEXCOORD0;
    float3 normal : TEXCOORD1;
    float3 tangent : TEXCOORD2;
    float3 binormal : TEXCOORD3;
    float4 eyeOffset : TEXCOORD4;
    float3 worldPosition : TEXCOORD5;
    float4 lastClipPosition : TEXCOORD6;
    float3 objectPosition : TEXCOORD7;
};

// The shipped Main vertex stage, which is portrait basic's and the glass's
// with one more output: the skins' skinning, the transformed texture
// coordinate in xy and 0 in zw.
AvatarHairVSOutput AvatarHairVS( AvatarHairVSInput input )
{
    SkinVSOutput skin = GetSkinVSOutput( input.position, input.blendWeights, input.blendIndices, float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, 0.0, 0.0 ), input.normal, input.tangent, input.binormal );

    AvatarHairVSOutput output;
    output.position = skin.position;
    output.texCoord = skin.texCoord;
    output.normal = skin.normal;
    output.tangent = skin.tangent;
    output.binormal = skin.binormal;
    output.eyeOffset = skin.eyeOffset;
    output.worldPosition = skin.worldPosition;
    output.lastClipPosition = skin.lastClipPosition;
    // The position as the vertex gives it, before skinning and the world
    // transform, as the shipped stage writes it: the head darkening measures
    // from the head's centre in object space, so it reads this and not the
    // world position.
    output.objectPosition = input.position;
    return output;
}

// The Depth technique's vertex stage: what its pixel stage reads of AvatarHairVS's outputs.
SkinDepthVSOutput AvatarHairDepthVS( AvatarHairVSInput input )
{
    return GetSkinDepthVSOutput( input.position, input.blendWeights, input.blendIndices, float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, 0.0, 0.0 ), input.normal, input.tangent, input.binormal );
}

// The Shadow technique's vertex stage, drawn once per sun cascade with that
// cascade's view projection in PerFrameVS.ViewProjectionMat: the position and
// the texture coordinates as AvatarHairVS writes them, 0 in zw.
SkinShadowVSOutput AvatarHairShadowVS( AvatarHairVSInput input )
{
    SkinShadowVSOutput output;

    float4x3 joints = SkinBlendJoints( input.blendIndices, input.blendWeights );
    float3 worldPosition = SkinWorldPosition( input.position, joints, PerObjectVS.WorldMat );

    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.texCoord = float4( SkinTransformUV( input.texCoord0, input.texCoord0 ).xy, 0.0, 0.0 );

    return output;
}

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
    // Departure: the sun added, with its shadow.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float3 sunColor = PerFramePS.SunDiffuseColor.rgb * GetSunShadow( vpos ) * CharacterSpaceSceneData.z;
    color += GetAvatarHairLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // The transparent list in both passes: the effect cannot know which batch
    // it is drawn in, and a pixel of the transparent batch is not in the depth
    // the opaque lists are bounded by. The transparent list chains into the
    // opaque one (ComputeLightLists.fx:324-329), so it holds every light of the
    // tile's opaque list too (DynamicLighting.fxh, LIGHT_LIST_TYPE_TRANSPARENT).
    // Departure: local lights from the transparent tile list, unshadowed, in place of the interior's ten lights, their falloff and cone.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_TRANSPARENT ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetQuadV5DynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, light ) )
        {
            color += GetAvatarHairLight( surface, light.lightDirection, light.lightColor );
        }
    }

    // No ambient occlusion, in either pass: most detailed hair areas draw in
    // the transparent batch, whose pixels are not in the opaque depth SSAO
    // comes from, and the effect cannot tell which batch it is in (the avatar
    // shaders plan's hair exception).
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

// The sun cascades' caster: depth only. It cuts as the shipped Shadow stage
// does: half the pixels in a 2x2-pixel checkerboard, so the hair casts a
// partial shadow, and, where DecalClip is above 0.5, every pixel whose alpha,
// DiffuseMap.a times MaterialDiffuseColor.a combined with the cut mask by
// CutMaskInfluence (a blend below 1, their overlap at 1 and above), is under
// 0.98; it writes 0 as the quad v5 caster does.
// Departure: no caster distance and slope in the colour, which the shipped stage wrote for interior shadow maps.
float4 AvatarHairDetailedShadowPS( SkinShadowVSOutput input ) : SV_Target0
{
    float2 dither = frac( ( input.position.xy - 0.5 ) * 0.5 ) - 0.25;
    if( dither.x * dither.y < 0.0 )
    {
        discard;
    }

    float baseAlpha = DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a * MaterialDiffuseColor.a;
    // Quirk (shipped res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed;
    // Carbon known defect CE-293): the vertex stage writes 0 in TEXCOORD0.zw, so
    // the cut mask is read at one texel, not over the surface.
    float cutMask = CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r;
    float alpha = CutMaskInfluence < 1.0 ? lerp( baseAlpha, cutMask, CutMaskInfluence ) : saturate( baseAlpha + cutMask - 1.0 );
    if( DecalClip > 0.5 && alpha < 0.98 )
    {
        discard;
    }
    return float4( 0.0, 0.0, 0.0, 0.0 );
}

#endif // AVATAR_HAIR_DETAILED_SPACE_FXH
