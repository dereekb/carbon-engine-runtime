// Source: trinity/trinity/Particle/ITr2GenericEmitter.h
//   struct UpdateArguments, nested in the interface; flattened for JS.
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { meta, type } from "#schema";


/** Per-frame values passed to an ITr2GenericEmitter update or spawn call. */
@meta.define({
  notOwned: [
    "system"
  ],"name":"ITr2GenericEmitter::UpdateArguments","carbon":"ITr2GenericEmitter::UpdateArguments"})
export class ITr2GenericEmitterUpdateArguments
{
  /** time (Be::Time): the current system time, in Blue 100ns ticks (ITr2GenericEmitter.h:41-42). */
  @type.float64
  time = 0;

  /** Carbon: system (trinity/trinity/Particle/ITr2GenericEmitter.h:44).
   * Carbon holds a raw, non-owning pointer.
   */
  @type.object.ref("Tr2GpuParticleSystem")
  system = null;

  /** parentTransform (Matrix): the parent object's world transform. */
  @type.mat4
  parentTransform = mat4.create();

  /** originShift (Vector3) */
  @type.vec3
  originShift = vec3.create();

  /** emitCountFactor (float) */
  @type.float32
  emitCountFactor = 1;
}
