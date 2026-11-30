// Not in Carbon: the two screen-space masks the shipped quad v5 pixel stage
// (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth,
// technique Main) reads at its own pixel, for our character shaders drawn in a
// space scene, so they are shadowed and occluded as ships are:
//
// - EveSpaceSceneShadowMap, the sun's shadow: the screen-space greyscale map
//   (EveSpaceScene.h:125) that Tr2ShadowMap resolves from the cascades and the
//   depth buffer before the main pass (Tr2ShadowMap.cpp:288-290), so a pixel
//   reads its own shadow and no cascade. The shipped stage multiplies only the
//   sun's light by it. Registered by the space scene, white 1x1 when there is
//   no shadow (EveSpaceScene.cpp:4255-4262).
// - SSAOMap, the ambient occlusion, white 1x1 when SSAO is off
//   (EveSpaceSceneRenderDriver.cpp:44-50, :743-753). The shipped stage
//   multiplies the whole lit colour by it, before fog, and not its glow.
//
// Both are loaded, not sampled, at the pixel's SV_Position, clamped to the
// map's last texel.

#ifndef SPACEOBJECTSHADOW_FXH
#define SPACEOBJECTSHADOW_FXH

#include "../../carbon/include/Carbon/System.fxh"

// Declared as the shipped stage's container lists them: the shadow map
// autoregistered, SSAOMap not.
Texture2D EveSpaceSceneShadowMap <bool AutoRegister = true;>;
Texture2D SSAOMap;

// Not in Carbon: the texel of a screen-sized map of width x height under the
// pixel at vpos (SV_Position.xy), clamped to the last texel, as the shipped
// quad v5 stage loads both masks.
int3 GetPixelLoadLocation( float2 vpos, uint width, uint height )
{
    return int3( int2( min( float2( width, height ) - 0.5, vpos ) ), 0 );
}

// Not in Carbon: how much of the sun reaches the pixel at vpos, 0 to 1. The
// caller multiplies the sun's radiance by it.
float GetSunShadow( float2 vpos )
{
    uint width;
    uint height;
    EveSpaceSceneShadowMap.GetDimensions( width, height );
    return EveSpaceSceneShadowMap.Load( GetPixelLoadLocation( vpos, width, height ) ).x;
}

// Not in Carbon: the ambient occlusion at the pixel at vpos, 0 to 1. The
// caller multiplies its lit colour by it before fog.
float GetAmbientOcclusion( float2 vpos )
{
    uint width;
    uint height;
    SSAOMap.GetDimensions( width, height );
    return SSAOMap.Load( GetPixelLoadLocation( vpos, width, height ) ).x;
}

#endif // SPACEOBJECTSHADOW_FXH
