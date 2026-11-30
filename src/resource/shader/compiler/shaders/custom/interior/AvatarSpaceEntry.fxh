// Not in Carbon: what the V5 space entries of the shipped avatar effects under
// res:/graphics/effect.dx11/managed/interior/avatar/ (the single-pass skins, the
// linear BRDF and portrait basic) take alike from the space scene: the ambient, and the
// output a space object writes, as the shipped quad v5 Main stage
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth)
// writes it.
//
// The including effect declares, before it includes this file,
// EveSpaceSceneDataPS PerFramePS and the per-object PerObjectPS, which holds
// float4 ShLighting[7].

#ifndef AVATAR_SPACE_ENTRY_FXH
#define AVATAR_SPACE_ENTRY_FXH

// Ambient light as cppctamber ruled (avatar shaders plan, Ambient):
// AmbientColor plus the environment map (weighted by AmbientColor.a) plus the
// SH, each looked up with the shading normal. The last two are the quad v5
// stage's diffuse ambient; AmbientColor.rgb it does not read. The caller
// multiplies it by what its shipped stage multiplies its ambient by.
// Departure: ambient from V5, in place of the interior scene's ambient colour raised to 2.2.
float3 GetAvatarSpaceAmbient( float3 normal )
{
    return PerFramePS.AmbientColor.rgb + GetEnvironmentDiffuse( normal, PerFramePS ) * PerFramePS.AmbientColor.a + EvaluateShLighting( PerObjectPS.ShLighting, float4( normal, 1.0 ) ) * ( 1.0 / PI );
}

// Defines, for an entry's surface type and its light function
// GetLight( surface, lightDirection, lightColor ), the function
// float3 GetAvatarSpaceLights( surface, color, worldPosition, vpos ), which adds
// to color the light of the sun and of the tile's opaque local lights. HLSL has
// no generic functions, so the entry instantiates it once with this macro, as
// Carbon's ParticleAnnotations.fxh declares through macros. The sun is one
// more light, scaled by the interior's sun scale; the local lights are walked
// as SpaceObjectLighting.fxh describes.
// Departure: the sun added, with its shadow.
// Not taken: the quad v5 stage's horizon factor on its sun; characters keep their BRDF.
// Departure: local lights from the opaque tile list only, unshadowed, in place of the interior lights, their falloff and cone, their spot shadow maps and noise map.
#define AVATAR_SPACE_LIGHTS( SurfaceType, GetLight ) \
float3 GetAvatarSpaceLights( SurfaceType surface, float3 color, float3 worldPosition, float2 vpos ) \
{ \
    float3 sunColor = PerFramePS.SunDiffuseColor.rgb * GetSunShadow( vpos ) * CharacterSpaceSceneData.z; \
    color += GetLight( surface, PerFramePS.SunDirection.xyz, sunColor ); \
    ShadowData shadowData = GetShadowData( vpos, PerFramePS ); \
    for( uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE ); node != 0; node = LightIndexBuffer[node + 1] ) \
    { \
        ComputedDynamicLight light; \
        if( GetQuadV5DynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, light ) ) \
        { \
            color += GetLight( surface, light.lightDirection, light.lightColor ); \
        } \
    } \
    return color; \
}

// The whole lit colour times the ambient occlusion, as the quad v5 stage
// takes it; any glow is added after.
// Departure: SSAO added.
float3 ApplyAvatarSpaceOcclusion( float3 color, float2 vpos )
{
    return color * GetAmbientOcclusion( vpos );
}

// The Shadow technique of an entry whose effect has a caster: the sun
// cascades' caster with quad v5's Shadow pass states.
// Departure: the quad v5 Shadow pass's states, in place of the shipped pass's.
#define AVATAR_SPACE_SHADOW_TECHNIQUE( ShadowVS, ShadowPS ) \
technique Shadow \
{ \
    pass P0 \
    { \
        CullMode = CW; \
        ColorWriteEnable = 0; \
        DepthBias = 1.0; \
        SlopeScaleDepthBias = 1.0; \
        VertexShader = compile vs_5_0 ShadowVS(); \
        PixelShader = compile ps_5_0 ShadowPS(); \
    } \
}

struct AvatarSpaceOutput
{
    float4 color : SV_Target0;
    // Departure: the velocity target added, as a space object writes it.
    float4 velocity : SV_Target1;
};

// The output of a lit colour: fog by the distance to the eye, gamma
// brightness and the sRGB encode, as a space object writes them, alpha 1, and
// the velocity from the pixel and its position last frame.
// Departure: fog, gamma brightness and the sRGB encode, as a space object writes them.
// Departure: none of the shipped stage's own output curve (its filmic curve or saturate) and power of 1 / 2.2.
// Departure: alpha 1, in place of the shipped alpha (the cut-mask alpha, where the effect has one).
AvatarSpaceOutput GetAvatarSpaceOutput( float3 color, float eyeDistance, float2 vpos, float4 lastClipPosition )
{
    color = ApplyFog( color, GetFogFactor( eyeDistance, PerFramePS ), PerFramePS );
    AvatarSpaceOutput output;
    output.color = float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ), 1.0 );
    output.velocity = float4( GetVelocity( vpos, lastClipPosition, PerFramePS ), 0.0, 1.0 );
    return output;
}

#endif // AVATAR_SPACE_ENTRY_FXH
