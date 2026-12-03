import { ResourceHandlerMode } from "../../global/consts/resourceHandlerMode.js";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { CjsGraphState } from "../../global/graph/CjsGraphState.js";

/**
 * Hints a caller gives `Destruct`. Both are trusted, not checked.
 *
 * @typedef {object} CjsBlueDesManHints
 * @property {object} [scene] The scene the parent's tree belongs to; a child whose parent is this scene is a root.
 * @property {object} [root] The file root the child belongs to; a child that is this root is a root.
 */

/**
 * An object waiting to end.
 *
 * @typedef {object} CjsBlueDesManEntry
 * @property {object} object The object, marked PENDING.
 * @property {?CjsBlueDesManHints} options What it was handed over with, for its OnDestruct.
 * @property {number} claimsWalk How many claims walks had begun when it was marked.
 */

/**
 * Queues removed objects for teardown. Carbon queues pending deletes after reference release and drains them from
 * BlueOS's frame pump (blue/src/BlueOS.cpp:763). JavaScript does not expose reference counts, so this manager marks a
 * removed object PENDING and waits for a claims walk that started after the mark to complete. `Claim` clears the mark
 * and removes the object from the queue. A pending-delete pass ends unclaimed objects subject to its time and
 * backlog limits. A root ends immediately through the same graph teardown. Each class releases its own notify and resource links in
 * `OnDestruct`. The resource manager owns resource teardown.
 *
 * Scene claims walks and Blue's frame pump do not drive this manager yet.
 *
 * Modelled on: BlueClasses::ProcessPendingDeletes (blueexposure/BlueClasses.cpp:518-561)
 */
export class CjsBlueDesMan
{
  /**
   * The states an object's `__cjs.state` holds: the graph state's, one set for both.
   * @enum {number}
   */
  static State = CjsGraphState.State;

  /**
   * Milliseconds a pass may spend, as Carbon's `m_maxTimeForPendingDeletes` (1 ms, BlueClasses.cpp:241). Zero or
   * less is no limit. The scheduler sets it.
   * @type {number}
   */
  maxTimeForPendingDeletes = 1;

  /**
   * Above this many waiting, a pass keeps ending past its time, as Carbon's `m_maxPendingDeletes` (10000,
   * BlueClasses.cpp:242).
   * @type {number}
   */
  maxPendingDeletes = 10000;

  /**
   * The objects marked PENDING, one entry each, in the order they were marked.
   * @type {CjsBlueDesManEntry[]}
   */
  _pending = [];

  /**
   * How many claims walks have begun.
   * @type {number}
   */
  _claimsWalksBegun = 0;

  /**
   * How many claims walks have gone whole over every scene.
   * @type {number}
   */
  _claimsWalksEnded = 0;

  /**
   * Hands a removed child to the manager. The parent's own doors have already cleaned its slot. A root (the
   * direct child of the hinted scene, or the hinted file root itself) ends now, whole; anything else becomes
   * PENDING and waits for a whole claims walk that begins after now. Only an ACTIVE child is taken: an INDESTRUCTIBLE one never ends,
   * and one already pending or ended is left as it is. A resource is never taken: resMan ends it.
   *
   * @param {object} parent The object that held the child.
   * @param {object} child The object removed.
   * @param {?CjsBlueDesManHints} [options=null] Trusted hints, handed on to the child's OnDestruct.
   * @returns {void}
   */
  Destruct(parent, child, options = null)
  {
    if (child.constructor.resourceHandlerMode === ResourceHandlerMode.RESOURCE) return;
    const state = CjsGraph.getState(child);
    if (state.state !== CjsGraphState.State.ACTIVE) return;

    if (options !== null && (parent === options.scene || child === options.root))
    {
      this._End(child, options);
      return;
    }

    state.state = CjsGraphState.State.PENDING;
    this._pending.push({
      object: child,
      options,
      claimsWalk: this._claimsWalksBegun
    });
  }

  /**
   * Clears an object's pending mark and takes it off the list: a walk reached it, or a holder in a scene took it.
   * The manager trusts whoever calls this. An object in any other state is left alone; one never asked about has
   * no state and is ACTIVE.
   *
   * @param {object} object The object reached.
   * @returns {void}
   */
  Claim(object)
  {
    const state = object.__cjs;
    if (state === null || state.state !== CjsGraphState.State.PENDING) return;

    state.state = CjsGraphState.State.ACTIVE;
    let i = 0;
    while (this._pending[i].object !== object) i++;
    this._pending.splice(i, 1);
  }

  /**
   * Says that a claims walk over every scene begins. An object marked from now on waits for the next one: this walk
   * may already have passed where it went.
   *
   * @returns {void}
   */
  BeginClaimsWalk()
  {
    this._claimsWalksBegun++;
  }

  /**
   * Says that the claims walk begun last has gone whole over every scene: everything marked before it began and
   * still marked may now end.
   *
   * @returns {void}
   */
  EndClaimsWalk()
  {
    this._claimsWalksEnded++;
  }

  /**
   * Marks an object to live the whole session. Only global managers call it; several may, and nothing resets it.
   *
   * @param {object} object The object.
   * @returns {void}
   */
  SetIndestructible(object)
  {
    CjsGraph.getState(object).state = CjsGraphState.State.INDESTRUCTIBLE;
  }

  /**
   * The pass: ends, oldest first, each object a whole claims walk has passed without claiming. It stops when
   * `maxTimeForPendingDeletes` has run out, unless more than `maxPendingDeletes` still wait; what it did not reach waits
   * for the next pass. As Carbon's, it ends at least one, and takes each object off the list before ending it
   * (BlueClasses.cpp:535-538), so one whose ending throws does not hold up the rest.
   *
   * @adapted Carbon ends its queue's objects, oldest first, within the same limits (BlueClasses.cpp:518-547); this
   *   ends only objects a claims walk passed, through the graph's Destruct.
   * @returns {void}
   */
  ProcessPendingDeletes()
  {
    const pending = this._pending;
    const maxTime = this.maxTimeForPendingDeletes;
    const start = performance.now();

    while (pending.length > 0 && pending[0].claimsWalk < this._claimsWalksEnded)
    {
      const entry = pending.shift();
      if (entry.object.__cjs.state === CjsGraphState.State.PENDING) this._End(entry.object, entry.options);

      if (maxTime > 0 && pending.length < this.maxPendingDeletes && performance.now() - start > maxTime) break;
    }
  }

  /**
   * Ends every waiting object now, with no time limit and no claims walk: for shutdown. Objects that ending hands
   * over meanwhile end too.
   *
   * @adapted Carbon's ProcessAllPendingDeletes (BlueClasses.cpp:549-561) only calls FinalDelete, its destroy()
   *   having run at the last Unlock; this ends each object through the graph's Destruct.
   * @returns {void}
   */
  ProcessAllPendingDeletes()
  {
    const pending = this._pending;
    while (pending.length > 0)
    {
      const entry = pending.shift();
      if (entry.object.__cjs.state === CjsGraphState.State.PENDING) this._End(entry.object, entry.options);
    }
  }

  /**
   * Ends one object through the graph's Destruct: it is ACTIVE again, off the list, while OnDestruct runs, then
   * DESTRUCTED while each level's `_Destructor` runs. The object stays ACTIVE if `OnDestruct` refuses or throws.
   *
   * @notImplemented The pass does not run per-level member teardown, call `Destroy` or clear root, GUID map or weak
   *   list references. Each class releases its own notify and resource links in `OnDestruct`.
   * @param {object} object The object.
   * @param {?CjsBlueDesManHints} options What it was handed over with.
   * @returns {void}
   */
  _End(object, options)
  {
    object.__cjs.state = CjsGraphState.State.ACTIVE;
    CjsGraph.destruct(object, options);
  }
}

/** The one destruction manager, made when this module loads; `blue` will hold it. */
export const desMan = new CjsBlueDesMan();
