// Not in Carbon: the V5 space version of the two-material single-pass skin,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double,
// for a character drawn in a space scene (avatar shaders plan, item 6). It
// keeps the shipped skin BRDF and every shipped material input
// (SkinDoubleSurface.fxh) and changes only the light source and the output:
// a pixel is lit as the shipped quad v5 space objects are
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth),
// by the scene's ambient, environment map and SH, the sun and the tile's
// opaque local lights, and it writes what they write, fogged sRGB colour and
// the velocity map.
//
// Techniques: Main; Depth, the space depth pass, which writes the shading
// normal; Picking, as shipped; Shadow, the sun cascades' caster.
//
// Vertex stages skin as the shipped one does: four weights as given, each
// joint's rows blended before they apply, normals, tangents and binormals by
// the same linear part, not normalized and not inverse-transposed.

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/SpaceScene/EnvironmentMap.fxh"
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

// As shipped, autoregistered for the Picking technique.
float objectId <bool AutoRegister = true;>;
float areaId <bool AutoRegister = true;>;
float4 PickingComponents <bool AutoRegister = true;>;

// --------------------------------------------------------------------------------------------------
// vertex stages
// --------------------------------------------------------------------------------------------------
struct SkinDoubleVSInput
{
    float3 position : POSITION;
    float4 blendWeights : BLENDWEIGHT;
    uint4 blendIndices : BLENDINDICES;
    float2 texCoord0 : TEXCOORD0;
    float3 normal : NORMAL;
    float3 tangent : TANGENT;
    float3 binormal : BINORMAL;
    float2 texCoord1 : TEXCOORD1;
};

struct SkinDoubleVSOutput
{
    float4 position : SV_Position;
    // The two transformed texture coordinates.
    float4 texCoord : TEXCOORD0;
    float3 normal : TEXCOORD1;
    float3 tangent : TEXCOORD2;
    float3 binormal : TEXCOORD3;
    // The eye minus the position, and its length.
    float4 eyeOffset : TEXCOORD4;
    float3 worldPosition : TEXCOORD5;
    // The position through last frame's joints, world transform and view projection.
    float4 lastClipPosition : TEXCOORD6;
};

// The joints' 4x3 rows blended by the vertex's weights.
float4x3 MixJointRows( float4 jointWeights, uint4 jointIndices )
{
    return PerObjectVS.JointMat[jointIndices.x] * jointWeights.x + PerObjectVS.JointMat[jointIndices.y] * jointWeights.y + PerObjectVS.JointMat[jointIndices.z] * jointWeights.z + PerObjectVS.JointMat[jointIndices.w] * jointWeights.w;
}

// The same blend of last frame's joints.
float4x3 MixLastJointRows( float4 jointWeights, uint4 jointIndices )
{
    return PerObjectVS.JointMatLast[jointIndices.x] * jointWeights.x + PerObjectVS.JointMatLast[jointIndices.y] * jointWeights.y + PerObjectVS.JointMatLast[jointIndices.z] * jointWeights.z + PerObjectVS.JointMatLast[jointIndices.w] * jointWeights.w;
}

// A skinned position in the world.
float3 SkinWorldPoint( float3 position, float4x3 jointRows, float4x4 world )
{
    return mul( world, float4( mul( float4( position, 1.0 ), jointRows ), 1.0 ) ).xyz;
}

// A skinned direction in the world.
float3 SkinWorldVector( float3 direction, float4x3 jointRows, float4x4 world )
{
    return mul( (float3x3)world, mul( direction, (float3x3)jointRows ) );
}

SkinDoubleVSOutput SkinDoubleVS( SkinDoubleVSInput input )
{
    SkinDoubleVSOutput output;
    float4x3 jointRows = MixJointRows( input.blendWeights, input.blendIndices );
    float3 worldPosition = SkinWorldPoint( input.position, jointRows, PerObjectVS.WorldMat );
    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.texCoord = float4( TransformSkinUV( input.texCoord0 ), TransformSkinUV( input.texCoord1 ) );
    output.normal = SkinWorldVector( input.normal, jointRows, PerObjectVS.WorldMat );
    output.tangent = SkinWorldVector( input.tangent, jointRows, PerObjectVS.WorldMat );
    output.binormal = SkinWorldVector( input.binormal, jointRows, PerObjectVS.WorldMat );
    float3 eyeOffset = ExtractEyePosFromViewMatrix( PerFrameVS.ViewInverseTransposeMat ) - worldPosition;
    output.eyeOffset = float4( eyeOffset, length( eyeOffset ) );
    output.worldPosition = worldPosition;

    // Departure: the velocity map, which the shipped interior stage has no target for.
    float3 lastPosition = SkinWorldPoint( input.position, MixLastJointRows( input.blendWeights, input.blendIndices ), PerObjectVS.WorldMatLast );
    output.lastClipPosition = mul( float4( lastPosition, 1.0 ), PerFrameVS.ViewProjectionLast );
    return output;
}

struct SkinDoubleDepthVSOutput
{
    float4 position : SV_Position;
    float4 texCoord : TEXCOORD0;
    float3 normal : TEXCOORD1;
    float3 tangent : TEXCOORD2;
    float3 binormal : TEXCOORD3;
};

SkinDoubleDepthVSOutput SkinDoubleDepthVS( SkinDoubleVSInput input )
{
    SkinDoubleDepthVSOutput output;
    float4x3 jointRows = MixJointRows( input.blendWeights, input.blendIndices );
    float3 worldPosition = SkinWorldPoint( input.position, jointRows, PerObjectVS.WorldMat );
    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.texCoord = float4( TransformSkinUV( input.texCoord0 ), TransformSkinUV( input.texCoord1 ) );
    output.normal = SkinWorldVector( input.normal, jointRows, PerObjectVS.WorldMat );
    output.tangent = SkinWorldVector( input.tangent, jointRows, PerObjectVS.WorldMat );
    output.binormal = SkinWorldVector( input.binormal, jointRows, PerObjectVS.WorldMat );
    return output;
}

struct SkinDoubleShadowVSOutput
{
    float4 position : SV_Position;
    float4 texCoord : TEXCOORD0;
};

// The sun cascades draw Shadow with each cascade's view projection in
// ViewProjectionMat (EveSpaceScene.cpp:801-810).
SkinDoubleShadowVSOutput SkinDoubleShadowVS( SkinDoubleVSInput input )
{
    SkinDoubleShadowVSOutput output;
    float4x3 jointRows = MixJointRows( input.blendWeights, input.blendIndices );
    float3 worldPosition = SkinWorldPoint( input.position, jointRows, PerObjectVS.WorldMat );
    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.texCoord = float4( TransformSkinUV( input.texCoord0 ), TransformSkinUV( input.texCoord1 ) );
    return output;
}

// The shipped Picking vertex stage's inputs, in its order.
struct SkinDoublePickingVSInput
{
    float3 position : POSITION;
    float2 texCoord0 : TEXCOORD0;
    float4 blendWeights : BLENDWEIGHT;
    uint4 blendIndices : BLENDINDICES;
};

struct SkinDoublePickingVSOutput
{
    float4 position : SV_Position;
    float2 texCoord : TEXCOORD0;
    // The eye minus the position, and 1.
    float4 eyeOffset : TEXCOORD4;
};

SkinDoublePickingVSOutput SkinDoublePickingVS( SkinDoublePickingVSInput input )
{
    SkinDoublePickingVSOutput output;
    float3 worldPosition = SkinWorldPoint( input.position, MixJointRows( input.blendWeights, input.blendIndices ), PerObjectVS.WorldMat );
    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.texCoord = TransformSkinUV( input.texCoord0 );
    output.eyeOffset = float4( ExtractEyePosFromViewMatrix( PerFrameVS.ViewInverseTransposeMat ) - worldPosition, 1.0 );
    return output;
}

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

// Not in Carbon: the environment map's diffuse light along a direction, as the
// shipped quad v5 Main stage takes it for its ambient: EveSpaceSceneEnvMap,
// unrotated, at the mip Carbon's RoughnessToMip gives the scene's diffuse
// roughness SunDiffuseColor.a (EnvironmentMap.fxh, PerSceneData.fxh), except
// that the shipped stage counts eight mips where RoughnessToMip asks the map.
float3 GetEnvironmentDiffuse( float3 direction )
{
    float envMip = ( 1.0 - RoughnessToGloss( PerFramePS.SunDiffuseColor.a ) ) * 7.0;
    return EveSpaceSceneEnvMap.SampleLevel( EveSpaceSceneEnvMapSampler, direction, envMip ).rgb;
}

// The surface's colour before glow, fog and output: the ambient, the sun and
// the tile's local lights, times the ambient occlusion; then the glow.
float3 GetSkinDoubleSpaceColor( SkinDoubleSurface surface, float3 worldPosition, float2 vpos )
{
    // Ambient light as the quad v5 stage gathers it for diffuse: AmbientColor
    // plus the environment map (weighted by AmbientColor.a) plus the SH, each
    // looked up with the shading normal. Skin gets no environment reflection.
    // Departure: ambient from V5, in place of the interior scene's ambient colour.
    // Departure: no power of 2.2 on the ambient.
    float3 ambient = PerFramePS.AmbientColor.rgb + GetEnvironmentDiffuse( surface.normal ) * PerFramePS.AmbientColor.a + EvaluateShLighting( PerObjectPS.ShLighting, float4( surface.normal, 1.0 ) ) * ( 1.0 / PI );
    float3 color = surface.albedo * ambient;

    // The sun is one more light, scaled by the interior's sun scale.
    // Departure: sun shadow added.
    // Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
    float3 sunColor = PerFramePS.SunDiffuseColor.rgb * GetSunShadow( vpos ) * CharacterSpaceSceneData.z;
    color += GetSkinDoubleLight( surface, PerFramePS.SunDirection.xyz, sunColor );

    // Departure: local lights from the opaque tile list only, unshadowed, in place of the ten interior lights, their spot shadow maps and noise map.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetQuadV5DynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, light ) )
        {
            color += GetSkinDoubleLight( surface, light.lightDirection, light.lightColor );
        }
    }

    // The whole lit colour, before the glow, as the quad v5 stage.
    // Departure: SSAO added.
    color *= GetAmbientOcclusion( vpos );
    return color + SkinGlowColor.rgb * surface.glow;
}

struct SkinDoubleSpaceOutput
{
    float4 color : SV_Target0;
    float4 velocity : SV_Target1;
};

SkinDoubleSpaceOutput SkinDoubleMainPS( SkinDoubleVSOutput input )
{
    SkinDoubleSurface surface = GetSkinDoubleSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 color = GetSkinDoubleSpaceColor( surface, input.worldPosition, input.position.xy );

    float alpha = CombineCutMaskAlpha( surface.baseAlpha, CutMaskMap.Sample( SkinSampler, input.texCoord.zw ).r );
    if( DecalClip > 0.5 && alpha < 0.753 )
    {
        discard;
    }

    // Fog, gamma brightness and the sRGB encode, as a space object writes them.
    // Departure: no filmic curve and power of 1 / 2.2.
    // Departure: alpha 1, in place of the cut-mask alpha.
    color = ApplyFog( color, GetFogFactor( input.eyeOffset.w, PerFramePS ), PerFramePS );
    SkinDoubleSpaceOutput output;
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
// normal-mapped one: n * 0.5 + 0.5, alpha 1. NaN where Main's is (CE-284).
// Departure: a Depth technique, which the shipped effect does not have.
float4 SkinDoubleDepthPS( SkinDoubleDepthVSOutput input ) : SV_Target0
{
    float2 normalMap = NormalMap.Sample( SkinSampler, input.texCoord.xy ).xy;
    float baseAlpha = DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a;
    float3 texNormal = GetSkinTangentNormal( normalMap, GetSkinWrinkles( input.texCoord.xy ), GetSkinCutout( baseAlpha ) );
    float3 normal = normalize( GetSkinBumpedNormal( texNormal, input.normal, input.tangent, input.binormal, CharacterSpaceSceneData.x ) );

    float alpha = CombineCutMaskAlpha( baseAlpha, CutMaskMap.Sample( SkinSampler, input.texCoord.zw ).r );
    if( DecalClip > 0.5 && alpha < 0.753 )
    {
        discard;
    }
    return float4( normal * 0.5 + 0.5, 1.0 );
}

// --------------------------------------------------------------------------------------------------
// Picking, as shipped
// --------------------------------------------------------------------------------------------------
float4 SkinDoublePickingPS( SkinDoublePickingVSOutput input ) : SV_Target0
{
    // With UVs wanted (w), the texture coordinate fills zw, and y carries the area
    // unless a position is wanted (z), when it carries eyeOffset.w; without UVs,
    // z carries the distance to the eye.
    float second = PickingComponents.z == 0.0 ? areaId + 1.0 : input.eyeOffset.w;
    float4 withUV = float4( objectId + 1.0, second, input.texCoord );
    float4 withoutUV = float4( objectId + 1.0, areaId + 1.0, length( input.eyeOffset.xyz ), 0.0 );
    return PickingComponents.w != 0.0 ? withUV : withoutUV;
}

// --------------------------------------------------------------------------------------------------
// Shadow
// --------------------------------------------------------------------------------------------------

// The sun cascades' caster: depth only. It cuts as the shipped Shadow stage
// does, DiffuseMap.a times MaterialDiffuseColor.a combined with the cut mask,
// discarded below 0.753 whatever DecalClip is, and writes 0 as the quad v5
// caster does.
// Departure: no caster distance and slope in the colour, which the shipped stage wrote for interior shadow maps.
float4 SkinDoubleShadowPS( SkinDoubleShadowVSOutput input ) : SV_Target0
{
    float baseAlpha = DiffuseMap.Sample( DiffuseMapSampler, input.texCoord.xy ).a * MaterialDiffuseColor.w;
    float alpha = CombineCutMaskAlpha( baseAlpha, CutMaskMap.Sample( SkinSampler, input.texCoord.zw ).r );
    if( alpha < 0.753 )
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
        // Departure: the interior Main pass's blend states (a separate alpha blend keeping the target's alpha) dropped.
        VertexShader = compile vs_5_0 SkinDoubleVS();
        PixelShader = compile ps_5_0 SkinDoubleMainPS();
    }
}

technique Depth
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinDoubleDepthVS();
        PixelShader = compile ps_5_0 SkinDoubleDepthPS();
    }
}

technique Picking
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinDoublePickingVS();
        PixelShader = compile ps_5_0 SkinDoublePickingPS();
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
        VertexShader = compile vs_5_0 SkinDoubleShadowVS();
        PixelShader = compile ps_5_0 SkinDoubleShadowPS();
    }
}
