import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Include/ITr2ValueBinding.h:9-20 (trinity a0d47196)
import { meta } from "#schema";
import { exposure as be } from "#be";


/**
 * Contract for applying a value binding. Carbon derives this interface from
 * IRoot; JavaScript uses a plain registered interface without model behavior.
 */
export class ITr2ValueBinding extends IRoot
{
  /**
   * Copies the bound value to its destination.
   * Native signature: void CopyValue() = 0.
   *
   * @abstract
   * @returns {void}
   * @carbon
   */
  CopyValue()
  {
  }

  /**
   * Copies the value for a curve set applying its bindings at the given time. Bindings that don't depend on that
   * time copy their source as it stands.
   * Carbon: ITr2ValueBinding::CopyValueAt (trinity/trinity/include/ITr2ValueBinding.h:14-19)
   *
   * @implemented
   * @param {import("./TriCurveSetTime.js").TriCurveSetTime} _time The curve set's time.
   * @returns {void}
   * @carbon
   */
  CopyValueAt(_time)
  {
    this.CopyValue();
  }
}

meta.decorateMethod(ITr2ValueBinding, "CopyValue", meta.abstract);
be.interface({
  name: "ITr2ValueBinding",
  inherit: [ IRoot ]
})(ITr2ValueBinding);
