// Not in Carbon: the material and surface of the plain avatar hair, shipped as
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair (its
// sm_hi and sm_depth tiers share their bytecode, and sm_lo differs only by the
// interior cube shadows) for its V5 space entry, skinnedavatarhair.fx, which fetches the normal
// map and owns the lights, the ambient and the output; the response to one
// light is AvatarHairResponse.fxh, which the detailed hair shares.
//
// The strand runs along the interpolated binormal, made perpendicular to the
// bumped normal. MaterialCutoutColor paints over the albedo and takes the
// specular away where DiffuseMap.a reaches it; it leaves the normal alone. Each
// frame vector is normalized only where its squared length is above 0.0001, as
// the shipped stage does. The head darkening dims what is near the head's
// centre in object space.
//
// The inputs it shares with the other avatar effects are in AvatarMaterial.fxh,
// whose every declaration the shipped container lists. Its own inputs are
// declared as that container lists them: names, types, defaults, annotations
// and sampler names and states. NormalizeAvatarHairFrame,
// GetAvatarHairBumpedNormal and GetAvatarHairDarkening are the detailed hair's
// (AvatarHairDetailedSurface.fxh), written out again here because that header
// also declares TangentMap, TangentMapParameters, TangentSampler and
// DecalClip, which this container lacks.
//
// Colour space (avatar shaders plan, Q4): this family decodes its maps and
// colour constants as sRGB and lights in linear. The shipped container flags
// none of its inputs sRGB; the five the detailed hair's flags carry Tr2sRGB here.
// Two are declared in AvatarMaterial.fxh, which flags them alike:
// Departure: DiffuseMap and SpecularMap (AvatarMaterial.fxh) decoded as sRGB, which the shipped container does not flag.

#ifndef AVATAR_HAIR_PLAIN_SURFACE_FXH
#define AVATAR_HAIR_PLAIN_SURFACE_FXH

#include "../../carbon/include/Carbon/Math.fxh"
#include "AvatarMaterial.fxh"
#include "AvatarHairResponse.fxh"

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
// Departure: decoded as sRGB (Tr2sRGB), which the shipped container does not flag or annotate.
float4 MaterialDiffuseColor < string Group = "Material"; string SasUiDescription = "The material diffuse color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialCutoutColor < string Group = "Material"; string SasUiDescription = "The diffuse alpha fade out color"; bool SasUiVisible = true; string UIWidget = "Color"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float HairDiffuseBias < string Group = "Hair"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.125;
// x the ambient's scale, z the fake translucency; y and w are not read.
float4 HairParameters < string Component1 = "Ambient scale"; string Component2 = "Enlighten scale"; string Component3 = "Fake translucency"; string Component4 = "-"; string Group = "Hair"; string SasUiDescription = "( Ambient scale, Enlighten scale, Fake translucency, 0 )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.25, 1.0, 0.0, 0.0 );
float4 HairSpecularFactors1 < string Component1 = "Specular1 Additive Strength"; string Component2 = "Specular1 Shift"; string Component3 = "Specular1 Power"; string Component4 = "Specular1 Multiplied Strength"; string Group = "Hair"; string SasUiDescription = "( Specular1 Strength Additive, Specular1 Shift, Specular1 Power, Specular1 Strength Modulation )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 0.5, 70.0, 1.0 );
// Departure: decoded as sRGB (Tr2sRGB), which the shipped container does not flag or annotate.
float4 HairSpecularColor1 < string Group = "Hair"; string SasUiDescription = "The first specular color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 HairSpecularFactors2 < string Component1 = "Specular2 Additive Strength"; string Component2 = "Specular2 Shift"; string Component3 = "Specular2 Power"; string Component4 = "Specular2 Multiplied Strength"; string Group = "Hair"; string SasUiDescription = "( Specular2 Strength Additive, Specular2 Shift, Specular2 Power, Specular2 Strength Modulation )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.5, 0.01, 100.0, 1.0 );
// Departure: decoded as sRGB (Tr2sRGB), which the shipped container does not flag or annotate.
float4 HairSpecularColor2 < string Group = "Hair"; string SasUiDescription = "The second specular color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
// The Shadow stage's.
float CutMaskInfluence < string Group = "Cutmask"; string SasUiDescription = ""; bool SasUiVisible = true; > = 0.0;

Texture2D CutMaskMap <bool SasUiVisible = true;>;

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// A frame vector divided by its length where its squared length is above
// 0.0001, else as it is.
float3 NormalizeAvatarHairFrame( float3 v )
{
    float lengthSquared = dot( v, v );
    return lengthSquared > 0.0001 ? v / sqrt( lengthSquared ) : v;
}

// The bumped normal: the normal map's normal, its xy biased by ( 0.0175, 0.01 ),
// over the interpolated frame, x mirrored by cullDirection. The shading normal
// is this normalized.
float3 GetAvatarHairBumpedNormal( float2 normalMap, float3 normal, float3 tangent, float3 binormal, float cullDirection )
{
    float3 texNormal = DecodeAvatarNormal( normalMap, float2( 0.0175, 0.01 ) );
    return NormalizeAvatarHairFrame( ( -texNormal.x * cullDirection ) * NormalizeAvatarHairFrame( tangent ) + texNormal.y * NormalizeAvatarHairFrame( binormal ) + texNormal.z * NormalizeAvatarHairFrame( normal ) );
}

// The surface at a pixel. texCoord is the transformed texture coordinate,
// normalMap the normal map's two channels the effect reads, eyeOffset the eye
// minus the position; alpha receives DiffuseMap.a, which Main clips on.
AvatarHairSurface GetAvatarHairPlainSurface( float2 texCoord, float2 normalMap, float3 normal, float3 tangent, float3 binormal, float3 eyeOffset, float cullDirection, out float alpha )
{
    AvatarHairSurface surface;

    // The strand: the interpolated binormal made perpendicular to the bumped normal.
    float3 bumpedNormal = GetAvatarHairBumpedNormal( normalMap, normal, tangent, binormal, cullDirection );
    float3 across = normalize( cross( normalize( binormal ), bumpedNormal ) );
    surface.strand = normalize( cross( bumpedNormal, across ) );
    surface.normal = normalize( bumpedNormal );
    surface.view = normalize( eyeOffset );

    float4 diffuse = DiffuseMap.Sample( DiffuseMapSampler, texCoord );
    alpha = diffuse.a;
    float cutout = saturate( diffuse.a * MaterialCutoutColor.a );
    surface.albedo = lerp( diffuse.rgb, MaterialCutoutColor.rgb, cutout ) * MaterialDiffuseColor.rgb;
    surface.diffuseWeight = 1.0 - HairDiffuseBias;
    surface.translucency = HairParameters.z;

    float4 specularMap = SpecularMap.Sample( GlowMapSampler, texCoord );
    surface.specularMask = ( 1.0 - cutout ) * specularMap.rgb * ( diffuse.a * diffuse.a );

    // The lobes' powers rise from 1 to HairSpecularFactors.z with SpecularMap.a;
    // their shifts follow the specular mask's red raised to 10, the first
    // lobe's one way along the strand, the second's the other; the first
    // lobe's tint lifts the albedo a tenth toward white.
    float red = pow( surface.specularMask.r, 10.0 );
    surface.shift1 = HairSpecularFactors1.y * ( 0.15 * red + 0.1 );
    surface.power1 = 1.0 + specularMap.a * ( HairSpecularFactors1.z - 1.0 );
    surface.tint1 = ( ( 1.0 - surface.albedo ) * 0.1 + surface.albedo ) * HairSpecularFactors1.w + HairSpecularFactors1.x;
    surface.tint1 *= HairSpecularColor1.rgb;
    surface.shift2 = HairSpecularFactors2.y * ( -0.1 * red - 0.2 );
    surface.power2 = 1.0 + specularMap.a * ( HairSpecularFactors2.z - 1.0 );
    surface.tint2 = ( surface.albedo * HairSpecularFactors2.w + HairSpecularFactors2.x ) * HairSpecularColor2.rgb;
    return surface;
}

// The head darkening: what is lit is dimmed to a fifth at the head's centre,
// 1.6 units up in object space, and left whole from 0.14 units away. The whole
// lit colour is multiplied by it.
float GetAvatarHairDarkening( float3 objectPosition )
{
    float distance = length( objectPosition - float3( 0.0, 1.6, 0.0 ) ) * 0.625;
    float outside = pow( min( distance * distance * 130.0, 1.0 ), 1.5 );
    return outside + 0.2 * ( 1.0 - outside );
}

// Main's clip: it keeps DiffuseMap.a 0.5 and above.
void ClipAvatarHairPlain( float alpha )
{
    if( alpha < 0.5 )
    {
        discard;
    }
}

#endif // AVATAR_HAIR_PLAIN_SURFACE_FXH
