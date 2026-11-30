// Source: trinity/trinity/include/Tr2Curve.h
import { meta } from "#schema";
import { ITriFunction } from "#blue";
import { Tr2CurveBase } from "./Tr2CurveBase.js";


/**
 * Carbon's `Tr2Curve<Key, KeyList, KeyValue>`: a Tr2CurveBase that is also an ITriFunction, whose UpdateValue samples
 * the curve into its current value. It is not exposed to Blue. Its constructor only passes the template's KeyValue on
 * (Tr2Curve.h:117-120), so JavaScript's default constructor does.
 *
 * Carbon: Tr2Curve (trinity/trinity/include/Tr2Curve.h:112-128)
 *
 * @carbon
 */
@meta.define({
  name: "Tr2Curve",
  // Tr2Curve.h:113-114: the C++ base list, in Carbon's order.
  inherit: [ Tr2CurveBase, ITriFunction ]
})
export class Tr2Curve extends Tr2CurveBase
{
  /**
   * Samples the curve at a time into the current value (Tr2Curve.h:124-127).
   *
   * @implemented
   * @param {number} time The time in seconds.
   * @returns {void}
   * @carbon
   */
  UpdateValue(time)
  {
    this.GetValueAt(time, this.currentValue);
  }

  /**
   * Resets the function; Carbon's default body is empty.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITriFunction#Reset
   */
  Reset()
  {
    return ITriFunction.prototype.Reset.call(this);
  }
}
