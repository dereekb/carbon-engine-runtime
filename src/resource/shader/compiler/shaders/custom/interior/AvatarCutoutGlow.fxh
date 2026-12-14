// Not in Carbon: the cutout, cut-mask and glow inputs and computations the V5
// space versions of the shipped avatar effects under
// res:/graphics/effect.dx11/managed/interior/avatar/ share beyond
// AvatarMaterial.fxh: skinnedavatarbrdfsinglepassskin_double,
// skinnedavatarbrdfsinglepassskin_single, skinnedavatarbrdflinear and
// skinnedavatarbrdf, which declare them alike, with MaterialSpecularColor, which eyeshader lacks.
// portraitbasic has none of the others and declares MaterialSpecularColor itself.
//
// Every input here is declared as the shipped containers list it: names, types,
// defaults, annotations (their per-parameter tables) and sampler names.
// The annotations' UI strings come from the shipped container's interface, as the parameter names do.
// The exception is skinnedavatarbrdf, whose container flags MaterialSpecularColor
// not sRGB; it takes it decoded as sRGB (AvatarBrdfSurface.fxh).

#ifndef AVATAR_CUTOUT_GLOW_FXH
#define AVATAR_CUTOUT_GLOW_FXH

#include "AvatarMaterial.fxh"

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float4 MaterialCutoutColor < string Group = "Material"; string SasUiDescription = "The diffuse alpha fade out color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float CutMaskInfluence < string Group = "Cutmask"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.0;
float SkinGlowThreshold < string Group = "SkinGlow"; string SasUiDescription = "Gloss map over this value becomes skin glow"; bool SasUiVisible = true; > = 2.0;
float SkinGlowSpecularAlpha < string Group = "SkinGlow"; string SasUiDescription = "This is the glossiness value for glowing areas."; bool SasUiVisible = true; > = 0.0;
float4 SkinGlowColor < string Group = "SkinGlow"; string SasUiDescription = "Skin Glow color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialSpecularColor < string Group = "Material"; string SasUiDescription = "The specular color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float DecalClip < string Group = "DecalClip"; string SasUiDescription = "Decal clipping = 1.0, Opaque clipping = 0.0"; bool SasUiVisible = true; > = 0.0;

Texture2D CutMaskMap <bool SasUiVisible = true;>;

// The shipped containers' sampler for the effect's lookup maps: static,
// clamped, no mips.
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

// The shipped stages' clip: where it applies, a pixel whose cut-mask alpha is
// below 0.753 is discarded.
void ClipCutMask( float alpha, bool applies )
{
    if( applies && alpha < 0.753 )
    {
        discard;
    }
}

// MaterialCutoutColor's share at a pixel, from its DiffuseMap alpha.
float GetMaterialCutout( float baseAlpha )
{
    return saturate( baseAlpha * MaterialCutoutColor.w );
}

// The gloss: SpecularMap.a, or SkinGlowSpecularAlpha where it reaches SkinGlowThreshold.
float GetMaterialGloss( float specularAlpha )
{
    return specularAlpha >= SkinGlowThreshold ? SkinGlowSpecularAlpha : specularAlpha;
}

// The lit colour with the glow added, in SkinGlowColor.
// Departure from the quad v5 stage, which adds its glow after the fog: here the fog takes a share of the glow.
float3 ApplyMaterialGlow( float3 color, float glow )
{
    return color + SkinGlowColor.rgb * glow;
}

// The glow: how far SpecularMap.a is above SkinGlowThreshold, toward 1.
float GetMaterialGlow( float specularAlpha )
{
    return saturate( ( specularAlpha - SkinGlowThreshold ) / max( 1.0 - SkinGlowThreshold, 0.001 ) );
}

#endif // AVATAR_CUTOUT_GLOW_FXH
