// Not in Carbon: the surface of a set, a place at human scale built of static
// boxes and drawn as a space object, for a scene whose local lights cast
// shadows. It computes what the shipped
// res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth
// (SPACE_OBJECT_TRANSPARENCY SOT_OPAQUE, SPACE_OBJECT_PPT_ENABLED SOPPT_DISABLED)
// computes with a set's inputs, and reads the shadow map atlas, which no
// variant of the shipped effect binds: under quadv5 a floor cannot show a
// lamp's shadow.
//
// A set's inputs leave most of quadv5 without effect: its material, paint, dirt
// and pattern masks are black, so the surface is material 1 alone, unpainted
// and clean. What they leave is here: AlbedoMap, NormalMap, RoughnessMap,
// GlowMap, material 1's diffuse, fresnel and gloss, and the glow colour.
// Departure: no material, paint, dirt or pattern masks, no clip sphere, no impacts.
//
// Techniques: Main; Depth, the space depth pass, which writes the shading
// normal; Picking, as the shipped space V5 Picking; Shadow, the sun cascades'
// caster; DynamicLightShadow, the local lights' caster.

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"
#include "SpaceObjectLighting.fxh"
#include "SpaceObjectOutput.fxh"
#include "SpaceObjectShadow.fxh"
#include "../cbuffers/EveSpaceObject.fxh"
#include "../mesh/Tangents.fxh"

EveSpaceSceneDataVS PerFrameVS;
EveSpaceSceneDataPS PerFramePS;

float4 Mtl1DiffuseColor = float4( 1.0, 1.0, 1.0, 1.0 );
float4 Mtl1FresnelColor = float4( 0.04, 0.04, 0.04, 1.0 );
float4 Mtl1Gloss = float4( 0.5, 0.0, 0.0, 0.0 );
float4 GeneralGlowColor = float4( 0.0, 0.0, 0.0, 0.0 );

Texture2D AlbedoMap <bool Tr2sRGB = true;>;
Texture2D NormalMap;
Texture2D RoughnessMap;
Texture2D GlowMap;

SamplerState SetMapSampler
{
    MinFilter = Anisotropic;
    MagFilter = Linear;
    MipFilter = Linear;
    AddressU = Wrap;
    AddressV = Wrap;
    MaxAnisotropy = 16;
};

// --------------------------------------------------------------------------------------------------
// Vertex stages
// --------------------------------------------------------------------------------------------------

struct SetVSInput
{
    float3 position : POSITION;
    float4 packedTangent : TANGENT;
    float2 texCoord : TEXCOORD0;
};

struct SetVSOutput
{
    float4 position : SV_Position;
    float2 texCoord : TEXCOORD0;
    float3 normal : TEXCOORD1;
    float3 tangent : TEXCOORD2;
    float3 bitangent : TEXCOORD3;
    // The way to the eye over its length, and the length.
    float4 eyeOffset : TEXCOORD4;
    float3 worldPosition : TEXCOORD5;
    float4 lastClipPosition : TEXCOORD6;
};

struct SetPositionVSOutput
{
    float4 position : SV_Position;
};

SetVSOutput SetVS( SetVSInput input )
{
    float3 normal;
    float3 tangent;
    float3 bitangent;
    UnpackTangentsLegacy( input.packedTangent, normal, tangent, bitangent );

    float4 world = mul( PerObjectVS.worldTransform, float4( input.position, 1.0 ) );
    float3 toEye = ExtractEyePosFromViewMatrix( PerFrameVS.ViewInverseTransposeMat ) - world.xyz;
    float distance = length( toEye );

    SetVSOutput output;
    output.position = mul( float4( world.xyz, 1.0 ), PerFrameVS.ViewProjectionMat );
    output.texCoord = input.texCoord;
    output.normal = mul( (float3x3)PerObjectVS.worldTransform, normal );
    output.tangent = mul( (float3x3)PerObjectVS.worldTransform, tangent );
    output.bitangent = mul( (float3x3)PerObjectVS.worldTransform, bitangent );
    output.eyeOffset = float4( toEye / distance, distance );
    output.worldPosition = world.xyz;
    float4 last = mul( PerObjectVS.worldTransformLast, float4( input.position, 1.0 ) );
    output.lastClipPosition = mul( float4( last.xyz, 1.0 ), PerFrameVS.ViewProjectionLast );
    return output;
}

SetPositionVSOutput SetPositionVS( SetVSInput input )
{
    float4 world = mul( PerObjectVS.worldTransform, float4( input.position, 1.0 ) );
    SetPositionVSOutput output;
    output.position = mul( float4( world.xyz, 1.0 ), PerFrameVS.ViewProjectionMat );
    return output;
}

// --------------------------------------------------------------------------------------------------
// Surface
// --------------------------------------------------------------------------------------------------

struct SetSurface
{
    float3 albedo;
    float3 fresnel;
    float3 normal;
    float3 meshNormal;
    float3 view;
    float NdotV;
    // The square of the roughness.
    float alpha;
};

float3 GetSetNormal( SetVSOutput input )
{
    // The shipped stage's offset, which puts a flat map's 127 at zero.
    float2 map = ( NormalMap.SampleBias( SetMapSampler, input.texCoord, PerFramePS.MiscData.y ).xy + 0.002 ) * 2.0 - 1.0;
    return normalize( map.x * input.tangent + map.y * input.bitangent + input.normal );
}

SetSurface GetSetSurface( SetVSOutput input )
{
    SetSurface surface;
    surface.albedo = AlbedoMap.SampleBias( SetMapSampler, input.texCoord, PerFramePS.MiscData.y ).rgb * Mtl1DiffuseColor.rgb;
    surface.fresnel = Mtl1FresnelColor.rgb;
    surface.normal = GetSetNormal( input );
    surface.meshNormal = input.normal;
    surface.view = normalize( input.eyeOffset.xyz );
    surface.NdotV = dot( surface.view, surface.normal );
    float roughness = saturate( 1.0 - RoughnessMap.SampleBias( SetMapSampler, input.texCoord, PerFramePS.MiscData.y ).x * Mtl1Gloss.x );
    surface.alpha = roughness * roughness;
    return surface;
}

// The shipped stage's fade of light that comes from under the mesh's own surface, where the normal map turns the normal to it.
float GetSetHorizon( SetSurface surface, float3 direction, float alpha )
{
    return saturate( 10.0 * ( 1.0 - alpha ) * dot( surface.meshNormal, direction ) + 1.0 );
}

// The environment's and the SH fill's light, split by the shipped stage's fit of the environment BRDF.
// The shipped stage adds no AmbientColor.rgb to a hull.
float3 GetSetAmbient( SetSurface surface )
{
    float alpha = surface.alpha;
    float4 fit = ( 1.0 - alpha ) * float4( 1.041667, 0.475, 0.01822917, 0.25 ) + float4( 0.0, 0.0, -0.015625, 0.75 );
    float scale = fit.x * min( exp2( -9.28 * saturate( surface.NdotV ) ), fit.y ) + fit.z;
    float bias = fit.w - scale;
    float3 fresnel = saturate( surface.fresnel * bias + scale );

    float3 reflection = 2.0 * surface.NdotV * surface.normal - surface.view;
    float3 rotated = mul( float4( reflection, 0.0 ), PerFramePS.EnvMapRotationMat ).xyz;
    float mip = ( 1.0 - RoughnessToGloss( alpha ) ) * 7.0;
    float3 specular = EveSpaceSceneEnvMap.SampleLevel( EveSpaceSceneEnvMapSampler, rotated, mip ).rgb * PerFramePS.AmbientColor.a * GetSetHorizon( surface, reflection, alpha );
    specular += EvaluateShLighting( PerObjectPS.shLightingCoefficients, float4( rotated, 0.0 ) ) * ( alpha / ( 5.0 - 4.0 * alpha ) );

    float3 diffuse = GetEnvironmentDiffuse( surface.normal, PerFramePS ) * PerFramePS.AmbientColor.a;
    diffuse += EvaluateShLighting( PerObjectPS.shLightingCoefficients, float4( surface.normal, 1.0 ) ) * ( 1.0 / PI );

    return specular * fresnel + diffuse * surface.albedo * ( 1.0 - fresnel );
}

// One light's share, the sun's or a local light's: the shipped stage's GGX with its fit of the visibility term.
float3 GetSetLight( SetSurface surface, float3 direction, float3 radiance, float alpha )
{
    float3 halfway = normalize( surface.view + direction );
    float LdotH = saturate( dot( direction, halfway ) );
    float NdotH = saturate( dot( surface.normal, halfway ) );
    float NdotL = saturate( dot( surface.normal, direction ) );
    float NdotV = abs( surface.NdotV ) + 1e-5;

    float grazing = 1.0 - LdotH;
    float grazing2 = grazing * grazing;
    float3 fresnel = surface.fresnel + ( 1.0 - surface.fresnel ) * ( grazing2 * grazing2 * grazing );

    float alpha2 = alpha * alpha;
    float spread = NdotH * NdotH * ( alpha2 - 1.0 ) + 1.0;
    float distribution = alpha2 / max( PI * spread * spread, 1e-15 );
    float visibility = 0.5 / ( NdotL * ( NdotV * ( 1.0 - alpha ) + alpha ) + NdotV * ( NdotL * ( 1.0 - alpha ) + alpha ) );

    float3 lit = distribution * visibility * PI * fresnel + surface.albedo * ( 1.0 - fresnel );
    return max( lit * NdotL * radiance * GetSetHorizon( surface, direction, alpha ), 0.0 );
}

// --------------------------------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------------------------------

struct SetOutput
{
    float4 color : SV_Target0;
    float4 velocity : SV_Target1;
};

SetOutput SetMainPS( SetVSOutput input )
{
    float2 vpos = input.position.xy;
    SetSurface surface = GetSetSurface( input );

    float3 color = GetSetAmbient( surface );
    color += GetSetLight( surface, PerFramePS.SunDirection.xyz, PerFramePS.SunDiffuseColor.rgb * GetSunShadow( vpos ), surface.alpha );

    // Departure: a local light that casts is shadowed from the shadow map atlas.
    ShadowData shadowData = GetShadowData( vpos, PerFramePS );
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE ); node != 0; node = LightIndexBuffer[node + 1] )
    {
        ComputedDynamicLight light;
        if( GetQuadV5DynamicLight( shadowData, LightIndexBuffer[node], input.worldPosition, PerFramePS, light ) )
        {
            color += GetSetLight( surface, light.lightDirection, light.lightColor, min( surface.alpha + light.roughnessIncrease, 1.0 ) );
        }
    }

    float fog = GetFogFactor( input.eyeOffset.w, PerFramePS );
    color = ApplyFog( color * GetAmbientOcclusion( vpos ), fog, PerFramePS );
    float glow = pow( GlowMap.SampleBias( SetMapSampler, input.texCoord, PerFramePS.MiscData.y ).x, 2.4 );
    color += ApplyFog( GeneralGlowColor.rgb, fog, PerFramePS ) * ( PerObjectPS.shipData.y * glow );

    SetOutput output;
    output.color = float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ), 1.0 );
    output.velocity = float4( GetVelocity( vpos, input.lastClipPosition, PerFramePS ), 0.0, 1.0 );
    return output;
}

// --------------------------------------------------------------------------------------------------
// Depth, Picking and the casters
// --------------------------------------------------------------------------------------------------

float4 SetDepthPS( SetVSOutput input ) : SV_Target0
{
    return float4( GetSetNormal( input ) * 0.5 + 0.5, 1.0 );
}

// Set per batch by the picking walk, as SkinPicking.fxh says.
float objectId;
float areaId;

// The shipped space V5 Picking's bytes (SkinPicking.fxh).
float4 SetPickingPS( SetPositionVSOutput input ) : SV_Target0
{
    float2 ids = float2( objectId, areaId ) + 1.0;
    float2 high = floor( ids / 256.0 );
    float2 low = fmod( ids, 256.0 );
    return float4( high.x, low.x, high.y, low.y ) / 255.0;
}

float4 SetCasterPS( SetPositionVSOutput input ) : SV_Target0
{
    return float4( 0.0, 0.0, 0.0, 0.0 );
}

// --------------------------------------------------------------------------------------------------
// techniques
// --------------------------------------------------------------------------------------------------
technique Main
{
    pass P0
    {
        VertexShader = compile vs_5_0 SetVS();
        PixelShader = compile ps_5_0 SetMainPS();
    }
}

technique Depth
{
    pass P0
    {
        VertexShader = compile vs_5_0 SetVS();
        PixelShader = compile ps_5_0 SetDepthPS();
    }
}

technique Picking
{
    pass P0
    {
        VertexShader = compile vs_5_0 SetPositionVS();
        PixelShader = compile ps_5_0 SetPickingPS();
    }
}

// The quad v5 Shadow pass's states.
technique Shadow
{
    pass P0
    {
        CullMode = CW;
        ColorWriteEnable = 0;
        DepthBias = 1.0;
        SlopeScaleDepthBias = 1.0;
        VertexShader = compile vs_5_0 SetPositionVS();
        PixelShader = compile ps_5_0 SetCasterPS();
    }
}

// The local lights' caster, into the reversed-depth shadow map atlas.
technique DynamicLightShadow
{
    pass P0
    {
        CullMode = CW;
        ColorWriteEnable = 0;
        DepthBias = -1.0;
        SlopeScaleDepthBias = -1.0;
        VertexShader = compile vs_5_0 SetPositionVS();
        PixelShader = compile ps_5_0 SetCasterPS();
    }
}
