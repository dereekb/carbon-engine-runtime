// Not in Carbon: what the V5 space entries of the shipped avatar effects under
// res:/graphics/effect.dx11/managed/interior/avatar/ (the single-pass skins, the
// linear and gamma BRDFs, portrait basic, the eye and glass) take alike from the space scene: the ambient,
// the ambient occlusion, and the output a space object writes, as the shipped
// quad v5 Main stage
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth)
// writes it. Each entry walks its own lights with its own light response.
//
// The including effect includes SpaceObjectLighting.fxh, SpaceObjectOutput.fxh
// and SpaceObjectShadow.fxh, and declares, before it includes this file,
// EveSpaceSceneDataPS PerFramePS and the per-object PerObjectPS, which holds
// float4 ShLighting[7].

#ifndef AVATAR_SPACE_ENTRY_FXH
#define AVATAR_SPACE_ENTRY_FXH

// Ambient light:
// AmbientColor plus the environment map (weighted by AmbientColor.a) plus the
// SH, each looked up with the shading normal. The last two are the quad v5
// stage's diffuse ambient; AmbientColor.rgb it does not read. The caller
// multiplies it by what its shipped stage multiplies its ambient by.
// Departure: ambient from V5, in place of the interior scene's ambient colour.
float3 GetAvatarSpaceAmbient( float3 normal )
{
    return PerFramePS.AmbientColor.rgb + GetEnvironmentDiffuse( normal, PerFramePS ) * PerFramePS.AmbientColor.a + EvaluateShLighting( PerObjectPS.ShLighting, float4( normal, 1.0 ) ) * ( 1.0 / PI );
}

// The whole lit colour times the ambient occlusion, as the quad v5 stage
// takes it; any glow is added after.
// Departure: SSAO added.
float3 ApplyAvatarSpaceOcclusion( float3 color, float2 vpos )
{
    return color * GetAmbientOcclusion( vpos );
}

struct AvatarSpaceOutput
{
    float4 color : SV_Target0;
    // Departure: the velocity target added, as a space object writes it.
    float4 velocity : SV_Target1;
};

// The output of a lit colour: fog by the distance to the eye, gamma
// brightness and the sRGB encode, as a space object writes them, the alpha the
// caller gives, and the velocity from the pixel and its position last frame.
// An effect with a cut mask passes its cut-mask alpha, as its shipped stage
// writes it: brows, lashes and eye shadow are transparent areas of the skin
// effects and blend by it. The effect cannot tell which batch it is drawn in,
// so its opaque areas write it too; they do not blend. The others pass 1.
// Departure: fog, gamma brightness and the sRGB encode, as a space object writes them.
// Departure: none of the shipped stage's own output: its filmic curve or saturate, and its power of 1 / 2.2 where it has one.
AvatarSpaceOutput GetAvatarSpaceOutput( float3 color, float alpha, float eyeDistance, float2 vpos, float4 lastClipPosition )
{
    color = ApplyFog( color, GetFogFactor( eyeDistance, PerFramePS ), PerFramePS );
    AvatarSpaceOutput output;
    output.color = float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ), alpha );
    output.velocity = float4( GetVelocity( vpos, lastClipPosition, PerFramePS ), 0.0, 1.0 );
    return output;
}

#endif // AVATAR_SPACE_ENTRY_FXH
