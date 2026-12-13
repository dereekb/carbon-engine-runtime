// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveHazeSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveHazeSet.cpp
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";
import { LightData } from "../../lights/LightData.js";


/**
 * The light one haze item contributes, carrying its booster-gain influence flag,
 * light profile and the bone matrix resolved for it each frame.
 *
 * @carbon
 */
@meta.define({
  name: "EveHazeSetLight",
  members: [
    [ meta.ATTR, "lightData", meta.PERSISTONLY ],
    [ meta.ATTR, "index", meta.PERSISTONLY ],
    [ meta.ATTR, "boosterGainInfluence", meta.PERSISTONLY ],
    [ meta.ATTR, "boneMatrix", meta.PERSISTONLY ],
    [ meta.ATTR, "lightProfilePath", meta.PERSISTONLY ]
  ]
})
export class EveHazeSetLight
{
  /** @carbon */
  @type.object.embed("LightData")
  lightData = new LightData();

  /** @carbon */
  @type.object.ref("Tr2LightProfileRes")
  lightProfile = null;

  /** @carbon */
  @type.uint32
  index = 0;

  /** @carbon */
  @type.boolean
  boosterGainInfluence = false;

  /** @carbon */
  @type.mat4
  boneMatrix = mat4.create();

  /** Ours: the profilePath Carbon's constructor loads into lightProfile (EveHazeSet.cpp:44-52). */
  @type.wpath("Tr2LightProfileRes")
  lightProfilePath = "";

  /**
   * Copies a light record by value, retaining its shared light-profile resource.
   * Carbon: implicit EveHazeSetLight::operator= (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveHazeSet.h:21-34).
   *
   * @renamed operator=
   * @adapted Explicitly copies embedded storage and retains our SOF profile-path field.
   * @param {EveHazeSetLight} other The typed record to copy.
   * @returns {EveHazeSetLight} This record.
   */
  Copy(other)
  {
    this.lightData.Copy(other.lightData);
    mat4.copy(this.boneMatrix, other.boneMatrix);
    this.lightProfile = other.lightProfile;
    this.index = other.index;
    this.boosterGainInfluence = other.boosterGainInfluence;
    this.lightProfilePath = other.lightProfilePath;
    return this;
  }
}
