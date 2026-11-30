// Source: trinity/trinity/Tr2VolumetricsRenderer.h
import { exposure as be } from "#be";
import { IRoot } from "../../../blue/exposure/IRoot.js";


/**
 * Carbon froxel-fog component interface (Tr2VolumetricsRenderer.h:24-57): an
 * IRoot that answers its FroxelFogSettings record. EveChildFogVolume is the
 * implementer; it lists this interface as a second base.
 */
@be.interface({
  name: "ITr2FroxelFogSettings",
  inherit: [ IRoot ]
})
export class ITr2FroxelFogSettings extends IRoot
{

  /**
   * Returns the provider's stable FroxelFogSettings value record.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  GetFroxelFogSettings()
  {
  }

}
