// Source: trinity/trinity/Tr2LightManager.h:51-54
import { meta, type } from "#schema";
import { EnumFilter } from "../EnumFilter.js";

/**
 * Carbon Tr2LightTags: the tags a light is submitted with. `reflects` holds the
 * reflection qualities under which a reflection probe face takes the light
 * (Tr2LightManager.cpp:427-431).
 *
 * Carbon: Tr2LightTags (trinity/trinity/Tr2LightManager.h:51-54)
 *
 * @carbon
 */
@meta.define({
  name: "Tr2LightTags",
  members: [
    [ meta.ATTR, "reflects", meta.PERSISTONLY ]
  ]
})
export class Tr2LightTags
{

  /**
   * reflects (EnumFilter<ReflectionQuality>), default-constructed: no bits
   * (Tr2LightManager.h:53; EnumFilter.h:59).
   *
   * @carbon
   */
  @type.object.embed("EnumFilter")
  reflects = new EnumFilter();

  /**
   * Carbon's implicit copy assignment: the filter's bits are copied.
   *
   * @renamed operator=
   * @param {Tr2LightTags} other The tags to copy.
   * @returns {Tr2LightTags} this
   * @carbon
   */
  Copy(other)
  {
    this.reflects.Copy(other.reflects);
    return this;
  }

}
