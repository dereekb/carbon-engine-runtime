// Not in Carbon: the light a space object receives in a space scene, for our
// character shaders drawn there. Reproduces what the shipped quad v5 pixel
// stage (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth,
// technique Main) does with the scene's local lights and the object's SH
// lighting. It holds no BRDF: each character shader shades a light itself.
//
// Carbon's include/Carbon/SpaceScene/DynamicLighting.fxh gives the light
// buffers, the tile list head and the per-light data; this file adds what the
// shipped stage applies on top and Carbon's tree has no caller for.
//
// The shipped stage walks the opaque list of the pixel's tile. Each node is two
// uints, the light's index into LightBuffer and the next node, 0 ending the
// list (Carbon known defect CE-248: DynamicLighting.fxh:33-36 describes one):
//
//     ShadowData shadowData = GetShadowData( vpos, PerFramePS );
//     uint node = GetDynamicLightingListHead( uint2( vpos ), uint( PerFramePS.RenderTargetData.x ), LIGHT_LIST_TYPE_OPAQUE );
//     while( node != 0 )
//     {
//         ComputedDynamicLight light;
//         if( GetSpaceObjectDynamicLight( shadowData, LightIndexBuffer[node], worldPosition, PerFramePS, LIGHT_FLAG_AFFECTS_SURFACE, light ) )
//         {
//             // shade with light.lightDirection, light.lightColor and light.roughnessIncrease
//         }
//         node = LightIndexBuffer[node + 1];
//     }

#ifndef SPACEOBJECTLIGHTING_FXH
#define SPACEOBJECTLIGHTING_FXH

#include "../../carbon/include/Carbon/SpaceScene/DynamicLighting.fxh"

// Not in Carbon: a light's distance attenuation as the shipped quad v5 stage
// computes it, 1 / 0.001 at the light and falling with the inverse of the
// distance to 0 at the light's radius. DynamicLighting.fxh:376 names the
// function; the shipped form reads no inner radius.
float GetBoundedAttenuation( float distance, float radius )
{
    const float EPSILON = 0.001;
    float inverseEpsilon = 1.0 / EPSILON;
    float inverseRadius = 1.0 / ( radius + EPSILON );
    float inverseDistance = 1.0 / ( distance + EPSILON );
    return saturate( ( inverseDistance - inverseRadius ) / ( inverseEpsilon - inverseRadius ) ) * inverseEpsilon;
}

// Not in Carbon: Carbon's GetDynamicLight (DynamicLighting.fxh:393-400) with
// the light colour the shipped quad v5 stage shades with, which also carries
// the distance attenuation and the dimming by the light's fuzziness. The
// shipped stage tests LIGHT_FLAG_AFFECTS_SURFACE. Returns false when the light
// does not reach litPosition or does not pass flags.
bool GetSpaceObjectDynamicLight( ShadowData shadowData, uint index, float3 litPosition, EveSpaceSceneDataPS perFramePS, uint flags, out ComputedDynamicLight computedDynamicLight )
{
    // Differs from the shipped stage, which has no shadow term for these lights:
    // GetDynamicLight applies Carbon's shadow atlas to a light flagged as casting
    // (Tr2LightManager clears the flag while useDynamicLightsShadows is off,
    // Tr2LightManager.cpp:451-457) and the raytraced shadow mask when the scene
    // renders one.
    bool result = GetDynamicLight( shadowData, index, litPosition, perFramePS, flags, computedDynamicLight );
    if( result )
    {
        // The shipped stage applies this before the spot and profile terms; here it
        // follows them, which can differ in the last bit.
        computedDynamicLight.lightColor *= GetBoundedAttenuation( computedDynamicLight.distance, computedDynamicLight.radius );

        // Differs from DynamicLighting.fxh:376, which dropped this dimming: the
        // shipped stage still scales by 1 - the fuzziness of DynamicLighting.fxh:281.
        float pointLightFuzzyness = clamp( computedDynamicLight.innerRadius / computedDynamicLight.distance, 0.0, 0.8 );
        computedDynamicLight.lightColor *= 1.0 - pointLightFuzzyness;
    }
    return result;
}

// Not in Carbon: evaluates an object's SH lighting in a direction, as the
// shipped quad v5 stage does. shLighting is EveSpaceObjectDataPS.ShLighting
// (include/Carbon/SpaceScene/PerObjectData.fxh:52), packed by
// Tr2ShLightingManager::GetLighting (Tr2ShLightingManager.cpp:148-168 for L2,
// :64-73 for L1, which leaves rows 3-6 as EveSpaceObject2.cpp:1405 zeroed
// them): rows 0-2 hold each channel's linear band in xyz and its constant in
// w, rows 3-5 each channel's xy, yz, zz and zx terms, row 6 the x*x - y*y term
// of all three. direction.w weights the constant band: the shipped stage
// passes 1 for its diffuse lookup along the normal and 0 for its lookup along
// the reflection. The caller applies the shipped scales: 1 / pi on the diffuse
// lookup, and on the reflection lookup r / ( 5 - 4 * r ), r a material value.
float3 EvaluateShLighting( float4 shLighting[7], float4 direction )
{
    float3 result;
    result.x = dot( shLighting[0], direction );
    result.y = dot( shLighting[1], direction );
    result.z = dot( shLighting[2], direction );

    float4 quadratic = direction.yzzx * direction.xyzz;
    result.x += dot( shLighting[3], quadratic );
    result.y += dot( shLighting[4], quadratic );
    result.z += dot( shLighting[5], quadratic );

    result += shLighting[6].xyz * ( direction.x * direction.x - direction.y * direction.y );
    return max( result, 0.0 );
}

#endif // SPACEOBJECTLIGHTING_FXH
