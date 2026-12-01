// Not in Carbon: the V5 space version of the plain avatar hair,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair,
// for a character drawn in a space scene (avatar shaders plan, item 6). It
// keeps the shipped strand response, its head darkening, its pass and every
// shipped material input (AvatarMaterial.fxh, AvatarHairPlainSurface.fxh,
// AvatarHairResponse.fxh) and changes the light source, the colour space and
// the output: a pixel is lit by the scene's ambient, environment map and SH,
// the sun and the tile's transparent-list local lights, takes the ambient
// occlusion, and writes what an opaque space object writes, fogged sRGB colour
// and the velocity map.
//
// The shipped stage lights gamma-space surface terms with linear light
// colours. Under the plan's Q4 this family decodes its maps and colour
// constants as sRGB and lights in linear.
// Departure: the shipped gamma-space lighting, under linear light colours, not reproduced (Q4).
//
// Techniques: Main, as shipped, with its render states; Depth, the space depth
// pass, which writes the shading normal; Picking, as shipped; Shadow, the sun
// cascades' caster.

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "CharacterSpaceObjectData.fxh"
#include "../character/CharacterSpaceSceneData.fxh"
#include "AvatarHairPlainSurface.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;
CharacterSkinnedObjectDataVS PerObjectVS;
CharacterObjectDataPS PerObjectPS;

// The vertex stages (SkinVertex.fxh and those below) and AvatarSpaceEntry.fxh read the per-frame and per-object data
// declared above.
#include "SkinVertex.fxh"
#include "SkinPicking.fxh"
#include "AvatarSpaceEntry.fxh"

// --------------------------------------------------------------------------------------------------
// vertex stages
// --------------------------------------------------------------------------------------------------
// The shipped Main and Shadow vertex stage is the detailed hair's; its stages
// are written out again here, as AvatarHairDetailedSpace.fxh holds them beside
// the detailed hair's Shadow stage, which reads DecalClip, which this
// container lacks.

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

// The surface's colour before fog and output: the ambient, the sun and the
// tile's transparent-list lights, times the head darkening and the ambient
// occlusion.
float3 GetAvatarHairPlainSpaceColor( AvatarHairSurface surface, float3 worldPosition, float3 objectPosition, float2 vpos )
{
    // The shipped multiplier: HairParameters.x and the albedo.
    // Departure: ambient from V5, in place of the interior scene's ambient colour, which the shipped stage takes as given.
    float3 color = GetAvatarSpaceAmbient( surface.normal ) * HairParameters.x * surface.albedo;

    // The shipped stage's interior sun, one more light through the response,
    // becomes the space scene's sun, scaled by the interior's sun scale.
    // Departure: the space sun, with its shadow and the sun scale, in place of the interior sun.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float3 sunColor = PerFramePS.SunDiffuseColor.rgb * GetSunShadow( vpos ) * CharacterSpaceSceneData.z;
    color += GetAvatarHairLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // The transparent list, as in every hair pass: the effect cannot know
    // which batch it is drawn in, and a pixel of the transparent batch is not
    // in the depth the opaque lists are bounded by. The transparent list chains
    // into the opaque one (ComputeLightLists.fx:324-329), so it holds every
    // light of the tile's opaque list too (DynamicLighting.fxh, LIGHT_LIST_TYPE_TRANSPARENT).
    // Departure: local lights from the transparent tile list, unshadowed, in place of the interior's ten lights, their falloff and cone, and the sm_hi tier's two cube shadows.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_TRANSPARENT ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetQuadV5DynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, light ) )
        {
            color += GetAvatarHairLight( surface, light.lightDirection, light.lightColor );
        }
    }

    // The head darkening takes the whole lit colour, after every light, as shipped.
    color *= GetAvatarHairDarkening( objectPosition );

    // The ambient occlusion, as the opaque entries take it: every plain hair
    // area content binds is in an opaque list.
    // Departure: SSAO applied.
    return ApplyAvatarSpaceOcclusion( color, vpos );
}

AvatarSpaceOutput AvatarHairPlainMainPS( AvatarHairVSOutput input )
{
    float2 normalMap = NormalMap.Sample( GlowMapSampler, input.texCoord.xy ).xy;
    float alpha;
    AvatarHairSurface surface = GetAvatarHairPlainSurface( input.texCoord.xy, normalMap, input.normal, input.tangent, input.binormal, input.eyeOffset.xyz, CharacterSpaceSceneData.x, alpha );
    float3 color = GetAvatarHairPlainSpaceColor( surface, input.worldPosition, input.objectPosition, input.position.xy );

    ClipAvatarHairPlain( alpha );
    // Departure: no saturate on the lit colour.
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
float4 AvatarHairPlainDepthPS( SkinDepthVSOutput input ) : SV_Target0
{
    float2 normalMap = NormalMap.Sample( GlowMapSampler, input.texCoord.xy ).xy;
    float3 normal = normalize( GetAvatarHairBumpedNormal( normalMap, input.normal, input.tangent, input.binormal, CharacterSpaceSceneData.x ) );

    ClipAvatarHairPlain( DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a );
    return float4( normal * 0.5 + 0.5, 1.0 );
}

// --------------------------------------------------------------------------------------------------
// Shadow
// --------------------------------------------------------------------------------------------------

// The sun cascades' caster: depth only. It cuts as the shipped Shadow stage
// does: an alpha of 1 combined with the cut mask by CutMaskInfluence (a blend
// below 1, the cut mask alone at 1 and above), every pixel under 0.5
// discarded; it writes 0 as the quad v5 caster does.
// Departure: no caster distance and slope in the colour, which the shipped stage wrote for interior shadow maps.
float4 AvatarHairPlainShadowPS( SkinShadowVSOutput input ) : SV_Target0
{
    // As shipped (res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair):
    // the vertex stage writes 0 in TEXCOORD0.zw, so the cut-mask read samples a
    // corner of the map; no content sets the influence.
    float cutMask = CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r;
    float alpha = CutMaskInfluence < 1.0 ? lerp( 1.0, cutMask, CutMaskInfluence ) : saturate( cutMask );
    if( alpha < 0.5 )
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
    // The shipped states: opaque in every mode; the separate alpha blend does
    // nothing without blending.
    pass P0
    {
        AlphaBlendEnable = false;
        SeparateAlphaBlendEnable = true;
        SrcBlendAlpha = ONE;
        DestBlendAlpha = ONE;
        VertexShader = compile vs_5_0 AvatarHairVS();
        PixelShader = compile ps_5_0 AvatarHairPlainMainPS();
    }
}

technique Depth
{
    pass P0
    {
        VertexShader = compile vs_5_0 AvatarHairDepthVS();
        PixelShader = compile ps_5_0 AvatarHairPlainDepthPS();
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

// Departure: the quad v5 Shadow pass's states, in place of the shipped pass's AlphaBlendEnable false.
technique Shadow
{
    pass P0
    {
        CullMode = CW;
        ColorWriteEnable = 0;
        DepthBias = 1.0;
        SlopeScaleDepthBias = 1.0;
        VertexShader = compile vs_5_0 AvatarHairShadowVS();
        PixelShader = compile ps_5_0 AvatarHairPlainShadowPS();
    }
}
