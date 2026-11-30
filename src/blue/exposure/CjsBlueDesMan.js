// Ours: `blue.desMan`, the destruction manager (docs projects/blue-lifetime-plan.md § `blue.desMan`; the design
// is the graph methods review § 3). Nothing calls it yet: neither Blue, the graph doors nor any scene hand it
// objects, and Blue's pump does not run its pass.
import { CjsGraph } from "../../global/graph/CjsGraph.js";

/**
 * Hints a caller gives `Destruct`. Both are trusted, not checked (review round 3, point 7).
 *
 * @typedef {object} CjsBlueDesManHints
 * @property {object} [scene] The scene the parent's tree belongs to; a child whose parent is this scene is a root.
 * @property {object} [root] The file root the child belongs to; a child that is this root is a root.
 */

/**
 * `CjsBlueDesMan` - the one way an object ends. Carbon ends an object when its last reference goes; JavaScript
 * counts none, so a removed object waits here, marked PENDING in its `__cjs`, until a whole claims walk has had
 * the chance to reach it. A walk, or a holder in a scene that uses it, clears the mark (`Claim`). The pass ends
 * what is still marked, within its time limit, as Carbon's pending deletes run within theirs; Blue's pump would
 * run it at the end of each frame, where Carbon's does (blue/src/BlueOS.cpp:763). A root ends at once.
 *
 * The state lives in `__cjs.state` beside the graph's own values: ACTIVE and DESTRUCTED are the graph's ALIVE and
 * DESTRUCTED, and PENDING shares DESTRUCTING's value, so `IsDestructed` reads a pending object as ended.
 *
 * Modelled on: BlueClasses::ProcessPendingDeletes (blueexposure/BlueClasses.cpp:518-561)
 */
export class CjsBlueDesMan
{
  /**
   * The states an object's `__cjs.state` holds (blue-lifetime-plan.md § The object state).
   * @enum {number}
   */
  static State = Object.freeze({
    INDESTRUCTIBLE: -1,
    ACTIVE: 0,
    PENDING: 1,
    DESTRUCTED: 2
  });

  /**
   * Carbon's `m_maxTimeForPendingDeletes` (BlueClasses.h:156, 1 ms at BlueClasses.cpp:241): milliseconds a pass
   * may spend. Zero or less is no limit. The scheduler sets it.
   * @type {number}
   */
  maxTimeForPendingDeletes = 1;

  /**
   * Carbon's `m_maxPendingDeletes` (BlueClasses.h:159, 10000 at BlueClasses.cpp:242): above this many still
   * pending, a pass keeps ending past its time limit.
   * @type {number}
   */
  maxPendingDeletes = 10000;

  /**
   * Objects marked pending, oldest first: Carbon's pending delete list (BlueClasses.cpp:58-62). An entry that was
   * claimed or ended since stays until a pass reaches it.
   * @type {object[]}
   */
  _pending = [];

  /**
   * The options each pending object was handed over with, at the same index, for its OnDestruct.
   * @type {Array<?CjsBlueDesManHints>}
   */
  _pendingOptions = [];

  /**
   * How many entries at the front of the list were there at the last pass: only they have waited a whole window.
   * @type {number}
   */
  _waiting = 0;

  /**
   * Hands a removed child to the manager. The parent's own doors have already cleaned its slot. A root (the
   * direct child of the hinted scene, or the hinted file root itself) ends now, whole; anything else becomes
   * PENDING and waits for the pass, as BlueAddPendingDelete queues (BlueClasses.cpp:730-750). Only an ACTIVE
   * child is taken: an INDESTRUCTIBLE one never ends, and one already pending or ended is left as it is.
   *
   * @param {object} parent The object that held the child.
   * @param {object} child The object removed.
   * @param {?CjsBlueDesManHints} [options=null] Trusted hints, handed on to the child's OnDestruct.
   * @returns {void}
   */
  Destruct(parent, child, options = null)
  {
    const state = CjsGraph.getState(child);
    if (state.state !== CjsBlueDesMan.State.ACTIVE) return;

    if (options !== null && (parent === options.scene || child === options.root))
    {
      this._End(child, options);
      return;
    }

    state.state = CjsBlueDesMan.State.PENDING;
    this._pending.push(child);
    this._pendingOptions.push(options);
  }

  /**
   * Clears an object's pending mark: a walk reached it, or a holder in a scene took it. The manager trusts whoever
   * calls this. An object in any other state is left alone; one never asked about has no state and is ACTIVE.
   *
   * @param {object} object The object reached.
   * @returns {void}
   */
  Claim(object)
  {
    const state = object.__cjs;
    if (state !== null && state.state === CjsBlueDesMan.State.PENDING) state.state = CjsBlueDesMan.State.ACTIVE;
  }

  /**
   * Marks an object to live the whole session. Only global managers call it; several may, and nothing resets it.
   *
   * @param {object} object The object.
   * @returns {void}
   */
  SetIndestructible(object)
  {
    CjsGraph.getState(object).state = CjsBlueDesMan.State.INDESTRUCTIBLE;
  }

  /**
   * The pass: ends each object that was pending at the last pass and is pending still, in the order it came,
   * then lets go of the claimed. It stops when `maxTimeForPendingDeletes` has run out, unless more than
   * `maxPendingDeletes` remain; what it did not reach waits for the next pass. As Carbon's, it ends at least one.
   *
   * @adapted Carbon ends every queued object (BlueClasses.cpp:518-547); this ends only those queued before the
   *   last pass, so a whole claims walk can run in between, and treats a limit of zero or less as no limit
   *   rather than draining what has not waited yet.
   * @returns {void}
   */
  ProcessPendingDeletes()
  {
    const pending = this._pending;
    const pendingOptions = this._pendingOptions;
    const maxTime = this.maxTimeForPendingDeletes;
    const start = performance.now();

    let i = 0;
    while (i < this._waiting)
    {
      const object = pending[i];
      const options = pendingOptions[i];
      i++;
      if (object.__cjs.state !== CjsBlueDesMan.State.PENDING) continue;

      this._End(object, options);
      if (maxTime > 0 && pending.length - i < this.maxPendingDeletes && performance.now() - start > maxTime) break;
    }

    pending.splice(0, i);
    pendingOptions.splice(0, i);
    this._waiting = pending.length;
  }

  /**
   * Ends every pending object now, with no time limit and no window: for shutdown. Objects that ending hands
   * over meanwhile are ended too.
   *
   * @implemented BlueClasses::ProcessAllPendingDeletes (BlueClasses.cpp:549-561).
   * @returns {void}
   */
  ProcessAllPendingDeletes()
  {
    const pending = this._pending;
    const pendingOptions = this._pendingOptions;
    for (let i = 0; i < pending.length; i++)
    {
      if (pending[i].__cjs.state === CjsBlueDesMan.State.PENDING) this._End(pending[i], pendingOptions[i]);
    }

    pending.length = 0;
    pendingOptions.length = 0;
    this._waiting = 0;
  }

  /**
   * Ends one object: marks it DESTRUCTED, runs its OnDestruct, then Destroy. OnDestruct's answer is not read:
   * whether it may refuse is open (review § 3 Open).
   *
   * @param {object} object The object.
   * @param {?CjsBlueDesManHints} options What it was handed over with.
   * @returns {void}
   */
  _End(object, options)
  {
    object.__cjs.state = CjsBlueDesMan.State.DESTRUCTED;
    object.OnDestruct(options);
    this._Destroy(object);
  }

  /**
   * Carbon's `destroy()` (BlueClass.h:147-155): a delayed delete where the class allows one and the switch is
   * on, else FinalDelete.
   *
   * @adapted Carbon's delayed delete (BLUE_CLASS_ALLOW_DELAYED_DELETE, BlueClass.h:52-66; off by default,
   *   BlueClasses.cpp:56) is not ported: this always calls FinalDelete, as Carbon does with the switch off.
   * @param {object} object The object.
   * @returns {void}
   */
  _Destroy(object)
  {
    this._FinalDelete(object);
  }

  /**
   * Carbon's `FinalDelete()` (BlueClass.h:157-161): each level's `_Destructor`, most derived first, through the
   * graph's runner.
   *
   * @notImplemented The runner ends no members (review § 7.c: each level's own members after its body), and
   *   nothing of ours lets go of the object yet (root link, guid maps, weak lists, notify, resMan owner links).
   * @param {object} object The object.
   * @returns {void}
   */
  _FinalDelete(object)
  {
    CjsGraph.finalDelete(object);
  }
}

/** The one destruction manager, made when this module loads; `blue` will hold it. */
export const desMan = new CjsBlueDesMan();
