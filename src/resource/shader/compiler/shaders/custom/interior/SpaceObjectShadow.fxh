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

// The sun's cascades themselves, for what the screen-space map does not know:
// a transparent surface, which is in no depth buffer, so the map holds the
// shadow of whatever is behind it. Registered by the space scene beside the map
// (EveSpaceScene.cpp:4264).
Texture2D EveSpaceSceneCascadedShadowMap <bool AutoRegister = true;>;

// The atlas Tr2ShadowMap draws the cascades into (Tr2ShadowMap.h), in cells.
static const float2 SUN_CASCADE_CELLS = float2( 8.0, 2.0 );
static const uint SUN_CASCADE_COUNT = 16;

// How far a surface's own layers stay out of their own shadow, and how far a
// shadow's edge spreads, in metres; both widen with a coarse cascade's texels.
static const float SUN_SURFACE_BIAS = 0.02;
static const float SUN_SURFACE_SPREAD = 0.008;
static const uint SUN_SURFACE_TAPS = 12;

// Not in Carbon: how much of the sun reaches worldPosition, 0 to 1, from the
// cascades at that place and not at the pixel's depth: SUN_SURFACE_TAPS taps on
// a disc turned by the pixel, so its edge is soft without the map's denoiser.
// The cascade is chosen and the place projected as the shipped ShadowDepth.fx
// does; SplitInfo.y is the share of the sun a planet hides from the eye
// (EveSpaceScene._FillShadowCascades), which the shipped resolve takes at the
// pixel. With no cascades this frame it is the map, white then.
float GetSunShadowAt( float3 worldPosition, float2 vpos, EveSpaceSceneDataPS perFramePS )
{
    uint width;
    uint height;
    EveSpaceSceneCascadedShadowMap.GetDimensions( width, height );
    if( width < 64 )
    {
        return GetSunShadow( vpos );
    }

    float3 viewPosition = mul( float4( worldPosition, 1.0 ), perFramePS.ViewMat ).xyz;
    uint split = 0;
    while( split < SUN_CASCADE_COUNT && -viewPosition.z >= perFramePS.ShadowMapValues[split >> 2][split & 3] )
    {
        split = split + 1;
    }
    float sun = 1.0 - perFramePS.SplitInfo.y;
    if( split >= SUN_CASCADE_COUNT )
    {
        return sun;
    }

    float2 atlas = float2( width, height );
    float2 cell = atlas / SUN_CASCADE_CELLS;
    float3 range = perFramePS.CascadeRanges[split].xyz;
    float texel = range.x / cell.x;
    float3 place = mul( float4( viewPosition, 1.0 ), perFramePS.ShadowMatrix[split] ).xyz;
    float depth = place.z - max( SUN_SURFACE_BIAS, texel * 2.5 ) / range.z;
    float2 spread = max( SUN_SURFACE_SPREAD, texel * 1.5 ) / range.xy * cell;

    // The cell's own texels, so that no tap reads the next cascade's.
    float2 low = float2( split & 7, split >> 3 ) * cell;
    float2 high = low + cell - 1.0;
    float2 centre = place.xy * atlas;
    float turn = frac( 52.9829189 * frac( dot( vpos, float2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853;

    float lit = 0.0;
    for( uint i = 0; i < SUN_SURFACE_TAPS; i = i + 1 )
    {
        float angle = turn + float( i ) * 2.3999632;
        float2 offset = float2( cos( angle ), sin( angle ) ) * sqrt( ( float( i ) + 0.5 ) / float( SUN_SURFACE_TAPS ) );
        float2 tap = clamp( centre + offset * spread, low, high );
        lit += EveSpaceSceneCascadedShadowMap.Load( int3( int2( tap ), 0 ) ).x > depth ? 1.0 : 0.0;
    }
    return sun * lit / float( SUN_SURFACE_TAPS );
}

#endif // SPACEOBJECTSHADOW_FXH
