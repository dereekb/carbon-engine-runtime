// Source: trinity/trinity/include/TriCurveSetTime.h (trinity a0d47196)
import { meta } from "#schema";


/**
 * The time a curve set is applying its bindings at, together with the looped range it plays in, so that a binding
 * can sample its source at an offset from that time without knowing how the curve set keeps time.
 *
 * Carbon: TriCurveSetTime (trinity/trinity/include/TriCurveSetTime.h:31-45)
 *
 * @carbon
 */
export class TriCurveSetTime
{
  /** time (double, TriCurveSetTime.h:33). */
  time = 0;

  /** looped (bool, TriCurveSetTime.h:34). */
  looped = false;

  /** rangeMin (double, TriCurveSetTime.h:35). */
  rangeMin = 0;

  /** rangeMax (double, TriCurveSetTime.h:36). */
  rangeMax = 0;

  /**
   * The curve set's time shifted back by offset seconds, wrapped into the looped range if there is one.
   * Carbon: TriCurveSetTime::Shifted (trinity/trinity/include/TriCurveSetTime.h:40-44)
   *
   * @implemented
   * @param {number} offset Seconds to shift back by (Carbon's float).
   * @returns {number} The shifted time.
   */
  Shifted(offset)
  {
    const shifted = this.time - offset;
    return this.looped ? TriCurveSetTime.wrapTimeIntoRange(shifted, this.rangeMin, this.rangeMax) : shifted;
  }

  /**
   * Wraps time into [rangeMin, rangeMax), so a time before the start of a looped range comes round from its end
   * instead of walking off it. A degenerate range collapses to its start.
   *
   * Carbon: WrapTimeIntoRange (trinity/trinity/include/TriCurveSetTime.h:12-26), a free function in the header this
   * class owns, shared with TriCurveSet.
   *
   * @implemented
   * @param {number} time Time in seconds.
   * @param {number} rangeMin Start of the range in seconds.
   * @param {number} rangeMax End of the range in seconds.
   * @returns {number} The wrapped time.
   */
  static wrapTimeIntoRange(time, rangeMin, rangeMax)
  {
    const span = rangeMax - rangeMin;
    if (span <= 0)
    {
      return rangeMin;
    }

    // JavaScript's % has std::fmod's sign and magnitude.
    let wrapped = (time - rangeMin) % span;
    if (wrapped < 0)
    {
      wrapped += span;
    }
    return wrapped + rangeMin;
  }
}

meta.define({
  name: "TriCurveSetTime"
})(TriCurveSetTime);
