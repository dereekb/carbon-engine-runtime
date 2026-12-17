import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionSpawnModifiers/IEveDistributionSpawnModifier.h


/** Required distribution spawn-modifier contract. */
@be.interface({
  name: "IEveDistributionSpawnModifier",
  inherit: [ IRoot ]
})
export class IEveDistributionSpawnModifier extends IRoot
{

  /**
   * Applies this modifier to one newly spawned placement.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  ProcessSpawnModifier(_placement, _context)
  {
  }

}
