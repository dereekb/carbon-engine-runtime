// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveBannerSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveBannerSet.cpp
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";
import { LightData } from "../../lights/LightData.js";


/**
 * The light one banner contributes, carrying its saturation, light profile and
 * the bone matrix resolved for it each frame.
 *
 * @carbon
 */
@meta.define({
  name: "EveBannerLight",
  members: [
    [ meta.ATTR, "lightData", meta.PERSISTONLY ],
    [ meta.ATTR, "saturation", meta.PERSISTONLY ],
    [ meta.ATTR, "index", meta.PERSISTONLY ],
    [ meta.ATTR, "boneMatrix", meta.PERSISTONLY ],
    [ meta.ATTR, "lightProfilePath", meta.PERSISTONLY ]
  ]
})
export class EveBannerLight
{
  /** @carbon */
  @type.object.embed("LightData")
  lightData = new LightData();

  /** @carbon */
  @type.float32
  saturation = 1;

  /** @carbon */
  @type.object.ref("Tr2LightProfileRes")
  lightProfile = null;

  /** @carbon */
  @type.uint32
  index = 0;

  /** @carbon */
  @type.mat4
  boneMatrix = mat4.create();

  /** Ours: the profilePath Carbon's constructor loads into lightProfile (EveBannerSet.cpp:55-63). */
  @type.wpath("Tr2LightProfileRes")
  lightProfilePath = "";

  /**
   * Copies a light record by value, retaining its shared light-profile resource.
   * Carbon: implicit EveBannerLight::operator= (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveBannerSet.h:29-40).
   *
   * @renamed operator=
   * @adapted Explicitly copies embedded storage and retains our SOF profile-path field.
   * @param {EveBannerLight} other The typed record to copy.
   * @returns {EveBannerLight} This record.
   */
  Copy(other)
  {
    this.lightData.Copy(other.lightData);
    mat4.copy(this.boneMatrix, other.boneMatrix);
    this.saturation = other.saturation;
    this.lightProfile = other.lightProfile;
    this.index = other.index;
    this.lightProfilePath = other.lightProfilePath;
    return this;
  }
}
