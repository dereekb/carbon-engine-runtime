import { meta } from "#schema";
// Source: trinity/trinity/Eve/SpaceObject/Children/IEveSpaceObjectChild.h
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { type } from "#schema";


/**
 * The parameter block a parent passes down when updating a space-object child:
 * the parent references, the parent's bone array, the child's world placement,
 * and the owner's motion and activation state. Rebuilt by the parent for each
 * child update, so nothing in it survives the call.
 *
 * @carbon
 */
@meta.define({
  name: "EveChildUpdateParams",
  notOwned: [
    "spaceObjectParent",
    "childParent",
    "ballPosition"
  ]
})
export class EveChildUpdateParams
{
  /** @carbon */
  @type.object.ref("IEveSpaceObject2")
  spaceObjectParent = null;

  /** @carbon */
  @type.object.ref("EveSpaceObjectChild")
  childParent = null;

  /** @carbon */
  @type.uint64
  boneCount = 0;

  /** @carbon */
  @type.object.weak("Float4x3")
  bones = null;

  /** @carbon */
  @type.float32
  ownerMaxSpeed = 0;

  /** @carbon */
  @type.float32
  activationStrength = 1;

  /** @carbon */
  @type.float32
  controllerUpdateFrequency = 0.5;

  /** @carbon */
  @type.boolean
  isVisible = true;

  /** @carbon */
  @type.mat4
  localToWorldTransform = mat4.create();

  /** @carbon */
  @type.vec3
  worldVelocity = vec3.create();

  /**
   * The root space object's translation curve, usually its destiny ball; null when it has none
   * (IEveSpaceObjectChild.h:46-47).
   *
   * @carbon
   */
  @type.object.ref("ITriVectorFunction")
  ballPosition = null;

  /**
   * Carbon's implicit EveChildUpdateParams copy assignment, which JavaScript cannot
   * overload: every member copied, the matrix and vector into this record's own
   * storage (IEveSpaceObjectChild.h:19-48).
   *
   * @renamed operator=
   * @param {EveChildUpdateParams} other The params to copy.
   * @returns {EveChildUpdateParams} this
   */
  Copy(other)
  {
    this.spaceObjectParent = other.spaceObjectParent;
    this.childParent = other.childParent;
    this.boneCount = other.boneCount;
    this.bones = other.bones;
    this.ownerMaxSpeed = other.ownerMaxSpeed;
    this.activationStrength = other.activationStrength;
    this.controllerUpdateFrequency = other.controllerUpdateFrequency;
    this.isVisible = other.isVisible;
    mat4.copy(this.localToWorldTransform, other.localToWorldTransform);
    vec3.copy(this.worldVelocity, other.worldVelocity);
    this.ballPosition = other.ballPosition;
    return this;
  }
}
