// Not in Carbon: the last step Tr2SSSSS loads as
// res:/Graphics/Effect/Managed/Space/SpaceObject/V5/PBR/Global/SSSSSRecombine.fx (Tr2SSSSS.cpp:167) and draws into
// the scene colour with the opaque copy as BlitCurrent (Tr2SSSSS.cpp:170-173). Carbon's tree has no source for it and
// no EVE build ships it, so it is written to the C++'s interface.
//
// The blur (sssssblur.fx) already added each pixel's sharp light back, so this copies the opaque copy's scattered
// skin into the scene colour, which still holds the first pass's result there; SeprableSpecularMap is the mask. Every
// other pixel is left as the first pass passed it through.

Texture2D BlitCurrent;
Texture2D SeprableSpecularMap;

SamplerState SSSSSPointSampler
{
    MinFilter = Point;
    MagFilter = Point;
    MipFilter = Point;
    AddressU = Clamp;
    AddressV = Clamp;
};

float4 vs( float4 pos : POSITION ) : SV_Position
{
    return pos;
}

float4 ps( float4 pos : SV_Position ) : SV_Target
{
    uint width;
    uint height;
    BlitCurrent.GetDimensions( width, height );
    float2 uv = pos.xy / float2( width, height );

    if( SeprableSpecularMap.SampleLevel( SSSSSPointSampler, uv, 0 ).a <= 0.0 )
    {
        discard;
    }
    return BlitCurrent.SampleLevel( SSSSSPointSampler, uv, 0 );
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
