// Not in Carbon: the vertex stages of the space version of the shipped effect
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double.
// Carbon's source tree has no avatar skin effect; this file reproduces what the shipped
// Main, Shadow and Picking vertex stages compute, reading the space scene's per-frame data.
//
// The including effect declares, before it includes this file:
// - EveSpaceSceneDataVS PerFrameVS;
// - PerObjectVS, holding column_major float4x3 JointMat[69], float4x4 WorldMat,
//   column_major float4x3 JointMatLast[69] and float4x4 WorldMatLast, in the shipped registers
//   and packing: each joint's three registers hold that joint's own rows (the stage blends them), and WorldMat's four
//   registers hold the world transform's rows (translation in the fourth);
// - float4 TransformUV0, the material's texture-coordinate transform.
//
// The shipped skinning, kept as it is:
// - all four joints are blended, each scaled by its weight as given; the weights are not
//   normalised;
// - normal, tangent and binormal go through the blended joints and the world transform
//   without translation, inverse transpose or normalisation, each on its own;
// - both texture-coordinate sets take TransformUV0.

#ifndef SKIN_DOUBLE_VERTEX_FXH
#define SKIN_DOUBLE_VERTEX_FXH

#include "../../carbon/include/Carbon/Math.fxh"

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

struct SkinDoublePickingVSInput
{
    float3 position : POSITION;
    float2 texCoord0 : TEXCOORD0;
    float4 blendWeights : BLENDWEIGHT;
    uint4 blendIndices : BLENDINDICES;
};

struct SkinDoubleVSOutput
{
    float4 position : SV_Position;
    float4 texCoord : TEXCOORD0;
    float3 normal : TEXCOORD1;
    float3 tangent : TEXCOORD2;
    float3 binormal : TEXCOORD3;
    float4 eyeOffset : TEXCOORD4;
    float3 worldPosition : TEXCOORD5;
    float4 lastClipPosition : TEXCOORD6;
};

struct SkinDoubleDepthVSOutput
{
    float4 position : SV_Position;
    float4 texCoord : TEXCOORD0;
    float3 normal : TEXCOORD1;
    float3 tangent : TEXCOORD2;
    float3 binormal : TEXCOORD3;
};

struct SkinDoubleShadowVSOutput
{
    float4 position : SV_Position;
    float4 texCoord : TEXCOORD0;
};

struct SkinDoublePickingVSOutput
{
    float4 position : SV_Position;
    float2 texCoord : TEXCOORD0;
    float4 eyeOffset : TEXCOORD4;
};

// The four joints the vertex names, blended by its weights as given.
float4x3 SkinDoubleBlendJoints( uint4 indices, float4 weights )
{
    return PerObjectVS.JointMat[indices.x] * weights.x
         + PerObjectVS.JointMat[indices.y] * weights.y
         + PerObjectVS.JointMat[indices.z] * weights.z
         + PerObjectVS.JointMat[indices.w] * weights.w;
}

// A local position skinned by the blended joints and placed by the world transform. The world
// transform's registers hold its rows, so with default packing it multiplies from the left.
float3 SkinDoubleWorldPosition( float3 position, float4x3 joints, float4x4 world )
{
    float3 skinned = mul( float4( position, 1.0 ), joints );
    return mul( world, float4( skinned, 1.0 ) ).xyz;
}

// A direction through the same linear part, without translation or normalisation.
float3 SkinDoubleWorldDirection( float3 direction, float4x3 joints, float4x4 world )
{
    float3 skinned = mul( direction, (float3x3)joints );
    return mul( (float3x3)world, skinned );
}

// Both texture-coordinate sets through TransformUV0: the first in xy, the second in zw.
float4 SkinDoubleTransformUV( float2 texCoord0, float2 texCoord1 )
{
    float2 scale = TransformUV0.zw - TransformUV0.xy;
    return float4( TransformUV0.xy + texCoord0 * scale, TransformUV0.xy + texCoord1 * scale );
}

SkinDoubleVSOutput SkinDoubleVS( SkinDoubleVSInput input )
{
    SkinDoubleVSOutput output;

    float4x3 joints = SkinDoubleBlendJoints( input.blendIndices, input.blendWeights );
    float3 worldPosition = SkinDoubleWorldPosition( input.position, joints, PerObjectVS.WorldMat );

    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.texCoord = SkinDoubleTransformUV( input.texCoord0, input.texCoord1 );
    output.normal = SkinDoubleWorldDirection( input.normal, joints, PerObjectVS.WorldMat );
    output.tangent = SkinDoubleWorldDirection( input.tangent, joints, PerObjectVS.WorldMat );
    output.binormal = SkinDoubleWorldDirection( input.binormal, joints, PerObjectVS.WorldMat );

    float3 eyeOffset = ExtractEyePosFromViewMatrix( PerFrameVS.ViewInverseTransposeMat ) - worldPosition;
    output.eyeOffset = float4( eyeOffset, length( eyeOffset ) );
    output.worldPosition = worldPosition;

    // Not in the shipped stage: the position skinned by last frame's joints and world transform,
    // for the velocity map.
    float4x3 jointsLast = PerObjectVS.JointMatLast[input.blendIndices.x] * input.blendWeights.x
                        + PerObjectVS.JointMatLast[input.blendIndices.y] * input.blendWeights.y
                        + PerObjectVS.JointMatLast[input.blendIndices.z] * input.blendWeights.z
                        + PerObjectVS.JointMatLast[input.blendIndices.w] * input.blendWeights.w;
    float3 worldPositionLast = SkinDoubleWorldPosition( input.position, jointsLast, PerObjectVS.WorldMatLast );
    output.lastClipPosition = mul( float4( worldPositionLast, 1.0 ), PerFrameVS.ViewProjectionLast );

    return output;
}

SkinDoubleDepthVSOutput SkinDoubleDepthVS( SkinDoubleVSInput input )
{
    SkinDoubleDepthVSOutput output;

    float4x3 joints = SkinDoubleBlendJoints( input.blendIndices, input.blendWeights );
    float3 worldPosition = SkinDoubleWorldPosition( input.position, joints, PerObjectVS.WorldMat );

    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.texCoord = SkinDoubleTransformUV( input.texCoord0, input.texCoord1 );
    output.normal = SkinDoubleWorldDirection( input.normal, joints, PerObjectVS.WorldMat );
    output.tangent = SkinDoubleWorldDirection( input.tangent, joints, PerObjectVS.WorldMat );
    output.binormal = SkinDoubleWorldDirection( input.binormal, joints, PerObjectVS.WorldMat );

    return output;
}

// Drawn once per sun cascade, with that cascade's view projection in PerFrameVS.ViewProjectionMat.
SkinDoubleShadowVSOutput SkinDoubleShadowVS( SkinDoubleVSInput input )
{
    SkinDoubleShadowVSOutput output;

    float4x3 joints = SkinDoubleBlendJoints( input.blendIndices, input.blendWeights );
    float3 worldPosition = SkinDoubleWorldPosition( input.position, joints, PerObjectVS.WorldMat );

    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.texCoord = SkinDoubleTransformUV( input.texCoord0, input.texCoord1 );

    return output;
}

// The shipped Picking stage: position and first texture-coordinate set only, and the eye offset
// with 1.0 in w where the main stage has its length.
SkinDoublePickingVSOutput SkinDoublePickingVS( SkinDoublePickingVSInput input )
{
    SkinDoublePickingVSOutput output;

    float4x3 joints = SkinDoubleBlendJoints( input.blendIndices, input.blendWeights );
    float3 worldPosition = SkinDoubleWorldPosition( input.position, joints, PerObjectVS.WorldMat );

    output.position = mul( float4( worldPosition, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.texCoord = SkinDoubleTransformUV( input.texCoord0, input.texCoord0 ).xy;
    output.eyeOffset = float4( ExtractEyePosFromViewMatrix( PerFrameVS.ViewInverseTransposeMat ) - worldPosition, 1.0 );

    return output;
}

#endif // SKIN_DOUBLE_VERTEX_FXH
