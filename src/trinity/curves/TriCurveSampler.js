// Source: trinity/trinity/Curves/TriCurveSampler.h (trinity a0d47196)
// Source: trinity/trinity/Curves/TriCurveSampler.cpp (trinity a0d47196)
import { meta } from "#schema";
import { blue, BlueClasses, ITriScalarFunction, ITriVectorFunction, ITriQuaternionFunction, ITriColorFunction } from "#blue";
import { VARTYPE } from "#consts/blue";
import { ITr2SampledCurve } from "./ITr2SampledCurve.js";


/**
 * Samples a typed curve's value at any time without moving the curve's current value - so a curve shared with
 * others, or one that fires events as it advances, is unaffected.
 *
 * Keyed curves (ITr2SampledCurve) are sampled through key segment caches of the sampler's own, so a binding sampling
 * a shared curve at its offset time finds its keys as quickly as if it had a copy of the curve, and leaves the
 * curve's own caches to the curve's own UpdateValue. Other curves are sampled through their function interface.
 *
 * Holds a curve found once, so it must be found again whenever the source changes.
 *
 * Carbon: TriCurveSampler (trinity/trinity/Curves/TriCurveSampler.h:22-59)
 *
 * @carbon
 */
@meta.define({
  name: "TriCurveSampler"
})
export class TriCurveSampler
{
  /** m_kind (Kind, TriCurveSampler.h:49). */
  _kind = TriCurveSampler.Kind.None;

  /** m_segments (Tr2CurveChannelSegments, TriCurveSampler.h:50): the sampler's own key segment caches. */
  _segments = [ 0, 0, 0, 0 ];

  /** m_curve (TriCurveSampler.h:51-58): Carbon's union of interface pointers, the one curve that _kind names. */
  _curve = null;

  /**
   * Carbon's `explicit operator bool` (TriCurveSampler.h:29-32), which JavaScript cannot overload: whether a curve
   * was found.
   *
   * @renamed operator bool
   * @returns {boolean} Whether the sampler holds a curve.
   */
  IsValid()
  {
    return this._kind !== TriCurveSampler.Kind.None;
  }

  /**
   * The curve's value at time, laid out from x as in its currentValue: a scalar fills x, a vector xyz, a quaternion
   * or color all four.
   * Carbon: TriCurveSampler::Sample (trinity/trinity/Curves/TriCurveSampler.cpp:53-80)
   *
   * @adapted writes the caller's vec4 and returns it, where Carbon returns a Vector4 by value.
   * @param {number} time Time in seconds.
   * @param {Float32Array} out Caller-owned Vector4.
   * @returns {Float32Array} The caller-owned Vector4.
   */
  Sample(time, out)
  {
    switch (this._kind)
    {
      case TriCurveSampler.Kind.Keyed:
        return this._curve.SampleValue(time, this._segments, out);
      case TriCurveSampler.Kind.Scalar:
        out[0] = this._curve.GetValueAt(time);
        out[1] = 0;
        out[2] = 0;
        out[3] = 0;
        return out;
      case TriCurveSampler.Kind.Vector:
        this._curve.GetValueAt(time, out);
        out[3] = 0;
        return out;
      case TriCurveSampler.Kind.Quaternion:
        return this._curve.GetValueAt(time, out);
      case TriCurveSampler.Kind.Color:
        return this._curve.GetValueAt(time, out);
      case TriCurveSampler.Kind.None:
        break;
    }
    out[0] = 0;
    out[1] = 0;
    out[2] = 0;
    out[3] = 0;
    return out;
  }

  /**
   * A sampler for source when valueEntry is its value attribute - a scalar, vector, quaternion or color curve - or
   * an empty sampler otherwise.
   * Carbon: TriCurveSampler::Find (trinity/trinity/Curves/TriCurveSampler.cpp:8-51)
   *
   * @implemented
   * @param {object} source The binding's source object.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} valueEntry The source attribute's row.
   * @returns {TriCurveSampler} The sampler, empty when source cannot be sampled.
   */
  static find(source, valueEntry)
  {
    const sampler = new TriCurveSampler();
    const silent = BlueClasses.BLUEQIOPT.BEQI_SILENT;

    const keyed = blue.classes.QueryThisInterface(source, ITr2SampledCurve, source.constructor, silent);
    if (keyed)
    {
      sampler._kind = TriCurveSampler.Kind.Keyed;
      sampler._curve = keyed;
    }
    else if (valueEntry.type === VARTYPE.FLOAT)
    {
      const scalar = blue.classes.QueryThisInterface(source, ITriScalarFunction, source.constructor, silent);
      if (scalar)
      {
        sampler._kind = TriCurveSampler.Kind.Scalar;
        sampler._curve = scalar;
      }
    }
    else if (valueEntry.type === VARTYPE.FLOATARRAY && valueEntry.GetFloatArraySize() === 3)
    {
      const vector = blue.classes.QueryThisInterface(source, ITriVectorFunction, source.constructor, silent);
      if (vector)
      {
        sampler._kind = TriCurveSampler.Kind.Vector;
        sampler._curve = vector;
      }
    }
    else if (valueEntry.type === VARTYPE.FLOATARRAY && valueEntry.GetFloatArraySize() === 4)
    {
      const quaternion = blue.classes.QueryThisInterface(source, ITriQuaternionFunction, source.constructor, silent);
      if (quaternion)
      {
        sampler._kind = TriCurveSampler.Kind.Quaternion;
        sampler._curve = quaternion;
      }
      else
      {
        const color = blue.classes.QueryThisInterface(source, ITriColorFunction, source.constructor, silent);
        if (color)
        {
          sampler._kind = TriCurveSampler.Kind.Color;
          sampler._curve = color;
        }
      }
    }

    return sampler;
  }

  /**
   * Carbon's private `enum class Kind : uint8_t` (TriCurveSampler.h:39-47): which interface m_curve holds.
   */
  static Kind = Object.freeze({
    None: 0,
    Keyed: 1,
    Scalar: 2,
    Vector: 3,
    Quaternion: 4,
    Color: 5
  });
}
