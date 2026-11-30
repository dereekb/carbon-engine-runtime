// Not in Carbon: the material inputs and surface computations the two shipped
// single-pass skins share,
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double
// and ..._single, for their V5 space entries. Each effect's own surface header
// (SkinDoubleSurface.fxh, SkinSingleSurface.fxh) includes this one and adds its
// lookup map, its own inputs, its surface and its per-light response.
//
// Every material input is declared as the shipped containers list it: names,
// types, defaults, annotations (their per-parameter tables) and sampler names.

#ifndef SKIN_SURFACE_FXH
#define SKIN_SURFACE_FXH

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float4 TransformUV0 < string SasUiDescription = "Transformation data of UV set #0"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 1.0, 1.0 );
float4 MaterialCutoutColor < string Group = "Material"; string SasUiDescription = "The diffuse alpha fade out color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 MaterialSpecularFactors < string Component2 = "Skin Specular strength"; string Component3 = "Specular alpha Gamma (do nothing = 0.0)"; string Group = "Material"; string SasUiDescription = "( unused, Specular strength, Specular Alpha Gamma, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 0.0, 0.0, 0.0 );
float4 WrinkleDarkeningFactor < string Component1 = "Wrinklemap alpha darkening"; string Component2 = "Correctionmap alpha darkening"; string Component3 = "-"; string Component4 = "-"; string Group = "Portrait Shader"; string SasUiDescription = "The wrinkle darkening factors"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 1.0, 0.0, 0.0 );
float4 WrinkleNormalStrength1 < string Group = "Portrait Shader"; bool SasUiVisible = true; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 WrinkleNormalStrength2 < string Group = "Portrait Shader"; bool SasUiVisible = true; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 WrinkleNormalStrength3 < string Group = "Portrait Shader"; bool SasUiVisible = true; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 WrinkleParams < string Component1 = "Normal Wrinklemap multiplier"; string Component2 = "Normal Correctionmap multiplier"; string Component3 = "-"; string Component4 = "-"; string Group = "Portrait Shader"; string SasUiDescription = "( WrinkleMap, CorrectionMap, -, - )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 1.0, 0.0, 0.0 );
float CutMaskInfluence < string Group = "Cutmask"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.0;
float SkinGlowThreshold < string Group = "SkinGlow"; string SasUiDescription = "Gloss map over this value becomes skin glow"; bool SasUiVisible = true; > = 2.0;
float SkinGlowSpecularAlpha < string Group = "SkinGlow"; string SasUiDescription = "This is the glossiness value for glowing areas."; bool SasUiVisible = true; > = 0.0;
float4 SkinGlowColor < string Group = "SkinGlow"; string SasUiDescription = "Skin Glow color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialSpecularColor < string Group = "Material"; string SasUiDescription = "The specular color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float DecalClip < string Group = "DecalClip"; string SasUiDescription = "Decal clipping = 1.0, Opaque clipping = 0.0"; bool SasUiVisible = true; > = 0.0;

Texture2D NormalMap <bool SasUiVisible = true;>;
Texture2D WrinkleNormalMap <bool SasUiVisible = true;>;
Texture2D WrinkleNormalCorrectionMap <bool SasUiVisible = true;>;
Texture2D WrinkleDiffuseMap <bool SasUiVisible = true;>;
Texture2D WrinkleZoneMap <bool SasUiVisible = true;>;
Texture2D SpecularMap <bool SasUiVisible = true; bool Tr2sRGB = true;>;
Texture2D DiffuseMap <bool SasUiVisible = true; bool Tr2sRGB = true;>;
Texture2D CutMaskMap <bool SasUiVisible = true;>;

// The shipped containers' three samplers for these maps, with their names and
// states: GlowMapSampler (static) for most maps, DiffuseMapSampler (dynamic,
// the same states) for DiffuseMap, and DiffuseScatterSampler (static, clamped,
// no mips) for the effect's lookup map.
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

// MaterialCutoutColor's share at a pixel, from its DiffuseMap alpha.
float GetSkinCutout( float baseAlpha )
{
    return saturate( baseAlpha * MaterialCutoutColor.w );
}

// The tangent-space normal: the normal map's xy (biased by 0.002) with its z
// rebuilt, the wrinkle bend added to xy, then xy flattened by the cutout.
// z comes from the unbent xy, so the bend never changes it.
//
// Quirk (shipped res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double
// and ..._single; Carbon known defect CE-284): where the unbent xy reaches
// length 1, z is 0, and where the cutout is 1 (or the bend cancels xy) xy is 0
// too, so this normalizes a zero vector and the normal, and every normal built
// from it, is NaN. The shipped stages write a finite colour there only because
// D3D11's saturate takes NaN to 0 in their light terms (and, in the single, its
// specular compare fails); a backend that does not may write NaN. In the V5
// entries the NaN normal also reaches the environment-map lookup direction and
// the SH of the ambient, which the interior stages never fed with it, and the
// normal the Depth technique writes.
float3 GetSkinTangentNormal( float2 normalMap, SkinWrinkles wrinkles, float cutout )
{
    float2 xy = ( normalMap - 0.002 ) * 2.0 - 1.0;
    float z = sqrt( max( 1.0 - dot( xy, xy ), 0.0 ) );
    xy += wrinkles.normalOffset;
    return normalize( float3( xy * ( 1.0 - cutout ), z ) );
}

// The world normal before normalizing: the tangent normal over the
// interpolated frame, x mirrored by cullDirection.
float3 GetSkinBumpedNormal( float3 texNormal, float3 normal, float3 tangent, float3 binormal, float cullDirection )
{
    return ( -texNormal.x * cullDirection ) * normalize( tangent ) + texNormal.y * normalize( binormal ) + texNormal.z * normalize( normal );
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

// The gloss: SpecularMap.a, or SkinGlowSpecularAlpha where it reaches SkinGlowThreshold.
float GetSkinGloss( float specularAlpha )
{
    return specularAlpha >= SkinGlowThreshold ? SkinGlowSpecularAlpha : specularAlpha;
}

// The glow: how far SpecularMap.a is above SkinGlowThreshold, toward 1.
float GetSkinGlow( float specularAlpha )
{
    return saturate( ( specularAlpha - SkinGlowThreshold ) / max( 1.0 - SkinGlowThreshold, 0.001 ) );
}

#endif // SKIN_SURFACE_FXH
