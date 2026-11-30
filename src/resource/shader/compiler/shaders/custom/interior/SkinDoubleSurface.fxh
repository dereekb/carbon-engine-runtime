// Not in Carbon: the material, surface and per-light response of the
// two-material single-pass skin, shipped as
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double
// (technique Main; all three tiers share its bytecode) for its V5 space entry,
// skinnedavatarbrdfsinglepassskin_double.fx, which owns the lights, the
// ambient and the output.
//
// The normal map's alpha weighs the second material in. At 0.5 or below a
// pixel takes the skin response: a Beckmann distribution with a Schlick
// Fresnel at 0.028 over a diffuse that wraps light past the terminator, more
// in red. Above 0.5 it takes two Phong lobes weighted by FresnelLookupMap,
// whose row is the material's library ID. Wrinkle maps bend the normal and
// shade the albedo by three zone masks; MaterialCutoutColor paints over the
// diffuse and flattens the normal where DiffuseMap.a reaches it.
//
// Every material input is declared as the shipped container lists it: names,
// types, defaults, annotations (its per-parameter table) and sampler names.

#ifndef SKINDOUBLESURFACE_FXH
#define SKINDOUBLESURFACE_FXH

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float4 TransformUV0 < string SasUiDescription = "Transformation data of UV set #0"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 1.0, 1.0 );
float4 MaterialSpecularCurve < string Component1 = "Secondary Highlight Specular Power"; string Component2 = "Primary Highlight Specular Power"; string Component3 = "Secondary Highlight intensity"; string Component4 = "Specular power for black"; string Group = "Material"; string SasUiDescription = "( Secondary Highlight Specular Power, Primary Highlight Specular Power, Secondary Highlight intensity, Specular Power Gamma )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 50.0, 0.0, 0.0 );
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
float4 MaterialLibraryID < string Component1 = "ID"; string Group = "Material"; string SasUiDescription = "( ID from Material Library, unused, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float DecalClip < string Group = "DecalClip"; string SasUiDescription = "Decal clipping = 1.0, Opaque clipping = 0.0"; bool SasUiVisible = true; > = 0.0;
float4 Material2SpecularFactors < string Component1 = "Additive Factor"; string Component2 = "Mult Factor"; string Group = "Material2"; string SasUiDescription = "( Add factor, Mult factor, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.5, 1.0, 0.0, 0.0 );
float4 Material2SpecularCurve < string Component1 = "Specular1 Power"; string Component2 = "Specular2 Power"; string Component3 = "Specular1/Specular2 Ratio"; string Group = "Material2"; string SasUiDescription = "( Specular1 Power, Specular2 Power, Specular1/Specular2 ratio, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 5.0, 20.0, 1.0, 0.0 );
float4 Material2SpecularColor < string Group = "Material2"; string SasUiDescription = "The specular color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 Material2LibraryID < string Component1 = "ID"; string Group = "Material2"; string SasUiDescription = "( ID from Material Library, unused, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
// Read by the Shadow technique only, its alpha.
float4 MaterialDiffuseColor < string Group = "Material"; string SasUiDescription = "The material diffuse color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );

Texture2D NormalMap <bool SasUiVisible = true;>;
Texture2D WrinkleNormalMap <bool SasUiVisible = true;>;
Texture2D WrinkleNormalCorrectionMap <bool SasUiVisible = true;>;
Texture2D WrinkleDiffuseMap <bool SasUiVisible = true;>;
Texture2D WrinkleZoneMap <bool SasUiVisible = true;>;
Texture2D SpecularMap <bool SasUiVisible = true; bool Tr2sRGB = true;>;
Texture2D DiffuseMap <bool SasUiVisible = true; bool Tr2sRGB = true;>;
Texture2D FresnelLookupMap <bool SasUiVisible = true;>;
Texture2D CutMaskMap <bool SasUiVisible = true;>;

// The shipped container's three samplers for these maps, with their names and
// states: GlowMapSampler (static) for most maps, DiffuseMapSampler (dynamic,
// the same states) for DiffuseMap, and DiffuseScatterSampler (static, clamped,
// no mips) for FresnelLookupMap.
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
// Quirk (shipped res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double;
// Carbon known defect CE-284): where the unbent xy reaches length 1, z is 0,
// and where the cutout is 1 (or the bend cancels xy) xy is 0 too, so this
// normalizes a zero vector and the normal, and every normal built from it, is
// NaN. The shipped stage writes a finite colour there only because D3D11's
// saturate takes NaN to 0 in its light terms; a backend that does not may
// write NaN. In the V5 entry the NaN normal also reaches the environment-map
// lookup direction and the SH, which the interior stage never fed with it.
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

// What one light needs of a pixel.
struct SkinDoubleSurface
{
    // The albedo, after the cutout colour and the wrinkles.
    float3 albedo;
    // The specular colour: the material's, times SpecularMap, less the cutout.
    float3 specularColor;
    // The shading normal.
    float3 normal;
    // A second normal, the geometric normal counted twice; only the wrap uses it.
    float3 scatterNormal;
    // The interpolated direction to the eye, and it normalized.
    float3 view;
    float3 viewDirection;
    // The second material's weight, the normal map's alpha.
    float material2;
    // The materials' specular factors, curves and the two exponents chosen from them.
    float2 lobeFactors;
    float3 lobeCurve;
    float exponent1;
    float exponent2;
    // How far the diffuse wraps, and its extra reach in red.
    float wrap;
    float wrapRed;
    // FresnelLookupMap's weights of the Phong lobes: one scalar, one tinted by the albedo.
    float fresnel;
    float3 fresnelTint;
    // The glow, from SpecularMap.a against SkinGlowThreshold.
    float glow;
    // DiffuseMap.a, which the clip reads.
    float baseAlpha;
};

// The surface at a pixel. texCoord holds the two transformed texture
// coordinates, eyeOffset the eye minus the position and its length.
SkinDoubleSurface GetSkinDoubleSurface( float4 texCoord, float3 normal, float3 tangent, float3 binormal, float4 eyeOffset, float cullDirection )
{
    SkinDoubleSurface surface;

    float4 normalMap = NormalMap.Sample( GlowMapSampler, texCoord.xy );
    float m = normalMap.a;
    surface.material2 = m;
    surface.lobeFactors = lerp( MaterialSpecularFactors.xy, Material2SpecularFactors.xy, m );
    surface.lobeCurve = lerp( MaterialSpecularCurve.xyz, Material2SpecularCurve.xyz, m );
    float3 materialSpecular = lerp( MaterialSpecularColor.rgb, Material2SpecularColor.rgb, m );
    float materialRow = m < 0.85 ? MaterialLibraryID.x : Material2LibraryID.x;
    surface.view = eyeOffset.xyz / eyeOffset.w;

    SkinWrinkles wrinkles = GetSkinWrinkles( texCoord.xy );
    float4 diffuse = DiffuseMap.Sample( DiffuseMapSampler, texCoord.xy );
    surface.baseAlpha = diffuse.a;
    float cutout = GetSkinCutout( diffuse.a );

    float3 texNormal = GetSkinTangentNormal( normalMap.xy, wrinkles, cutout );
    float3 perturbed = GetSkinBumpedNormal( texNormal, normal, tangent, binormal, cullDirection );
    surface.normal = normalize( perturbed );
    surface.scatterNormal = normalize( perturbed + texNormal.z * normalize( normal ) );

    float2 fresnelLookup = FresnelLookupMap.Sample( DiffuseScatterSampler, float2( abs( dot( surface.view, surface.normal ) ), materialRow * 0.03125 + 0.015625 ) ).xy;

    float3 albedo = lerp( diffuse.rgb, MaterialCutoutColor.rgb, cutout );
    float3 creaseShade = WrinkleDiffuseMap.Sample( GlowMapSampler, wrinkles.rawUV ).rgb;
    albedo = lerp( albedo, 2.0 * creaseShade * albedo, wrinkles.amount );
    float creaseDim = lerp( 1.0, wrinkles.normalAlpha, wrinkles.amount * WrinkleDarkeningFactor.x ) * lerp( 1.0, wrinkles.correctionAlpha, wrinkles.amount * WrinkleDarkeningFactor.y );
    surface.albedo = albedo * creaseDim;

    float4 specularMap = SpecularMap.Sample( GlowMapSampler, texCoord.xy );
    surface.specularColor = materialSpecular * ( ( 1.0 - cutout ) * specularMap.rgb );
    float gloss = specularMap.a >= SkinGlowThreshold ? SkinGlowSpecularAlpha : specularMap.a;
    surface.glow = saturate( ( specularMap.a - SkinGlowThreshold ) / max( 1.0 - SkinGlowThreshold, 0.001 ) );

    if( m < 0.5 )
    {
        surface.exponent1 = 0.75 * ( 1.0 - gloss );
        surface.exponent2 = surface.exponent1;
    }
    else
    {
        surface.exponent1 = lerp( 1.0, surface.lobeCurve.x, gloss );
        surface.exponent2 = lerp( 1.0, surface.lobeCurve.y, gloss );
    }
    surface.wrap = 0.5 * ( 1.0 - m );
    surface.wrapRed = 0.04 * ( 1.0 - m );
    surface.viewDirection = normalize( surface.view );
    surface.fresnel = fresnelLookup.x * surface.lobeFactors.x;
    surface.fresnelTint = surface.lobeFactors.y * surface.albedo * fresnelLookup.y;
    return surface;
}

// The light a surface returns toward the eye from one light, given the unit
// vector toward that light and the radiance arriving from it.
//
// The skin response (second material at 0.5 or below; the exponents above
// pick by "below 0.5", so at exactly 0.5 the skin takes the curve's exponent,
// as shipped) and the Phong one both add to a wrapped diffuse.
float3 GetSkinDoubleLight( SkinDoubleSurface surface, float3 lightDirection, float3 lightColor )
{
    float NdotL = saturate( dot( surface.normal, lightDirection ) );
    float wrapNdotL = dot( surface.scatterNormal, lightDirection );
    float3 scattered = saturate( ( wrapNdotL + float3( surface.wrapRed, 0.0, 0.0 ) ) / float3( 1.0 + surface.wrapRed, 1.0, 1.0 ) );
    float3 diffuse = surface.albedo * lerp( NdotL.xxx, scattered, surface.wrap );

    float3 specular;
    if( surface.material2 <= 0.5 )
    {
        float3 light = normalize( lightDirection );
        float cosLight = dot( surface.normal, light );
        float3 halfway = light + surface.viewDirection;
        float3 H = normalize( halfway );
        float cosHalf = dot( surface.normal, H );
        float tanHalf = tan( acos( cosHalf ) );
        float roughSq = surface.exponent1 * surface.exponent1;
        float cosHalf2 = cosHalf * cosHalf;
        float beckmannTerm = 1.0 / ( roughSq * ( cosHalf2 * cosHalf2 ) ) * exp( -( tanHalf * tanHalf ) / roughSq );
        float f = 1.0 - dot( surface.viewDirection, H );
        float f2 = f * f;
        float f5 = f * ( f2 * f2 );
        float fresnel = ( 1.0 - f5 ) * 0.028 + f5;
        float response = max( beckmannTerm * fresnel / max( dot( halfway, halfway ), 0.2 ), 0.0 ) * cosLight;
        response = cosLight > 0.0 ? response : 0.0;
        specular = surface.specularColor * response * surface.lobeFactors.y;
    }
    else
    {
        float3 H = normalize( surface.view + lightDirection );
        float NdotH = max( saturate( dot( surface.normal, H ) ), 0.00001 );
        float lobeSum = NdotL * ( surface.lobeCurve.z * pow( NdotH, surface.exponent1 ) + pow( NdotH, surface.exponent2 ) );
        specular = surface.specularColor * ( lobeSum * surface.fresnelTint + surface.fresnel * lobeSum );
    }

    return lightColor * specular + diffuse * lightColor;
}

#endif // SKINDOUBLESURFACE_FXH
