// Not in Carbon: the surface helpers the shipped avatar hair effects
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair,
// skinnedavatarhair_detailed and skinnedavatarhair_detailed_dxt5n compute
// alike in their Main pixel stages, shared by their V5 space surfaces
// (AvatarHairPlainSurface.fxh, AvatarHairDetailedSurface.fxh): the frame
// normalization, the bumped normal and the head darkening.

#ifndef AVATAR_HAIR_SHARED_SURFACE_FXH
#define AVATAR_HAIR_SHARED_SURFACE_FXH

#include "AvatarMaterial.fxh"

// A frame vector divided by its length where its squared length is above
// 0.0001, else as it is.
float3 NormalizeAvatarHairFrame( float3 v )
{
    float lengthSquared = dot( v, v );
    return lengthSquared > 0.0001 ? v / sqrt( lengthSquared ) : v;
}

// The bumped normal: the normal map's normal, its xy biased by ( 0.0175, 0.01 ),
// over the interpolated frame, x mirrored by cullDirection. The shading normal
// is this normalized.
float3 GetAvatarHairBumpedNormal( float2 normalMap, float3 normal, float3 tangent, float3 binormal, float cullDirection )
{
    float3 texNormal = DecodeAvatarNormal( normalMap, float2( 0.0175, 0.01 ) );
    return NormalizeAvatarHairFrame( ( -texNormal.x * cullDirection ) * NormalizeAvatarHairFrame( tangent ) + texNormal.y * NormalizeAvatarHairFrame( binormal ) + texNormal.z * NormalizeAvatarHairFrame( normal ) );
}

// The head darkening: what is lit is dimmed to a fifth at the head's centre,
// 1.6 units up in object space, and left whole from 0.14 units away. The whole
// lit colour is multiplied by it.
float GetAvatarHairDarkening( float3 objectPosition )
{
    float distance = length( objectPosition - float3( 0.0, 1.6, 0.0 ) ) * 0.625;
    float outside = pow( min( distance * distance * 130.0, 1.0 ), 1.5 );
    return outside + 0.2 * ( 1.0 - outside );
}

#endif // AVATAR_HAIR_SHARED_SURFACE_FXH
