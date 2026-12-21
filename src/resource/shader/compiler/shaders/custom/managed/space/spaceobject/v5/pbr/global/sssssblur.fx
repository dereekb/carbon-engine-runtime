// Not in Carbon: the blur Tr2SSSSS loads as
// res:/Graphics/Effect/Managed/Space/SpaceObject/V5/PBR/Global/SSSSSBlur.fx (Tr2SSSSS.cpp:117) and draws twice,
// along x and then y (Tr2SSSSS.cpp:121-158). Carbon's tree has no source for it and no EVE build ships it, so it is
// written to the C++'s interface: the parameters it sets and the kernel it uploads.
//
// The scene colour holds what a space object writes: fogged light, raised to the scene's gamma brightness and sRGB
// encoded (../../../../../../interior/SpaceObjectOutput.fxh). The SSSSS technique wrote the light to keep sharp,
// fogged and not encoded, into SeprableSpecularMap, with the scattering strength in alpha and 0 elsewhere. A pixel
// with no strength is passed through. Otherwise the colour is decoded, the sharp light taken out of the centre and of
// every sample, the rest weighted by the kernel along SSSDirection, and the centre's sharp light added back before
// the encode. Both passes do the same, so the second reads the first's result as it would the scene's.

#include "../../../../../../../carbon/include/Carbon/SpaceScene/PerSceneData.fxh"
#include "../../../../../../interior/SpaceObjectOutput.fxh"

EveSpaceSceneDataPS PerFramePS : register( PERFRAME_PS_STARTREGISTER );

// Tr2SSSSS::MAX_BLUR_KERNALS (Tr2SSSSS.h:21), and the 17 entries UpdateSubSurfaceFrontScatterData fills (cpp:191).
#define MAX_BLUR_KERNALS 25
#define SSSSS_SAMPLES 17

// The bytes of Tr2SSSSS::PerSubSurfaceFrontScatterData's float4 kernalInfo[MAX_BLUR_KERNALS] (Tr2SSSSS.h:23-26), read
// as float4 elements: per entry, the weight per channel in xyz and the offset in w, the offset 0 first; the offsets
// span -2 to 2.
// Workaround: float4 elements, not the struct, because the WebGL2 printer does not take an array member in a structured element yet.
StructuredBuffer<float4> SubSurfaceFrontScatterColorBuffer;

// The world-space width the kernel's offsets are scaled by (Tr2SSSSS::m_subSurfaceScatteringWidth).
float SSSWidth;
// The axis of this pass: (1, 0), then (0, 1).
float2 SSSDirection;

Texture2D BlitCurrent;
Texture2D<float> DepthMap;
Texture2D SeprableSpecularMap;

SamplerState SSSSSPointSampler
{
    MinFilter = Point;
    MagFilter = Point;
    MipFilter = Point;
    AddressU = Clamp;
    AddressV = Clamp;
};

SamplerState SSSSSLinearSampler
{
    MinFilter = Linear;
    MagFilter = Linear;
    MipFilter = Point;
    AddressU = Clamp;
    AddressV = Clamp;
};

float4 vs( float4 pos : POSITION ) : SV_Position
{
    return pos;
}

// The view depth of a reversed-Z depth value, as Carbon's volumetric blur reads it.
float GetLinearDepth( float d )
{
    return PerFramePS.ProjectionData.x / ( d + PerFramePS.ProjectionData.y );
}

// The fogged light a scene colour holds: the sRGB decode, then the gamma brightness undone.
float3 DecodeSceneColor( float3 color )
{
    float3 result;
    result.r = color.r < 0.040449936 ? color.r / 12.92 : pow( abs( ( color.r + 0.055 ) / 1.055 ), 2.4 );
    result.g = color.g < 0.040449936 ? color.g / 12.92 : pow( abs( ( color.g + 0.055 ) / 1.055 ), 2.4 );
    result.b = color.b < 0.040449936 ? color.b / 12.92 : pow( abs( ( color.b + 0.055 ) / 1.055 ), 2.4 );
    return pow( max( result, 0.0 ), 1.0 / PerFramePS.MiscData.w );
}

float4 ps( float4 pos : SV_Position ) : SV_Target
{
    uint width;
    uint height;
    BlitCurrent.GetDimensions( width, height );
    float2 size = float2( width, height );
    float2 uv = pos.xy / size;

    float4 colorM = BlitCurrent.SampleLevel( SSSSSPointSampler, uv, 0 );
    float4 sharpM = SeprableSpecularMap.SampleLevel( SSSSSPointSampler, uv, 0 );
    if( sharpM.a <= 0.0 )
    {
        return colorM;
    }

    float3 scatterM = max( DecodeSceneColor( colorM.rgb ) - sharpM.rgb, 0.0 );
    float depthM = GetLinearDepth( DepthMap.SampleLevel( SSSSSPointSampler, uv, 0 ) );

    // A world-space length at this depth, in pixels: half the target's height times the projection's vertical scale,
    // over the depth. Pixels are square, so the same holds along x.
    float pixelsPerUnit = 0.5 * size.y / ( tan( 0.5 * PerFramePS.ProjectionData.w ) * depthM );
    float2 stepPixels = SSSDirection * SSSWidth * sharpM.a * pixelsPerUnit;

    float3 sum = scatterM * SubSurfaceFrontScatterColorBuffer[0].rgb;
    [unroll]
    for( int i = 1; i < SSSSS_SAMPLES; ++i )
    {
        float4 kernel = SubSurfaceFrontScatterColorBuffer[i];
        float2 sampleUV = ( pos.xy + kernel.w * stepPixels ) / size;

        float4 sharp = SeprableSpecularMap.SampleLevel( SSSSSPointSampler, sampleUV, 0 );
        float3 scatter = max( DecodeSceneColor( BlitCurrent.SampleLevel( SSSSSLinearSampler, sampleUV, 0 ).rgb ) - sharp.rgb, 0.0 );

        // A sample off the skin, or a width or more away in depth, takes the centre's light, so nothing bleeds in
        // across an edge.
        float depth = GetLinearDepth( DepthMap.SampleLevel( SSSSSPointSampler, sampleUV, 0 ) );
        float away = sharp.a > 0.0 ? saturate( abs( depth - depthM ) / SSSWidth ) : 1.0;
        sum += kernel.rgb * lerp( scatter, scatterM, away );
    }

    return float4( LinearToSRGB( ApplyGammaBrightness( sum + sharpM.rgb, PerFramePS ) ), colorM.a );
}

technique Main
{
    pass P0
    {
        AlphaBlendEnable = false;
        CullMode = None;
        ZEnable = False;
        ZWriteEnable = False;
        VertexShader = compile vs_5_0 vs();
        PixelShader = compile ps_5_0 ps();
    }
}
