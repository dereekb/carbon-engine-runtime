// Source: trinity/trinity/Tr2LightManager.h:51-54

/**
 * Carbon Tr2LightTags: the tags a light is submitted with, Tr2LightManager::
 * AddLight's value argument (Tr2LightManager.h:180). `reflects` holds the
 * reflection qualities under which a reflection probe face takes the light
 * (Tr2LightManager.cpp:427-431). It is not a stored member here: LightData
 * holds Carbon's `tags.reflects.m_filter` as `reflectionMode`, the integer every
 * owner exposes. AddLight's tags argument is not ported yet (Tr2Light.cpp:150,155;
 * Tr2LightManager.AddLight).
 *
 * Carbon: Tr2LightTags (trinity/trinity/Tr2LightManager.h:51-54)
 *
 * @carbon
 */
export class Tr2LightTags
{

  /**
   * reflects (EnumFilter<ReflectionQuality>), held as its uint8_t m_filter,
   * default-constructed: no bits (Tr2LightManager.h:53; EnumFilter.h:59).
   *
   * @type {number}
   * @carbon
   */
  reflects = 0;

}
