// Not in Carbon: the Picking pixel stage of the shipped effects under
// res:/graphics/effect.dx11/managed/interior/avatar/ (the single-pass skins, the
// linear BRDF, portrait basic and the eye), whose Picking pixel stages are byte-identical,
// with the constants it reads, for their V5 space entries. Its vertex stage,
// SkinPickingVS, is in SkinVertex.fxh.

#ifndef SKIN_PICKING_FXH
#define SKIN_PICKING_FXH

// As shipped, autoregistered for the Picking technique.
float objectId <bool AutoRegister = true;>;
float areaId <bool AutoRegister = true;>;
float4 PickingComponents <bool AutoRegister = true;>;

float4 SkinPickingPS( SkinPickingVSOutput input ) : SV_Target0
{
    // With UVs wanted (w), the texture coordinate fills zw, and y carries the area
    // unless a position is wanted (z), when it carries eyeOffset.w; without UVs,
    // z carries the distance to the eye.
    float second = PickingComponents.z == 0.0 ? areaId + 1.0 : input.eyeOffset.w;
    float4 withUV = float4( objectId + 1.0, second, input.texCoord );
    float4 withoutUV = float4( objectId + 1.0, areaId + 1.0, length( input.eyeOffset.xyz ), 0.0 );
    return PickingComponents.w != 0.0 ? withUV : withoutUV;
}

#endif // SKIN_PICKING_FXH
