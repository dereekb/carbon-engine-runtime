/** @typedef {import("../blueexposure/BlueWeakHelper.js").BlueWeakHelper} BlueWeakHelper */

/**
 * A graph object's runtime state, held in its `__cjs` field and created only when something needs
 * it (CjsGraph.getState). An object with none has never been asked and is alive.
 *
 * Carbon keeps no such record: a C++ object ends with its last reference. It is never a member, so no value operation reads, copies, clones or saves it.
 */
export class CjsGraphState
{

  /**
   * Where the object is in its life, a CjsGraphState.State.
   * @type {number}
   */
  state = CjsGraphState.State.ACTIVE;

  /**
   * Whether the object is prepared; kept apart from `state`, which it never changes.
   * @type {boolean}
   */
  prepared = false;

  /**
   * The object's session identity, 0 until it is first asked for. Never saved.
   * @type {number}
   */
  guid = 0;

  /**
   * The weak references registered with the object, null until the first one: Carbon's `BlueWeakAdapter::mWeak`
   * (blueexposure/include/BlueWeakRef.h:86), which every weak-capable object holds. Kept here so no object gains a
   * field.
   * @type {?BlueWeakHelper}
   */
  weak = null;

  /**
   * The object's script wrapper, null until one is made: Carbon's `BlueLockData::mWrapper`
   * (blueexposure/include/IBlueClasses.h:111-115), held beside every Blue object. Blue's wrapper keeps one per object
   * through it.
   * @type {?object}
   */
  wrapper = null;

  /**
   * A root's last walk cost in milliseconds, 0 until it is first walked: the scheduler compares it with what is
   * left of the frame before it lets a whole walk run (docs projects/blue-traversal-scheduler.md § `blue.scheduler`).
   * Never saved.
   * @type {number}
   */
  walkCost = 0;

  /**
   * The values of `state` (docs projects/blue-lifetime-plan.md § The object state): INDESTRUCTIBLE lives the whole
   * session; ACTIVE is alive; PENDING waits on the desMan for a claims walk; DESTRUCTED has ended, or is ending.
   * @enum {number}
   */
  static State = Object.freeze({
    INDESTRUCTIBLE: -1,
    ACTIVE: 0,
    PENDING: 1,
    DESTRUCTED: 2
  });

  /** Stable class identity. */
  static className = "CjsGraphState";

}
