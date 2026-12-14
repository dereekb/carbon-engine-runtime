// Not in Carbon: the material, surface, per-light response and cube reflection
// of the linear avatar BRDF, shipped as
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdflinear
// (technique Main; all three tiers share its bytecode), for its V5 space entry,
// skinnedavatarbrdflinear.fx, which owns the lights, the ambient and the output.
//
// Written independently, not from CCP's source. Parameter names, types, defaults
// and annotations follow the shipped effect's interface, as it requires; the
// output is checked against the shipped effect.
// The annotations' UI strings come from the shipped container's interface, as the parameter names do.
//
// The response: a diffuse read from ColorNdotLLookupMap along the signed N.L,
// so light behind the surface still reaches it through the map, and two Blinn-Phong
// lobes, both weighted by FresnelLookupMap; both maps take their row from the
// material's library ID. ClothingReflectionCube adds a reflection with its
// own Fresnel and mip. MaterialCutoutColor paints over the diffuse and takes
// the specular away where DiffuseMap.a reaches it; it leaves the normal alone.
//
// The inputs and computations it shares with the skins are in
// AvatarMaterial.fxh and AvatarCutoutGlow.fxh. Its own inputs are declared as the shipped container
// lists them: names, types, defaults, annotations (its per-parameter table)
// and sampler names and states.

#ifndef AVATARLINEARSURFACE_FXH
#define AVATARLINEARSURFACE_FXH

#include "AvatarCutoutGlow.fxh"

// --------------------------------------------------------------------------------------------------
// material
// --------------------------------------------------------------------------------------------------
float4 MaterialDiffuseColor < string Group = "Material"; string SasUiDescription = "The material diffuse color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );
float4 MaterialSpecularCurve < string Component1 = "Secondary Highlight Specular Power"; string Component2 = "Primary Highlight Specular Power"; string Component3 = "Secondary Highlight intensity"; string Component4 = "Specular power for black"; string Group = "Material"; string SasUiDescription = "( Secondary Highlight Specular Power, Primary Highlight Specular Power, Secondary Highlight intensity, Specular Power Gamma )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 50.0, 0.0, 0.0 );
float4 MaterialSpecularFactors < string Component1 = "Additive specular"; string Component2 = "Multiplied specular"; string Component3 = "Specular alpha Gamma (do nothing = 0.0)"; string Group = "Material"; string SasUiDescription = "( Add factor, Mult factor, Specular Alpha Gamma, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 1.0, 0.0, 0.0, 0.0 );
float4 MaterialLibraryID < string Component1 = "ID"; string Group = "Material"; string SasUiDescription = "( ID from Material Library, unused, unused, unused )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 MaterialCubeReflection < string Component1 = "Cube Reflection Intensity"; string Component2 = "Cube Reflection Fresnel Power"; string Component3 = "Gamma (do nothing = 1.0)"; string Group = "Material"; string SasUiDescription = "( -, Use specmap, Mipmap bias, - )"; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 1.0, 0.0 );
float4 MaterialCubeReflectionControl < string Component1 = "Use specmap"; string Component2 = "Mipmap bias"; string Component3 = "Specalpha mipmap bias scale"; string Group = "Material"; string SasUiDescription = ""; bool SasUiVisible = true; string UIWidget = "VectorMixed"; > = float4( 0.0, 0.0, 0.0, 0.0 );
float4 MaterialCubeReflectionColor < string Group = "Material"; string SasUiDescription = "The cube reflection color"; bool SasUiVisible = true; bool Tr2sRGB = true; string UIWidget = "Color"; > = float4( 1.0, 1.0, 1.0, 1.0 );

TextureCube ClothingReflectionCube <bool Tr2sRGB = true;>;
Texture2D FresnelLookupMap <bool SasUiVisible = true;>;
Texture2D ColorNdotLLookupMap <bool SasUiVisible = true;>;

SamplerState ClothingReflectionCubeSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Clamp;
    AddressV = Clamp;
    AddressW = Clamp;
};

// --------------------------------------------------------------------------------------------------
// surface
// --------------------------------------------------------------------------------------------------

// What one light and the reflection need of a pixel.
struct AvatarLinearSurface
{
    // The interpolated direction to the eye, not renormalized, so of length 1 or less.
    float3 view;
    // The shading normal.
    float3 normal;
    // view . normal, signed.
    float NdotV;
    // The row both lookup maps are read at, from MaterialLibraryID.
    float lookupRow;
    // The albedo: DiffuseMap painted over by the cutout colour, times MaterialDiffuseColor.
    float3 albedo;
    // The diffuse weight: the albedo times FresnelLookupMap's blue.
    float3 diffuseColor;
    // SpecularMap less the cutout; the specular colour and the reflection mask start from it.
    float3 specularMap;
    // The specular colour: that times MaterialSpecularColor.
    float3 specularColor;
    // The lobes' weight: FresnelLookupMap's red times the additive factor, plus its green times the
    // multiplied factor, tinted by the albedo before MaterialDiffuseColor.
    float3 specularWeight;
    // The gloss raised to MaterialSpecularFactors.z + 1; the exponents and the reflection's mip follow it.
    float gloss;
    // The primary and secondary lobes' exponents.
    float primaryPower;
    float secondaryPower;
    // The glow, from SpecularMap.a against SkinGlowThreshold.
    float glow;
    // DiffuseMap.a, which the clip reads.
    float baseAlpha;
};

// The surface at a pixel. texCoord holds the two transformed texture
// coordinates, eyeOffset the eye minus the position and its length.
AvatarLinearSurface GetAvatarLinearSurface( float4 texCoord, float3 normal, float3 tangent, float3 binormal, float4 eyeOffset, float cullDirection )
{
    AvatarLinearSurface surface;

    surface.view = eyeOffset.xyz / eyeOffset.w;
    float3 texNormal = DecodeAvatarNormal( NormalMap.Sample( GlowMapSampler, texCoord.xy ).xy, float2( -0.002, -0.002 ) );
    surface.normal = normalize( GetBumpedNormal( texNormal, normal, tangent, binormal, cullDirection ) );
    surface.NdotV = dot( surface.view, surface.normal );

    surface.lookupRow = MaterialLibraryID.x * 0.03125 + 0.015625;
    float3 fresnel = FresnelLookupMap.Sample( DiffuseScatterSampler, float2( abs( surface.NdotV ), surface.lookupRow ) ).rgb;

    float4 diffuse = DiffuseMap.Sample( DiffuseMapSampler, texCoord.xy );
    surface.baseAlpha = diffuse.a;
    float cutout = GetMaterialCutout( diffuse.a );
    float3 base = lerp( diffuse.rgb, MaterialCutoutColor.rgb, cutout );
    surface.albedo = base * MaterialDiffuseColor.rgb;

    float4 specularMap = SpecularMap.Sample( GlowMapSampler, texCoord.xy );
    surface.specularMap = ( 1.0 - cutout ) * specularMap.rgb;
    surface.specularColor = surface.specularMap * MaterialSpecularColor.rgb;
    surface.gloss = pow( GetMaterialGloss( specularMap.a ), MaterialSpecularFactors.z + 1.0 );
    float blackPower = MaterialSpecularCurve.w + 1.0;
    surface.primaryPower = lerp( blackPower, MaterialSpecularCurve.y, surface.gloss );
    surface.secondaryPower = lerp( blackPower, MaterialSpecularCurve.x, surface.gloss );

    surface.diffuseColor = surface.albedo * fresnel.b;
    surface.specularWeight = fresnel.r * MaterialSpecularFactors.x + base * fresnel.g * MaterialSpecularFactors.y;
    surface.glow = GetMaterialGlow( specularMap.a );
    return surface;
}

// The light a surface returns toward the eye from one light, given the unit
// vector toward that light and the radiance arriving from it. The diffuse
// reads ColorNdotLLookupMap at the signed N.L, so a light behind the surface
// still lights it through the map's lower half; the lobes take only light in
// front.
float3 GetAvatarLinearLight( AvatarLinearSurface surface, float3 lightDirection, float3 lightColor )
{
    float NdotL = dot( surface.normal, lightDirection );
    float3 ramp = ColorNdotLLookupMap.SampleGrad( DiffuseScatterSampler, float2( NdotL * 0.5 + 0.5, surface.lookupRow ), float2( 0.0, 0.0 ), float2( 0.0, 0.0 ) ).rgb;
    float3 diffuse = surface.diffuseColor * ramp;

    float NdotH = max( saturate( dot( surface.normal, normalize( surface.view + lightDirection ) ) ), 0.00001 );
    float lobes = ( MaterialSpecularCurve.z * pow( NdotH, surface.secondaryPower ) + pow( NdotH, surface.primaryPower ) ) * saturate( NdotL );
    float3 specular = surface.specularWeight * lobes * surface.specularColor;

    return diffuse * lightColor + specular * lightColor;
}

// ClothingReflectionCube along the view mirrored about the normal, at a mip
// that rises as the gloss falls, raised to MaterialCubeReflection.z, weighted
// by its own Fresnel and colour, and masked by the specular map as far as
// MaterialCubeReflectionControl.x asks. It reads no light. The caller adds it
// only where MaterialCubeReflection.x is above 0.
float3 GetAvatarLinearReflection( AvatarLinearSurface surface )
{
    float3 direction = reflect( -normalize( surface.view ), surface.normal );
    float mip = trunc( MaterialCubeReflectionControl.z * ( 1.0 - surface.gloss ) + MaterialCubeReflectionControl.y );
    float3 reflection = pow( ClothingReflectionCube.SampleLevel( ClothingReflectionCubeSampler, direction, mip ).rgb, MaterialCubeReflection.z );
    float fresnel = pow( 1.0 - saturate( surface.NdotV ), MaterialCubeReflection.y ) * MaterialCubeReflection.x;
    float3 mask = lerp( float3( 1.0, 1.0, 1.0 ), surface.specularMap, MaterialCubeReflectionControl.x );
    return mask * reflection * ( fresnel * MaterialCubeReflectionColor.rgb );
}

#endif // AVATARLINEARSURFACE_FXH
