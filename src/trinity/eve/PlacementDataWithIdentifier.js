import { meta } from "#schema";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionAttributeModifiers/IEveDistributionModifier.h
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { type } from "#schema";


/**
 * One generated placement in a distribution: the initial transform the generator
 * produced, the extra translation, rotation and scale the attribute modifiers
 * have accumulated, and the identity and lifetime that let those modifiers
 * recognise the same placement between frames.
 *
 * The structure layout is PlacementDataWithIdentifierDef
 * (Eve/SpaceObject/Utils/EveDistributionMethods/EveBaseDistributionMethod.cpp:8-20): its names, on the members of
 * IEveDistributionModifier.h:15-44. Native size 108.
 *
 * Fixes CE-261: Carbon's definition omits translationFrameDelta, so later offsets are 12 bytes early and
 * initialPlacementID is UINT32; ours uses the struct's real offsets and int32.
 *
 * @carbon
 */
@meta.define("PlacementDataWithIdentifier")
@meta.struct.define({ size: 108 })
export class PlacementDataWithIdentifier
{
  /** @carbon */
  @meta.struct.FLOAT32_3(0, "position")
  initialTranslation = vec3.create();

  /** @carbon */
  @meta.struct.FLOAT32_4(12, "direction")
  @type.quat
  initialRotation = quat.create();

  /** @carbon */
  @meta.struct.FLOAT32_3(28, "scale")
  initialScale = vec3.fromValues(1, 1, 1);

  /** @carbon */
  @meta.struct.FLOAT32_3(40)
  additionalTranslation = vec3.create();

  /**
   * Not in the structure layout, as Carbon's definition omits it.
   *
   * @carbon
   */
  @type.vec3
  translationFrameDelta = vec3.create();

  /** @carbon */
  @meta.struct.FLOAT32_4(64)
  @type.quat
  additionalRotation = quat.create();

  /** @carbon */
  @meta.struct.FLOAT32_3(80)
  additionalScale = vec3.fromValues(1, 1, 1);

  /** @carbon */
  @meta.struct.INT32_1(92)
  boneIndex = -1;

  /** @carbon */
  @meta.struct.FLOAT32_1(96)
  lifeTime = 0;

  /** @carbon */
  @meta.struct.UINT32_1(100)
  uniqueID = 0;

  /** @carbon */
  @meta.struct.INT32_1(104)
  initialPlacementID = -1;
}
