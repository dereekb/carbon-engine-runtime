// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpotlightSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpotlightSet.cpp
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";
import { LightData } from "../../lights/LightData.js";


/**
 * The spot light one spotlight item contributes, carrying its booster-gain
 * influence flag, light profile and the bone matrix resolved for it each frame.
 *
 * @carbon
 */
@meta.define({
  name: "EveSpotlightLight",
  members: [
    [ meta.ATTR, "lightData", meta.PERSISTONLY ],
    [ meta.ATTR, "boosterGainInfluence", meta.PERSISTONLY ],
    [ meta.ATTR, "index", meta.PERSISTONLY ],
    [ meta.ATTR, "lightProfilePath", meta.PERSISTONLY ]
  ]
})
export class EveSpotlightLight
{
  /** @carbon */
  @type.object.embed("LightData")
  lightData = new LightData();

  /** @carbon */
  @type.mat4
  boneMatrix = mat4.create();

  /** @carbon */
  @type.object.ref("Tr2LightProfileRes")
  lightProfile = null;

  /** @carbon */
  @type.boolean
  boosterGainInfluence = false;

  /** @carbon */
  @type.uint32
  index = 0;

  /** Ours: the profilePath Carbon's constructor loads into lightProfile (EveSpotlightSet.cpp:67-75). */
  @type.wpath("Tr2LightProfileRes")
  lightProfilePath = "";

  /**
   * Copies a light record by value, retaining its shared light-profile resource.
   * Carbon: implicit EveSpotlightLight::operator= (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpotlightSet.h:23-36).
   *
   * @renamed operator=
   * @adapted Explicitly copies embedded storage and retains our SOF profile-path field.
   * @param {EveSpotlightLight} other The typed record to copy.
   * @returns {EveSpotlightLight} This record.
   */
  Copy(other)
  {
    this.lightData.Copy(other.lightData);
    mat4.copy(this.boneMatrix, other.boneMatrix);
    this.lightProfile = other.lightProfile;
    this.boosterGainInfluence = other.boosterGainInfluence;
    this.index = other.index;
    this.lightProfilePath = other.lightProfilePath;
    return this;
  }
}
