// Not in Carbon: the Picking pixel stage of the V5 space entries, writing what the shipped
// res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth and
// skinned_quadv5.sm_depth Picking pixel stages write (byte-identical), with the constants
// they read. Carbon's source tree has no shader for this output; Carbon/Picking.fxh is the
// pointer framework's (92483097), which the shipped space effects do not use. Its vertex
// stage, SkinPickingVS, is in SkinVertex.fxh.

#ifndef SKIN_PICKING_FXH
#define SKIN_PICKING_FXH

// Set per batch by the picking walk (pre-92483097 Tr2RenderContext.cpp:887-946): the
// candidate's index and the batch's picking data.
float objectId;
float areaId;

// As the shipped space V5 Picking: objectId + 1 and areaId + 1 as two 16-bit numbers, each
// split into its high and low byte over 255, for the space scene's BGRA8 pick target, whose
// decode (pre-92483097 EveSpaceScene.cpp:3508-3521) takes one from red and green and one
// from blue and alpha.
float4 SkinPickingPS( SkinPickingVSOutput input ) : SV_Target0
{
    float2 ids = float2( objectId, areaId ) + 1.0;
    float2 high = floor( ids / 256.0 );
    float2 low = fmod( ids, 256.0 );
    return float4( high.x, low.x, high.y, low.y ) / 255.0;
}

#endif // SKIN_PICKING_FXH
