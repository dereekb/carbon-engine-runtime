// Not in Carbon: the material inputs and computations shared by the V5 space
// versions of the shipped avatar effects under
// res:/graphics/effect.dx11/managed/interior/avatar/ that declare them alike:
// skinnedavatarbrdfsinglepassskin_double, skinnedavatarbrdfsinglepassskin_single,
// skinnedavatarbrdflinear and portraitbasic. Each effect's own surface header
// includes this one (or AvatarCutoutGlow.fxh, which includes it) and adds its
// own inputs, its surface and its per-light response.
//
// Every input here is declared as the shipped containers list it: names, types,
// defaults, annotations (their per-parameter tables) and sampler names.

#ifndef AVATAR_MATERIAL_FXH
#define AVATAR_MATERIAL_FXH

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float4 TransformUV0 < string SasUiDescription = "Transformation data of UV set #0"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 1.0, 1.0 );
float4 MaterialSpecularColor < string Group = "Material"; string SasUiDescription = "The specular color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );

Texture2D NormalMap <bool SasUiVisible = true;>;
Texture2D SpecularMap <bool SasUiVisible = true; bool Tr2sRGB = true;>;
Texture2D DiffuseMap <bool SasUiVisible = true; bool Tr2sRGB = true;>;

// The shipped containers' samplers for these maps, with their names and
// states: GlowMapSampler (static) for most maps, and DiffuseMapSampler
// (dynamic, the same states) for DiffuseMap.
SamplerState GlowMapSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Wrap;
    AddressV = Wrap;
    AddressW = Clamp;
    MaxAnisotropy = 4;
};
SamplerState DiffuseMapSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Wrap;
    AddressV = Wrap;
    AddressW = Clamp;
    MaxAnisotropy = 4;
    IsDynamic = true;
};

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// The normal map's tangent-space normal: its xy biased by 0.002 and scaled
// to -1..1, z rebuilt from them. portraitbasic biases its normal map otherwise.
float3 DecodeAvatarNormal( float2 normalMap )
{
    float2 xy = ( normalMap - 0.002 ) * 2.0 - 1.0;
    return float3( xy, sqrt( max( 1.0 - dot( xy, xy ), 0.0 ) ) );
}

// The world normal before normalizing: the tangent normal over the
// interpolated frame, x mirrored by cullDirection.
float3 GetBumpedNormal( float3 texNormal, float3 normal, float3 tangent, float3 binormal, float cullDirection )
{
    return ( -texNormal.x * cullDirection ) * normalize( tangent ) + texNormal.y * normalize( binormal ) + texNormal.z * normalize( normal );
}

#endif // AVATAR_MATERIAL_FXH
