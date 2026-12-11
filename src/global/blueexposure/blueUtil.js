// Source: blueexposure/include/BlueUtil.h:39-50 (BeMapMemberOffset, BLUEMAPMEMBEROFFSET, BLUEMAPMEMBER)
// Source: blueexposure/BlueUtil.cpp:70-82 (BeMapMemberOffset)
// Source: blueexposure/include/BlueUtil.h:54-77, blueexposure/BlueUtil.cpp:86-137 (BeTimer)
//
// Carbon's BlueUtil helpers that the readers, writers and copier share, and the timer TriDevice's frame time reads.
// The rest of BlueUtil (the debug repr) has no caller here.

/**
 * Where a member's value is stored in an object: Carbon's `BeMapMemberOffset(obj, var, typeinfo, xtraoffs)`, which
 * adds the row's `mOffset` to the object's root address and returns the member as a `Be::Var*`. Read and write the
 * value as `holder[entry.slot]`.
 *
 * Carbon: BeMapMemberOffset (blueexposure/BlueUtil.cpp:70-82)
 *
 * @adapted JavaScript has no offsets, so `typeinfo` and `xtraoffs` go: a member is found by its row's key, and an
 *   element row (`index` 0 or more) by its index in the array member it names. It returns the object that holds the
 *   value, and the row's `slot` is the key in it. The object is its own root: JavaScript has no interface offsets
 *   (`GetRootObject`).
 * @param {object} object The object.
 * @param {import("./VarEntry.js").VarEntry} entry The member's row.
 * @returns {*} The holder of the member's value: the object, or for an element row the array member.
 */
export function beMapMemberOffset(object, entry)
{
  return entry.index < 0 ? object : object[entry.key];
}

/**
 * A performance timer: the time since it was made or last reset.
 *
 * Carbon: BeTimer (blueexposure/include/BlueUtil.h:54-77)
 *
 * @adapted Timed by `performance.now()`, in milliseconds, where Carbon reads `CcpGetTimestamp` over its frequency.
 *   LogTime, GetTime and GetCycles have no caller here.
 */
export class BeTimer
{
  /** @type {number} mStart (h:75): when the timer was last reset, in `performance.now()` milliseconds. */
  mStart = 0;

  /** @type {string|null} mMsg (h:76): the label LogTime prints. */
  mMsg = null;

  /**
   * Starts the timer (cpp:89-93).
   * @param {string|null} [msg=null] The label LogTime prints.
   */
  constructor(msg = null)
  {
    this.mMsg = msg;
    this.Reset();
  }

  /**
   * Restarts the timer (cpp:96-99).
   * @returns {void}
   */
  Reset()
  {
    this.mStart = performance.now();
  }

  /**
   * The seconds since the last reset (cpp:134-137).
   * @returns {number}
   */
  GetSeconds()
  {
    return (performance.now() - this.mStart) / 1000;
  }
}
