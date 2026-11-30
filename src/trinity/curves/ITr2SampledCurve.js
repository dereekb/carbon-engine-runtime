import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Curves/ITr2SampledCurve.h:9-25 (trinity a0d47196)
import { meta } from "#schema";
import { exposure as be } from "#be";


/**
 * A keyed curve that can be sampled at any time without moving its current value, looking its keys up from the
 * caller's segment caches. A caller sampling a shared curve at times of its own - a time offset binding - so finds
 * its keys as quickly as the curve's own UpdateValue does, without the two evicting each other's cached segments.
 *
 * Carbon's `Tr2CurveChannelSegments` (`std::array<size_t, 4>`, ITr2SampledCurve.h:12) is a plain four-element
 * number array: one key segment cache per channel, owned by whoever samples. Curves built from scalar channel curves
 * (Tr2CurveVector3, Tr2CurveColor, Tr2CurveEulerRotation) use element i for channel i; others use the first.
 */
export class ITr2SampledCurve extends IRoot
{
  /**
   * The value at time, laid out from x as in the curve's currentValue: a scalar fills x, a vector xyz, a quaternion
   * or color all four.
   * Native signature: Vector4 SampleValue(double time, Tr2CurveChannelSegments& segmentCaches) const = 0.
   * JavaScript writes the caller's vec4 and returns it where Carbon returns a Vector4 by value.
   *
   * @abstract
   * @param {number} _time Time in seconds.
   * @param {number[]} _segmentCaches The caller's four key segment caches, updated in place.
   * @param {Float32Array} _out Caller-owned Vector4.
   * @returns {Float32Array} The caller-owned Vector4.
   * @carbon
   */
  SampleValue(_time, _segmentCaches, _out)
  {
  }
}

meta.decorateMethod(ITr2SampledCurve, "SampleValue", meta.abstract);
be.interface({
  name: "ITr2SampledCurve",
  inherit: [ IRoot ]
})(ITr2SampledCurve);
