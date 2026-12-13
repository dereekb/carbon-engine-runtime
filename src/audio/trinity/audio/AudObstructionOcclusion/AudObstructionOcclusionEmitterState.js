import { meta } from "#schema";
// Source: audio/src/AudObstructionOcclusion.h + AudObstructionOcclusion.cpp
// Nested AudObstructionOcclusion::EmitterState.
// Headless behavior port. The host supplies blockage; this class performs no
// ray casting and leaves the audible obstruction/occlusion law to the backend.

import { FadingValue } from "./FadingValue.js";

/** Obstruction/occlusion fade state retained for one registered emitter. */
@meta.define({"name":"AudObstructionOcclusion::EmitterState","carbon":"AudObstructionOcclusion::EmitterState"})
export class AudObstructionOcclusionEmitterState
{
  /** obstruction (FadingValue) */
  obstruction = new FadingValue();

  /** occlusion (FadingValue) */
  occlusion = new FadingValue();

  /** needsSend (bool) */
  needsSend = true;

  /**
   * Carbon EmitterState::IsClear (AudObstructionOcclusion.h:131-136): both values are 0 and not fading.
   *
   * @implemented
   * @returns {boolean} Whether obstruction and occlusion are both at and aimed at 0.
   */
  IsClear()
  {
    return this.obstruction.currentValue === 0 && this.obstruction.targetValue === 0
      && this.occlusion.currentValue === 0 && this.occlusion.targetValue === 0;
  }
}
