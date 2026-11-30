// Not in Carbon: what a space object's Main pass writes, for our character
// shaders drawn in a space scene, so they share the scene with ships. Reproduces
// the end of the shipped quad v5 pixel stage
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth,
// technique Main): the lit colour, times the SSAOMap value at the pixel, is
// fogged, raised to the scene's gamma brightness and encoded as sRGB into the
// first target, alpha 1; the screen-space motion goes to the second, the
// velocity map.
//
//     float fogFactor = GetFogFactor( input.fogDepth, PerFramePS );
//     float3 color = ApplyFog( litColor * ambientOcclusion, fogFactor, PerFramePS );
//     output.color = float4( LinearToSRGB( ApplyGammaBrightness( color, PerFramePS ) ), 1.0 );
//     output.velocity = float4( GetVelocity( input.position.xy, input.lastClipPosition, PerFramePS ), 0.0, 1.0 );
//
// The shipped stage also fogs its glow toward FogColor with the same factor
// before adding it to the colour.

#ifndef SPACEOBJECTOUTPUT_FXH
#define SPACEOBJECTOUTPUT_FXH

#include "../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../carbon/include/Carbon/Math.fxh"

// Not in Carbon: the depth the shipped quad v5 fog reads, the distance from
// the camera to a world position, which its vertex stage computes and passes on.
float GetFogDepth( float3 worldPosition, EveSpaceSceneDataVS perFrameVS )
{
    return length( ExtractEyePosFromViewMatrix( perFrameVS.ViewInverseTransposeMat ) - worldPosition );
}

// Not in Carbon: the share of a surface's colour left after fog, as the
// shipped quad v5 stage computes it from FogColor.w and GetFogDepth's value.
// FogColor.w is the density; the shipped stage scales it by 0.00001 per unit of depth.
float GetFogFactor( float depth, EveSpaceSceneDataPS perFramePS )
{
    return exp( -0.00001 * perFramePS.FogColor.w * max( depth, 0.0 ) );
}

// Not in Carbon: fogs a colour toward FogColor.rgb, as the shipped quad v5 stage does.
float3 ApplyFog( float3 color, float fogFactor, EveSpaceSceneDataPS perFramePS )
{
    return lerp( perFramePS.FogColor.rgb, color, fogFactor );
}

// Not in Carbon: raises a colour to the scene's gamma brightness (MiscData.w),
// as the shipped quad v5 stage does before its sRGB encode, clamping it to
// 1e-35 first as that stage does.
float3 ApplyGammaBrightness( float3 color, EveSpaceSceneDataPS perFramePS )
{
    return pow( max( color, 1e-35 ), perFramePS.MiscData.w );
}

// Not in Carbon's headers: the linear-to-sRGB encode the shipped quad v5 stage
// applies, Carbon's LinearToSRGB (Utility/TextureViewer.fx:114-122) on a float3
// and without its saturate, which the shipped stage does not apply.
// Differs from the shipped stage in the last bits (about 5e-8): it folds this
// power into ApplyGammaBrightness's and offsets by float(1.055) - 1, not 0.055.
float3 LinearToSRGB( float3 color )
{
    float3 result;
    result.r = color.r < 0.0031308 ? color.r * 12.92 : pow( color.r, 1 / 2.4 ) * 1.055 - 0.055;
    result.g = color.g < 0.0031308 ? color.g * 12.92 : pow( color.g, 1 / 2.4 ) * 1.055 - 0.055;
    result.b = color.b < 0.0031308 ? color.b * 12.92 : pow( color.b, 1 / 2.4 ) * 1.055 - 0.055;
    return result;
}

// Not in Carbon: the screen-space motion the shipped quad v5 stage writes to
// the velocity map, from this pixel to where the surface was last frame, in
// screen texture coordinates (0..1 from the top left); 0 under 1/256 of a
// pixel. vpos is the pixel's SV_Position, lastClipPosition its position
// through WorldMatLast and ViewProjectionLast.
float2 GetVelocity( float2 vpos, float4 lastClipPosition, EveSpaceSceneDataPS perFramePS )
{
    float2 targetSize = perFramePS.RenderTargetData.xy;
    float2 last = lastClipPosition.xy * 0.5 / lastClipPosition.w + 0.5;
    float2 velocity = float2( last.x, 1.0 - last.y ) - vpos / targetSize;
    return length( velocity * targetSize ) < 1.0 / 256.0 ? 0.0 : velocity;
}

#endif // SPACEOBJECTOUTPUT_FXH
