import { meta } from "#schema";
// Source: trinity/trinity/Shader/Tr2Material.h


/**
 * Carbon PassParametersOwner (Shader/Tr2Material.h:112-119): what
 * Tr2Effect::MapPassParameters records a pass's used resources and rerouted
 * parameters into, implemented by Tr2EffectPassParameters and
 * Tr2EffectLibraryParameters. Not exposed to Blue.
 *
 * @carbon
 */
@meta.define("PassParametersOwner")
export class PassParametersOwner
{

  /**
   * Carbon's `void AddUsedResource( ITr2EffectValuePtr resource )`.
   *
   * @abstract
   * @param {ITr2EffectValue} _resource
   * @returns {void}
   * @carbon
   */
  @meta.abstract
  AddUsedResource(_resource)
  {
  }

  /**
   * Carbon's `void AddReroutable( ITriReroutable* reroutable )`.
   *
   * @abstract
   * @param {ITriReroutable} _reroutable
   * @returns {void}
   * @carbon
   */
  @meta.abstract
  AddReroutable(_reroutable)
  {
  }

}
