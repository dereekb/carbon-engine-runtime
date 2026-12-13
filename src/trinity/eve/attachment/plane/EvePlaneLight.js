// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSet.cpp
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";
import { LightData } from "../../lights/LightData.js";
import { FadeType } from "../EveSpaceObjectAttachmentUtils.js";


/**
 * The light one plane contributes, carrying its saturation, blink rate and
 * phase, fade type, light profile and the bone matrix resolved for it each
 * frame.
 *
 * @carbon
 */
@meta.define({
  name: "EvePlaneLight",
  members: [
    [ meta.ATTR, "lightData", meta.PERSISTONLY ],
    [ meta.ATTR, "saturation", meta.PERSISTONLY ],
    [ meta.ATTR, "fadeType", meta.PERSISTONLY ],
    [ meta.ATTR, "blinkPhase", meta.PERSISTONLY ],
    [ meta.ATTR, "blinkRate", meta.PERSISTONLY ],
    [ meta.ATTR, "index", meta.PERSISTONLY ],
    [ meta.ATTR, "boneMatrix", meta.PERSISTONLY ],
    [ meta.ATTR, "lightProfilePath", meta.PERSISTONLY ]
  ]
})
export class EvePlaneLight
{
  /** EveSpaceObjectAttachmentUtils::FadeType (EveSpaceObjectAttachmentUtils.h:7-14). */
  static FadeType = FadeType;

  /** FadeType FT_NONE. */
  static FT_NONE = 0;
  /** FadeType FT_BLINK. */
  static FT_BLINK = 1;
  /** FadeType FT_FADEIN. */
  static FT_FADEIN = 2;
  /** FadeType FT_FADEOUT. */
  static FT_FADEOUT = 3;
  /** FadeType FT_FADEINOUT. */
  static FT_FADEINOUT = 4;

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
  @type.int32
  @type.enum("trinity.FadeType")
  fadeType = EvePlaneLight.FT_NONE;

  /** @carbon */
  @type.float32
  blinkPhase = 0;

  /** @carbon */
  @type.float32
  blinkRate = 0;

  /** @carbon */
  @type.uint32
  index = 0;

  /** @carbon */
  @type.mat4
  boneMatrix = mat4.create();

  /** Ours: the profilePath Carbon's constructor loads into lightProfile (EvePlaneSet.cpp:29-40). */
  @type.wpath("Tr2LightProfileRes")
  lightProfilePath = "";

  /**
   * Copies a light record by value, retaining its shared light-profile resource.
   * Carbon: implicit EvePlaneLight::operator= (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSet.h:27-45).
   *
   * @renamed operator=
   * @adapted Explicitly copies embedded storage and retains our SOF profile-path field.
   * @param {EvePlaneLight} other The typed record to copy.
   * @returns {EvePlaneLight} This record.
   */
  Copy(other)
  {
    this.lightData.Copy(other.lightData);
    mat4.copy(this.boneMatrix, other.boneMatrix);
    this.saturation = other.saturation;
    this.lightProfile = other.lightProfile;
    this.fadeType = other.fadeType;
    this.blinkPhase = other.blinkPhase;
    this.blinkRate = other.blinkRate;
    this.index = other.index;
    this.lightProfilePath = other.lightProfilePath;
    return this;
  }
}
