// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/attributeModifiers/IEveSmartLightGroupAttributeModifier.h
import { exposure as be } from "#be";
import { IRoot } from "#blue";


/** Stateless smart-light modifier contract (IEveSmartLightGroupAttributeModifier.h:8-17). */
@be.interface({
  name: "IEveSmartLightGroupAttributeModifier",
  inherit: [ IRoot ]
})
export class IEveSmartLightGroupAttributeModifier extends IRoot
{

  /**
   * Updates modifier state for the current smart-light group activation.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  UpdateSyncronous(_updateContext, _params, _activationMultiplier)
  {
  }

  /**
   * Applies this modifier to one smart-light attribute.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  ProcessAttributeModifier(_attribute, _placement, _entityPosition, _entityDirection, _modifierStrength)
  {
  }

  /**
   * Accepts an optional controller variable; Carbon leaves this hook empty (IEveSmartLightGroupAttributeModifier.h:15).
   *
   * @implemented
   * @carbon
   */

  SetControllerVariable(_name, _value)
  {
  }

  /**
   * Accepts optional inherited colour properties; Carbon leaves this hook empty (IEveSmartLightGroupAttributeModifier.h:16).
   *
   * @implemented
   * @carbon
   */

  SetInheritProperties(_colorSet)
  {
  }

}
