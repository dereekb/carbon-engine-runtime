import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h

/** Empty Carbon marker interface for hull locator-set list members (EveSOFData.h:1107-1111). */
@be.interface({
  name: "IEveSOFDataHullLocatorSet",
  inherit: [ IRoot ]
})
export class IEveSOFDataHullLocatorSet extends IRoot
{

}
