// Not in Carbon: the material inputs and computations shared by the V5 space
// versions of the shipped avatar effects under
// res:/graphics/effect.dx11/managed/interior/avatar/ that declare them alike:
// skinnedavatarbrdfsinglepassskin_double, skinnedavatarbrdfsinglepassskin_single
// and skinnedavatarbrdflinear. Each effect's own surface header includes this
// one and adds its own inputs, its surface and its per-light response.
//
// Every input here is declared as the shipped containers list it: names, types,
// defaults, annotations (their per-parameter tables) and sampler names.

#ifndef AVATAR_MATERIAL_FXH
#define AVATAR_MATERIAL_FXH

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float4 TransformUV0 < string SasUiDescription = "Transformation data of UV set #0"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 1.0, 1.0 );
float4 MaterialCutoutColor < string Group = "Material"; string SasUiDescription = "The diffuse alpha fade out color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float CutMaskInfluence < string Group = "Cutmask"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.0;
float SkinGlowThreshold < string Group = "SkinGlow"; string SasUiDescription = "Gloss map over this value becomes skin glow"; bool SasUiVisible = true; > = 2.0;
float SkinGlowSpecularAlpha < string Group = "SkinGlow"; string SasUiDescription = "This is the glossiness value for glowing areas."; bool SasUiVisible = true; > = 0.0;
float4 SkinGlowColor < string Group = "SkinGlow"; string SasUiDescription = "Skin Glow color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialSpecularColor < string Group = "Material"; string SasUiDescription = "The specular color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float DecalClip < string Group = "DecalClip"; string SasUiDescription = "Decal clipping = 1.0, Opaque clipping = 0.0"; bool SasUiVisible = true; > = 0.0;

Texture2D NormalMap <bool SasUiVisible = true;>;
Texture2D SpecularMap <bool SasUiVisible = true; bool Tr2sRGB = true;>;
Texture2D DiffuseMap <bool SasUiVisible = true; bool Tr2sRGB = true;>;
Texture2D CutMaskMap <bool SasUiVisible = true;>;

// The shipped containers' samplers for these maps, with their names and
// states: GlowMapSampler (static) for most maps, DiffuseMapSampler (dynamic,
// the same states) for DiffuseMap, and DiffuseScatterSampler (static, clamped,
// no mips) for the effect's lookup maps.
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
SamplerState DiffuseScatterSampler
{
    MinFilter = Linear;
    MagFilter = Linear;
    MipFilter = None;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
};

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// The alpha the clip tests: an alpha and the cut mask combined by
// CutMaskInfluence, a blend below 1 and their overlap at 1.
float CombineCutMaskAlpha( float alpha, float cutMask )
{
    return CutMaskInfluence < 1.0 ? lerp( alpha, cutMask, CutMaskInfluence ) : saturate( alpha + cutMask - 1.0 );
}

// MaterialCutoutColor's share at a pixel, from its DiffuseMap alpha.
float GetMaterialCutout( float baseAlpha )
{
    return saturate( baseAlpha * MaterialCutoutColor.w );
}

// The normal map's tangent-space normal: its xy biased by 0.002 and scaled
// to -1..1, z rebuilt from them.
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

// The gloss: SpecularMap.a, or SkinGlowSpecularAlpha where it reaches SkinGlowThreshold.
float GetMaterialGloss( float specularAlpha )
{
    return specularAlpha >= SkinGlowThreshold ? SkinGlowSpecularAlpha : specularAlpha;
}

// The glow: how far SpecularMap.a is above SkinGlowThreshold, toward 1.
float GetMaterialGlow( float specularAlpha )
{
    return saturate( ( specularAlpha - SkinGlowThreshold ) / max( 1.0 - SkinGlowThreshold, 0.001 ) );
}

#endif // AVATAR_MATERIAL_FXH
