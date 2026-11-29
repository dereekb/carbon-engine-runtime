// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/attributeModifiers/EveSmartLightAttributeModifierBucket.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { BeClasses } from "../../../../global/blueexposure/registry.js";
import { IInitialize, INotify, BlueList } from "#blue";
import { EveSmartLightBaseAttributeModifier } from "./EveSmartLightBaseAttributeModifier.js";
import { IEveSmartLightGroupAttributeModifier } from "./IEveSmartLightGroupAttributeModifier.js";

/** EveSmartLightAttributeModifierBucket (eve/smartLights/attributeModifiers) - generated from schema shapeHash cade668b.... */
@be.define({
  name: "EveSmartLightAttributeModifierBucket",
  // EveSmartLightAttributeModifierBucket.h:12-14: the C++ base list, in Carbon's order.
  inherit: [ EveSmartLightBaseAttributeModifier, IEveSmartLightGroupAttributeModifier ],
  // EveSmartLightAttributeModifierBucket_Blue.cpp:11-29, in Carbon's order.
  interfaces: [ IEveSmartLightGroupAttributeModifier, EveSmartLightBaseAttributeModifier, IInitialize, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "attributeModifiers", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "attributeMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "active", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "startsActive", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "crossFadeDuration", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "crossFadeIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "activationValue", be.READ ],
    [ be.ATTR, "finalAttributeMultiplier", be.READ ],
    // Content compatibility extension, absent from public Carbon; the field is the base's no-op crossFadeCurve.
    [ be.ATTR, "crossFadeCurve", be.READWRITE | be.PERSIST ]
  ]
})
export class EveSmartLightAttributeModifierBucket extends EveSmartLightBaseAttributeModifier
{

  /** m_attributeModifiers (PIEveSmartLightGroupAttributeModifierVector) [READ, PERSIST, NOTIFY] */


  @type.list("IEveSmartLightGroupAttributeModifier")
  attributeModifiers = new BlueList(IEveSmartLightGroupAttributeModifier);

  /** m_name (std::string) [READWRITE, PERSIST] */

  @type.string
  name = "bucket";

  /**
   * Keeps the interface's empty optional controller hook (IEveSmartLightGroupAttributeModifier.h:15).
   *
   * @delegates IEveSmartLightGroupAttributeModifier#SetControllerVariable
   * @adapted JavaScript has one superclass; delegates the secondary Carbon base explicitly.
   * @carbon
   * @param {string} name
   * @param {number} value
   * @returns {void}
   */
  SetControllerVariable(name, value)
  {
    return IEveSmartLightGroupAttributeModifier.prototype.SetControllerVariable.call(this, name, value);
  }

  /**
   * Toggles the bucket, resetting the children only on an actual state change
   * (EveSmartLightAttributeModifierBucket.cpp:13-21).
   *
   * @implemented
   * @carbon
   */

  SetActive(isActive)
  {
    this._isChangingActivation = isActive !== this.active;
    if (this._isChangingActivation)
    {
      this.ResetPlayTime(isActive);
    }
    this.active = isActive;
  }

  /**
   * Bucket override: resetting play time cascades to the children instead of
   * touching the bucket's own timers
   * (EveSmartLightAttributeModifierBucket.cpp:23-26).
   *
   * @implemented
   * @carbon
   */

  ResetPlayTime(active)
  {
    this.ResetChildren(active);
  }

  /**
   * Fans the inherited color set out to the child modifiers (EveSmartLightAttributeModifierBucket.cpp:28-34).
   *
   * @implemented
   * @carbon
   */

  SetInheritProperties(colorSet)
  {
    for (const attributeModifier of this.attributeModifiers)
    {
      attributeModifier.SetInheritProperties(colorSet);
    }
  }

  /**
   * Advances the bucket's crossfade, then updates the children with the
   * compounded multiplier (EveSmartLightAttributeModifierBucket.cpp:36-45).
   *
   * @implemented
   * @carbon
   */

  UpdateSyncronous(updateContext, params, activationMultiplier)
  {
    this.UpdateActivationStrength(activationMultiplier, updateContext.GetDeltaT());
    const childMultiplier = activationMultiplier * this.finalAttributeMultiplier;

    for (const attributeModifier of this.attributeModifiers)
    {
      attributeModifier.UpdateSyncronous(updateContext, params, childMultiplier);
    }
  }

  /**
   * Runs the child modifiers with the bucket's per-placement activation
   * strength folded in (EveSmartLightAttributeModifierBucket.cpp:47-55).
   *
   * @implemented
   * @carbon
   */

  ProcessAttributeModifier(attribute, placement, entityPosition, entityDirection, modifierStrength)
  {
    const activationStrength = this.GetActivationStrength(placement) * modifierStrength;

    for (const attributeModifier of this.attributeModifiers)
    {
      attributeModifier.ProcessAttributeModifier(attribute, placement, entityPosition, entityDirection, activationStrength);
    }
  }

  /**
   * Resets children that cast to EveSmartLightBaseAttributeModifier; a child becomes
   * active only when the parent request and bucket state agree
   * (EveSmartLightAttributeModifierBucket.cpp:57-67).
   *
   * @implemented
   * @carbon
   */

  ResetChildren(parentActive = true)
  {
    for (const attributeModifier of this.attributeModifiers)
    {
      const attributeMod = BeClasses.DynamicCast(attributeModifier, EveSmartLightBaseAttributeModifier);
      if (attributeMod)
      {
        const isActive = parentActive && this.active;
        attributeMod.ResetPlayTime(isActive);
      }
    }
  }

}
