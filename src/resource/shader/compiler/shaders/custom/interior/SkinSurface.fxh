// Not in Carbon: the material inputs and surface computations the two shipped
// single-pass skins share beyond AvatarCutoutGlow.fxh,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double
// and ..._single, for their V5 space entries: the wrinkles, and their
// MaterialSpecularFactors, whose annotations differ from the linear BRDF's.
// Each effect's own surface header (SkinDoubleSurface.fxh,
// SkinSingleSurface.fxh) includes this one and adds its lookup map, its own
// inputs, its surface and its per-light response.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effect's interface, as it requires; the
// output is checked against the shipped effect.
// The annotations' UI strings come from the shipped container's interface, as the parameter names do.

#ifndef SKIN_SURFACE_FXH
#define SKIN_SURFACE_FXH

#include "AvatarCutoutGlow.fxh"

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float4 MaterialSpecularFactors < string Component2 = "Skin Specular strength"; string Component3 = "Specular alpha Gamma (do nothing = 0.0)"; string Group = "Material"; string SasUiDescription = "( unused, Specular strength, Specular Alpha Gamma, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 0.0, 0.0, 0.0 );
float4 WrinkleDarkeningFactor < string Component1 = "Wrinklemap alpha darkening"; string Component2 = "Correctionmap alpha darkening"; string Component3 = "-"; string Component4 = "-"; string Group = "Portrait Shader"; string SasUiDescription = "The wrinkle darkening factors"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 1.0, 0.0, 0.0 );
float4 WrinkleNormalStrength1 < string Group = "Portrait Shader"; bool SasUiVisible = true; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 WrinkleNormalStrength2 < string Group = "Portrait Shader"; bool SasUiVisible = true; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 WrinkleNormalStrength3 < string Group = "Portrait Shader"; bool SasUiVisible = true; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 WrinkleParams < string Component1 = "Normal Wrinklemap multiplier"; string Component2 = "Normal Correctionmap multiplier"; string Component3 = "-"; string Component4 = "-"; string Group = "Portrait Shader"; string SasUiDescription = "( WrinkleMap, CorrectionMap, -, - )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 1.0, 0.0, 0.0 );

Texture2D WrinkleNormalMap <bool SasUiVisible = true;>;
Texture2D WrinkleNormalCorrectionMap <bool SasUiVisible = true;>;
Texture2D WrinkleDiffuseMap <bool SasUiVisible = true;>;
Texture2D WrinkleZoneMap <bool SasUiVisible = true;>;

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// What the wrinkle maps give a pixel, at the texture coordinate TransformUV0
// left alone: how much wrinkle (the three zone masks against their
// strengths), the bend it adds to the normal map's xy, and each wrinkle
// normal map's alpha, which darkens the albedo.
struct SkinWrinkles
{
    float2 rawUV;
    float amount;
    float2 normalOffset;
    float normalAlpha;
    float correctionAlpha;
};

SkinWrinkles GetSkinWrinkles( float2 uv )
{
    SkinWrinkles wrinkles;
    wrinkles.rawUV = ( uv - TransformUV0.xy ) / ( TransformUV0.zw - TransformUV0.xy );

    float4 creaseNormal = WrinkleNormalMap.Sample( GlowMapSampler, wrinkles.rawUV );
    float4 creaseFix = WrinkleNormalCorrectionMap.Sample( GlowMapSampler, wrinkles.rawUV );
    float creaseU = wrinkles.rawUV.x / 3.0;
    float4 creaseZoneA = WrinkleZoneMap.Sample( GlowMapSampler, float2( creaseU, wrinkles.rawUV.y ) );
    float4 creaseZoneB = WrinkleZoneMap.Sample( GlowMapSampler, float2( creaseU + 1.0 / 3.0, wrinkles.rawUV.y ) );
    float4 creaseZoneC = WrinkleZoneMap.Sample( GlowMapSampler, float2( creaseU + 2.0 / 3.0, wrinkles.rawUV.y ) );

    wrinkles.amount = saturate( dot( creaseZoneA, WrinkleNormalStrength1 ) + dot( creaseZoneB, WrinkleNormalStrength2 ) + dot( creaseZoneC, WrinkleNormalStrength3 ) );
    float2 bend = ( creaseNormal.xy - 0.5 ) * wrinkles.amount * WrinkleParams.x + ( creaseFix.xy - 0.5 ) * wrinkles.amount * WrinkleParams.y;
    wrinkles.normalOffset = bend * 2.0;
    wrinkles.normalAlpha = creaseNormal.a;
    wrinkles.correctionAlpha = creaseFix.a;
    return wrinkles;
}

// The tangent-space normal: the normal map's decoded normal, the wrinkle bend
// added to its xy, then xy flattened by the cutout.
// z comes from the unbent xy, so the bend never changes it.
//
// Quirk (shipped res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double
// and ..._single; Carbon known defect CE-284): where the unbent xy reaches
// length 1, z is 0, and where the cutout is 1 (or the bend cancels xy) xy is 0
// too, so this normalizes a zero vector and the normal, and every normal built
// from it, is NaN. The shipped stages write a finite colour there only because
// D3D11's saturate takes NaN to 0 in their light terms and their skin specular
// compares fail; a backend that does not may write NaN. In the V5
// entries the NaN normal also reaches the environment-map lookup direction and
// the SH of the ambient, which the interior stages never fed with it, and the
// normal the Depth technique writes.
float3 GetSkinTangentNormal( float2 normalMap, SkinWrinkles wrinkles, float cutout )
{
    float3 decoded = DecodeAvatarNormal( normalMap, float2( -0.002, -0.002 ) );
    float2 xy = decoded.xy + wrinkles.normalOffset;
    return normalize( float3( xy * ( 1.0 - cutout ), decoded.z ) );
}

// The albedo: DiffuseMap's colour, painted over by MaterialCutoutColor where the
// cutout reaches it, then shaded and darkened by the wrinkles.
float3 GetSkinAlbedo( float3 diffuse, float cutout, SkinWrinkles wrinkles )
{
    float3 albedo = lerp( diffuse, MaterialCutoutColor.rgb, cutout );
    float3 creaseShade = WrinkleDiffuseMap.Sample( GlowMapSampler, wrinkles.rawUV ).rgb;
    albedo = lerp( albedo, 2.0 * creaseShade * albedo, wrinkles.amount );
    float creaseDim = lerp( 1.0, wrinkles.normalAlpha, wrinkles.amount * WrinkleDarkeningFactor.x ) * lerp( 1.0, wrinkles.correctionAlpha, wrinkles.amount * WrinkleDarkeningFactor.y );
    return albedo * creaseDim;
}

#endif // SKIN_SURFACE_FXH
