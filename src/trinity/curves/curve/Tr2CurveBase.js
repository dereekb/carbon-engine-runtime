// Source: trinity/trinity/include/Tr2Curve.h
import { meta } from "#schema";
import { IInitialize, ITriCurveLength } from "#blue";
import { Interpolation } from "../../generated/include/enums.js";


/**
 * Carbon's keyed curve template `Tr2CurveBase<Key, KeyList, KeyValue>`: a sorted key list between a start and an end
 * value over a length in seconds, sampled with a cached segment walk. The instantiating class supplies Sort,
 * Interpolate and AddKey_. It is not exposed to Blue; the instantiating class maps its members and methods.
 *
 * The template parameters are not JavaScript types. KeyValue becomes the constructor argument: the math type (such as
 * `mat4`) whose `copy` stands in for Carbon's assignment of a value. Key and KeyList are only the instantiating class's
 * member types, so it declares `keys`, `startValue`, `currentValue` and `endValue` again with their types.
 *
 * Carbon: Tr2CurveBase (trinity/trinity/include/Tr2Curve.h:34-110)
 *
 * @carbon
 */
@meta.define({
  name: "Tr2CurveBase",
  // Tr2Curve.h:35-36: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, ITriCurveLength ]
})
export class Tr2CurveBase extends IInitialize
{
  /**
   * m_reversed (bool).
   * @type {boolean}
   * @carbon
   */
  reversed = false;

  /**
   * m_cycle (bool).
   * @type {boolean}
   * @carbon
   */
  cycle = false;

  /**
   * m_length (float): the curve's length in seconds.
   * @type {number}
   * @carbon
   */
  length = 0;

  /**
   * m_localTime (float): the time GetValueAt last sampled, after scale, offset, cycle and reverse.
   * @type {number}
   * @carbon
   */
  localTime = 0;

  /**
   * m_name (std::string).
   * @type {string}
   * @carbon
   */
  name = "";

  /**
   * m_timeOffset (float): internal time offset.
   * @type {number}
   * @carbon
   */
  timeOffset = 0;

  /**
   * m_timeScale (float): internal time scale.
   * @type {number}
   * @carbon
   */
  timeScale = 1;

  /**
   * m_startValue (KeyValue); the instantiating class declares it with its type.
   * @type {*}
   * @carbon
   */
  startValue = null;

  /**
   * m_currentValue (KeyValue); the instantiating class declares it with its type.
   * @type {*}
   * @carbon
   */
  currentValue = null;

  /**
   * m_endValue (KeyValue); the instantiating class declares it with its type.
   * @type {*}
   * @carbon
   */
  endValue = null;

  /**
   * m_interpolation (unsigned int): the interpolation new keys take.
   * @type {number}
   * @carbon
   */
  interpolation = Interpolation.LINEAR;

  /**
   * m_keys (KeyList); the instantiating class declares it with its type.
   * @type {*}
   * @carbon
   */
  keys = null;

  /**
   * m_currentKeyIdx (int): index of the current key in the list.
   * @type {number}
   * @carbon
   */
  currentKeyIdx = 0;

  /**
   * m_lastKey (Key*): start key of the cached segment.
   * @type {*}
   * @carbon
   */
  lastKey = null;

  /**
   * m_nextKey (Key*): end key of the cached segment.
   * @type {*}
   * @carbon
   */
  nextKey = null;

  /**
   * m_startOfSegment (float).
   * @type {number}
   * @carbon
   */
  startOfSegment = 0;

  /**
   * m_endOfSegment (float).
   * @type {number}
   * @carbon
   */
  endOfSegment = 0;

  /**
   * The KeyValue template parameter: the math type whose `copy( out, value )` assigns a value.
   * @type {{ copy: function(*, *): * }|null}
   */
  _keyValueType = null;

  /**
   * Carbon's constructor (Tr2Curve.h:139-156); the member defaults above are its values. `lockobj` only parent-locks
   * m_keys, which JavaScript does not need.
   *
   * @adapted a C++ template parameter is not a JavaScript type: KeyValue is this argument, and each assignment of a
   *   KeyValue is its `copy`, as a JavaScript matrix or vector is a reference.
   * @param {{ copy: function(*, *): * }} KeyValue The value's math type, such as `mat4`.
   */
  constructor(KeyValue)
  {
    super();
    this._keyValueType = KeyValue;
  }

  /**
   * Sorts the keys; nothing else (Tr2Curve.h:132-137).
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    this.Sort();
    return true;
  }

  /**
   * The curve's length in seconds (Tr2Curve.h:47-50).
   *
   * @implemented
   * @returns {number} m_length.
   * @carbon
   */
  Length()
  {
    return this.length;
  }

  /**
   * The value at a time (Tr2Curve.h:78-81).
   *
   * @adapted Carbon returns KeyValue by value; a JavaScript matrix or vector is a reference, so the value is copied
   *   into out.
   * @param {number} time The time in seconds.
   * @param {*} out Receives the value.
   * @returns {*} out.
   * @carbon
   */
  GetValue(time, out)
  {
    return this.GetValueAt(time, out);
  }

  /**
   * The value at a time (Tr2Curve.h:331-437): NaN is zero; the time is scaled and offset; at or before zero, or on a
   * curve of no length, the start value; past the length, cycled, or else the end value (the start value when
   * reversed); reversed time runs back from the length. The keys are then walked from the cached segment, and the
   * instantiating class interpolates between the segment's keys (null at the curve's ends).
   *
   * @adapted Carbon returns KeyValue by value; a JavaScript matrix or vector is a reference, so the value is copied
   *   into out.
   * @param {number} time The time in seconds.
   * @param {*} out Receives the value.
   * @returns {*} out.
   * @carbon
   */
  GetValueAt(time, out)
  {
    if (Number.isNaN(time))
    {
      time = 0;
    }

    time = time / this.timeScale - this.timeOffset;

    if (this.length <= 0 || time <= 0)
    {
      return this._keyValueType.copy(out, this.startValue);
    }

    if (time > this.length)
    {
      if (this.cycle)
      {
        time = time % this.length;
      }
      else
      {
        return this._keyValueType.copy(out, this.reversed ? this.startValue : this.endValue);
      }
    }

    if (this.reversed)
    {
      time = this.length - time;
    }

    this.localTime = Math.fround(time);

    const keys = this.keys;
    if (!keys.length)
    {
      this.Interpolate(out, null, null);
    }
    else if ((this.lastKey || this.nextKey) && time > this.startOfSegment && time <= this.endOfSegment)
    {
      // The time is within the cached segment.
      this.Interpolate(out, this.lastKey, this.nextKey);
    }
    else
    {
      let startKey = keys[0];
      let endKey = keys[keys.length - 1];
      if (time <= startKey.time)
      {
        // Between the start of the curve and the first key.
        this.startOfSegment = 0;
        this.endOfSegment = startKey.time;
        this.currentKeyIdx = 0;
        this.lastKey = null;
        this.nextKey = startKey;
        this.Interpolate(out, null, startKey);
      }
      else if (time >= endKey.time)
      {
        // Between the last key and the end of the curve.
        this.startOfSegment = endKey.time;
        this.endOfSegment = this.length;
        this.currentKeyIdx = 0;
        this.lastKey = endKey;
        this.nextKey = null;
        this.Interpolate(out, endKey, null);
      }
      else
      {
        // Bug (Tr2Curve.h:409; Carbon known defect CE-286): currentKeyIdx can be stale past the keys after RemoveKey, so
        // C++ reads past the keys (undefined behaviour) and ours throws a TypeError on startKey.time; see RemoveKey.
        startKey = keys[this.currentKeyIdx];
        // If the cache is wrong, start from the beginning.
        if (startKey.time > time)
        {
          startKey = keys[0];
          this.currentKeyIdx = 0;
        }

        endKey = keys[this.currentKeyIdx + 1];
        for (let i = this.currentKeyIdx; i < keys.length - 1; ++i)
        {
          if (startKey.time <= time && endKey.time > time)
          {
            break;
          }
          ++this.currentKeyIdx;
          startKey = endKey;
          endKey = keys[this.currentKeyIdx + 1];
        }
        this.startOfSegment = startKey.time;
        this.endOfSegment = endKey.time;
        this.lastKey = startKey;
        this.nextKey = endKey;
        this.Interpolate(out, startKey, endKey);
      }
    }
    return out;
  }

  /**
   * A key's value, or the end value when the index is past the keys (Tr2Curve.h:273-281). Carbon returns a const
   * reference, so this is the key's own value; JavaScript cannot say const, so callers must not write through it.
   *
   * @implemented
   * @param {number} idx The key index (unsigned int: a negative number is past the keys, as C++ converts it).
   * @returns {*} The value.
   * @carbon
   */
  GetKeyValue(idx)
  {
    idx >>>= 0;
    if (idx < this.keys.length)
    {
      return this.keys[idx].value;
    }
    return this.endValue;
  }

  /**
   * Sets a key's value; nothing past the keys (Tr2Curve.h:283-290).
   *
   * @implemented
   * @param {number} idx The key index (unsigned int).
   * @param {*} value The value, copied.
   * @returns {void}
   * @carbon
   */
  SetKeyValue(idx, value)
  {
    idx >>>= 0;
    if (idx < this.keys.length)
    {
      this._keyValueType.copy(this.keys[idx].value, value);
    }
  }

  /**
   * A key's time, or the length when the index is past the keys (Tr2Curve.h:292-300).
   *
   * @implemented
   * @param {number} idx The key index (unsigned int).
   * @returns {number} The time.
   * @carbon
   */
  GetKeyTime(idx)
  {
    idx >>>= 0;
    if (idx < this.keys.length)
    {
      return this.keys[idx].time;
    }
    return this.length;
  }

  /**
   * Sets a key's time without sorting; nothing past the keys (Tr2Curve.h:302-309).
   *
   * @implemented
   * @param {number} idx The key index (unsigned int).
   * @param {number} time The time (float).
   * @returns {void}
   * @carbon
   */
  SetKeyTime(idx, time)
  {
    idx >>>= 0;
    if (idx < this.keys.length)
    {
      this.keys[idx].time = Math.fround(time);
    }
  }

  /**
   * A key's interpolation, or the curve's when the index is past the keys (Tr2Curve.h:312-320).
   *
   * @implemented
   * @param {number} idx The key index (unsigned int).
   * @returns {number} The interpolation.
   * @carbon
   */
  GetKeyInterpolation(idx)
  {
    idx >>>= 0;
    if (idx < this.keys.length)
    {
      return this.keys[idx].interpolation;
    }
    return this.interpolation;
  }

  /**
   * Sets a key's interpolation; nothing past the keys (Tr2Curve.h:322-329).
   *
   * @implemented
   * @param {number} idx The key index (unsigned int).
   * @param {number} interp The interpolation.
   * @returns {void}
   * @carbon
   */
  SetKeyInterpolation(idx, interp)
  {
    idx >>>= 0;
    if (idx < this.keys.length)
    {
      this.keys[idx].interpolation = interp;
    }
  }

  /**
   * The number of keys (Tr2Curve.h:92-95).
   *
   * @implemented
   * @returns {number} The count.
   * @carbon
   */
  GetKeyCount()
  {
    return this.keys.length;
  }

  /**
   * The curve's name (Tr2Curve.h:158-162).
   *
   * @implemented
   * @returns {string} m_name.
   * @carbon
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the curve's name (Tr2Curve.h:164-168).
   *
   * @implemented
   * @param {string} name The name.
   * @returns {void}
   * @carbon
   */
  SetName(name)
  {
    this.name = name;
  }

  /**
   * Adds a key at a time, or sets the value already there (Tr2Curve.h:184-271). Time zero is the start value and the
   * length the end value. On a curve with no keys, a time past the length moves the end there, keeping the old end as
   * a key when the curve had a length; a time inside it adds the first key. Otherwise a key at the same time takes
   * the value, or a new key is added and the keys sorted.
   *
   * @implemented
   * @param {number} time The key time (float).
   * @param {*} value The value, copied.
   * @returns {number} The index of the added or updated key, or -1 when none was added.
   * @carbon
   */
  AddKey(time, value)
  {
    time = Math.fround(time);
    let keyIndex = -1;

    // Key at zero is the start point.
    if (time === 0)
    {
      this._keyValueType.copy(this.startValue, value);
      return keyIndex;
    }

    // Time at the end point is the end key.
    if (time === this.length)
    {
      this._keyValueType.copy(this.endValue, value);
      return keyIndex;
    }

    const keys = this.keys;
    if (!keys.length)
    {
      if (time > this.length)
      {
        if (this.length > 0)
        {
          // A new key at the current end point, with its value.
          this._AddKey_(this.length, this.endValue);
          keyIndex = 0;
        }

        this.length = time;
        this._keyValueType.copy(this.endValue, value);

        // A curve of no length has only moved its end.
        if (keyIndex === -1)
        {
          return keyIndex;
        }
      }
      else
      {
        // Between the start and the end.
        this._AddKey_(time, value);
        return 0;
      }
    }
    else
    {
      // A key at the same time is updated, not added.
      for (let i = 0; i < keys.length; ++i)
      {
        if (keys[i].time === time)
        {
          this._keyValueType.copy(keys[i].value, value);
          return i;
        }
      }

      this._AddKey_(time, value);
      const key = keys[keys.length - 1];
      this.Sort();
      keyIndex = keys.FindKey(key);
    }

    this.lastKey = null;
    this.nextKey = null;

    return keyIndex;
  }

  /**
   * Removes a key and sorts; nothing past the keys (Tr2Curve.h:170-182).
   *
   * Bug (Tr2Curve.h:170-182, :409; Carbon known defect CE-286): m_currentKeyIdx is written only by the constructor
   * (Tr2Curve.h:151) and inside GetValueAt (:393, :402, :414, :424); RemoveKey clears m_lastKey and m_nextKey only, and
   * Sort (Tr2BoneMatrixCurve.cpp:82-108) does not touch it either. So once keys are removed, a later GetValueAt whose
   * time falls inside the keys can read m_keys[m_currentKeyIdx] past the end. C++ reads past the keys (undefined
   * behaviour); ours reads undefined and GetValueAt throws a TypeError there. Reproduced as far as JavaScript can.
   *
   * @implemented
   * @param {number} idx The key index (unsigned int: a negative number is past the keys, so the list's -1 clear is not
   *   reached).
   * @returns {void}
   * @carbon
   */
  RemoveKey(idx)
  {
    const numKeys = this.keys.length;
    idx >>>= 0;
    if (numKeys && idx < numKeys)
    {
      this.keys.Remove(idx);
      this.Sort();

      this.lastKey = null;
      this.nextKey = null;
    }
  }

  /**
   * Sorts the keys (Tr2Curve.h:104).
   *
   * @abstract
   * @returns {void}
   * @carbon
   */
  @meta.abstract
  Sort()
  {
  }

  /**
   * Writes the value between two keys into out; either key is null at the curve's ends (Tr2Curve.h:106).
   *
   * @abstract
   * @param {*} _out Receives the value.
   * @param {*} _startKey The segment's start key, or null.
   * @param {*} _endKey The segment's end key, or null.
   * @returns {*} out.
   * @carbon
   */
  @meta.abstract
  Interpolate(_out, _startKey, _endKey)
  {
  }

  /**
   * Appends a key, unsorted (Tr2Curve.h:108-109, private).
   *
   * @abstract
   * @param {number} _time The key time.
   * @param {*} _value The value.
   * @returns {void}
   * @carbon
   */
  @meta.abstract
  _AddKey_(_time, _value)
  {
  }
}
