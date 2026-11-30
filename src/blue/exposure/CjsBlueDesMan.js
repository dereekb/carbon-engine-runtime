// Ours: `blue.desMan`, the destruction manager (docs projects/blue-lifetime-plan.md § `blue.desMan`; the design is
// graph-methods-review.md § 3). Nothing calls it yet: no graph door or scene hands it objects, no claims walk reports
// to it, and Blue's pump does not run its pass.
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
 * @property {number} claimsWalk How many whole claims walks had ended when it was marked.
 */

/**
 * `CjsBlueDesMan` - the one way an object ends. Carbon ends an object when its last reference goes; JavaScript
 * counts none, so a removed object waits here, marked PENDING in its `__cjs`, until a whole claims walk has run
 * since it was marked. The walk, or a holder in a scene that uses it, clears the mark (`Claim`), which takes the
 * object off the list. The pass ends what such a walk did not reach, within its time limit, as Carbon's pending
 * deletes run within theirs; Blue's pump would run it at the end of each frame, where Carbon's does
 * (blue/src/BlueOS.cpp:763). A root ends at once. Ending is the graph's Destruct: OnDestruct, which may refuse,
 * then each level's `_Destructor`.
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
  maxTimeForPendingEnds = 1;

  /**
   * Above this many waiting, a pass keeps ending past its time, as Carbon's `m_maxPendingDeletes` (10000,
   * BlueClasses.cpp:242).
   * @type {number}
   */
  maxPendingEnds = 10000;

  /**
   * The objects marked PENDING, one entry each, in the order they were marked.
   * @type {CjsBlueDesManEntry[]}
   */
  _pending = [];

  /**
   * How many whole claims walks have ended.
   * @type {number}
   */
  _claimsWalks = 0;

  /**
   * Hands a removed child to the manager. The parent's own doors have already cleaned its slot. A root (the
   * direct child of the hinted scene, or the hinted file root itself) ends now, whole; anything else becomes
   * PENDING and waits for a whole claims walk. Only an ACTIVE child is taken: an INDESTRUCTIBLE one never ends,
   * and one already pending or ended is left as it is.
   *
   * @param {object} parent The object that held the child.
   * @param {object} child The object removed.
   * @param {?CjsBlueDesManHints} [options=null] Trusted hints, handed on to the child's OnDestruct.
   * @returns {void}
   */
  Destruct(parent, child, options = null)
  {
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
      claimsWalk: this._claimsWalks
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
   * Says that a claims walk has gone whole over every scene: everything marked before it began and still marked
   * may now end.
   *
   * @returns {void}
   */
  EndClaimsWalk()
  {
    this._claimsWalks++;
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
   * `maxTimeForPendingEnds` has run out, unless more than `maxPendingEnds` still wait; what it did not reach waits
   * for the next pass. As Carbon's, it ends at least one. An object whose ending throws stays first in the list.
   *
   * @adapted Carbon ends its queue's objects, oldest first, within the same limits (BlueClasses.cpp:518-547); this
   *   ends only objects a claims walk passed, through the graph's Destruct, and a limit of zero or less is no limit.
   * @returns {void}
   */
  ProcessPendingEnds()
  {
    const pending = this._pending;
    const maxTime = this.maxTimeForPendingEnds;
    const start = performance.now();

    while (pending.length > 0 && pending[0].claimsWalk < this._claimsWalks)
    {
      const entry = pending[0];
      if (entry.object.__cjs.state === CjsGraphState.State.PENDING) this._End(entry.object, entry.options);
      pending.shift();

      if (maxTime > 0 && pending.length < this.maxPendingEnds && performance.now() - start > maxTime) break;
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
  ProcessAllPendingEnds()
  {
    const pending = this._pending;
    while (pending.length > 0)
    {
      const entry = pending[0];
      if (entry.object.__cjs.state === CjsGraphState.State.PENDING) this._End(entry.object, entry.options);
      pending.shift();
    }
  }

  /**
   * Ends one object through the graph's Destruct: OnDestruct while it still reads as alive, then DESTRUCTED and
   * each level's `_Destructor`. One whose OnDestruct refuses is not the manager's to end, as a resource is its
   * registry's: it stays alive. One whose OnDestruct throws stays as it was.
   *
   * @notImplemented No member is ended (each level's own members after its body, graph-methods-review.md § 7.c), and
   *   nothing of ours lets go of the object yet (root link, guid maps, weak lists, notify, resMan owner links).
   * @param {object} object The object.
   * @param {?CjsBlueDesManHints} options What it was handed over with.
   * @returns {void}
   */
  _End(object, options)
  {
    if (!CjsGraph.destruct(object, options)) object.__cjs.state = CjsGraphState.State.ACTIVE;
  }
}

/** The one destruction manager, made when this module loads; `blue` will hold it. */
export const desMan = new CjsBlueDesMan();
