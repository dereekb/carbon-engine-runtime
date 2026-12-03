import { ResourceHandlerMode } from "../../global/consts/resourceHandlerMode.js";
import { CjsGraphState } from "../../global/graph/CjsGraphState.js";
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { blue } from "../blue.js";
import { BlueList } from "./BlueList.js";
import { BlueStructureList } from "./BlueStructureList.js";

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
 * backlog limits. FinalDelete runs each native destructor body followed by its own member release. Residual
 * JavaScript cleanup stays in OnDestruct; resource links are unregistered by owner, without ending resources.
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

  /** Non-root native values have no __cjs field; remember their ending without retaining them. @type {WeakSet<object>} */
  _endedValues = new WeakSet();

  /**
   * Runs C++ destruction in class-declaration order: each level's explicit body, its own members in reverse
   * order, then its bases. Embedded values end here; released pointers wait for the ordinary claims pass.
   * Carbon: RootRefLock::FinalDelete (blueexposure/include/BlueClass.h:157-161).
   * @adapted JavaScript retains ordered member declarations and executes their implicit release explicitly.
   * @param {object} object The object Carbon deletes outright, or whose pending release was confirmed.
   * @returns {boolean} Whether ending ran. Resources and objects already ended or held indefinitely do not end.
   */
  FinalDelete(object)
  {
    if (object.constructor.resourceHandlerMode === ResourceHandlerMode.RESOURCE) return false;
    const info = ClassInfo.exposeToBlue(object.constructor);
    const hasState = Object.hasOwn(object, "__cjs");
    const state = hasState ? object.__cjs ??= new CjsGraphState() : null;
    if (state !== null)
    {
      if (state.state === CjsGraphState.State.DESTRUCTED || state.state === CjsGraphState.State.INDESTRUCTIBLE) return false;
      if (state.state === CjsGraphState.State.PENDING)
      {
        const index = this._pending.findIndex(entry => entry.object === object);
        if (index !== -1) this._pending.splice(index, 1);
      }
      state.state = CjsGraphState.State.DESTRUCTED;
    }
    else
    {
      if (this._endedValues.has(object)) return false;
      this._endedValues.add(object);
    }

    const teardown = info.compiled.teardown;
    if (teardown !== null)
    {
      for (const level of teardown.levels)
      {
        // These two native templates store their vector in the JavaScript Array itself, not a field.
        // BlueList_Impl's body clears it through Remove(-1), whose Unlock is inert in JavaScript.
        // Capture at this level, after derived bodies, and queue the released pointers before its bases.
        const listItems = level.owner.ctor === BlueList ? Array.from(object) : null;
        if (level.destructor !== null) level.destructor.call(object);
        for (const row of level.members) this._ReleaseMember(object, row);

        if (listItems !== null)
          for (let i = listItems.length - 1; i >= 0; i--)
            if (listItems[i] !== null) this.Destruct(object, listItems[i]);

        // BlueStructureList.h:439 owns a vector<T>; its empty body does not remove or notify.
        // Destroy the by-value records as implicit storage release, before the native base levels.
        if (level.owner.ctor === BlueStructureList)
        {
          for (let i = object.GetSize() - 1; i >= 0; i--) this._End(object.GetAt(i), null);
          object.length = 0;
        }
      }
    }

    if (blue.resMan !== null)
      for (const link of blue.resMan.notify.GetByOwner(object)) blue.resMan.notify.Remove(object, link.resource);

    if (state !== null)
    {
      if (state.weak !== null) { state.weak.NotifyWeakRefs(object); state.weak = null; }
      if (state.wrapper !== null) { state.wrapper.Destroy(); state.wrapper = null; }
    }
    return true;
  }

  /**
   * Releases one physical storage field, never a property alias or an element exposure.
   * @param {object} owner The ending owner.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} row Its own typed declaration.
   * @returns {void}
   */
  _ReleaseMember(owner, row)
  {
    if (row.edgeKind === null || row.edgeKind === "weak" || row.notOwned) return;
    const value = owner[row.key];
    if (value === null) return;
    if (row.collection !== null)
    {
      if (row.collection === "list" && ClassInfo.findNearest(value.constructor) !== null)
      {
        this._End(value, null);
        owner[row.key] = null;
        return;
      }
      if (row.collection === "list" || row.collection === "array")
      {
        for (let i = value.length - 1; i >= 0; i--) this._ReleaseValue(owner, value[i], row.edgeKind);
        value.length = 0;
      }
      else if (row.collection === "set" || value instanceof Map)
      {
        for (const item of value.values()) this._ReleaseValue(owner, item, row.edgeKind);
        value.clear();
      }
      else
      {
        for (const key of Object.keys(value))
        {
          this._ReleaseValue(owner, value[key], row.edgeKind);
          delete value[key];
        }
      }
      return;
    }

    this._ReleaseValue(owner, value, row.edgeKind);
    owner[row.key] = null;
  }

  /**
   * Ends a by-value member or hands a released pointer to the pending-delete queue.
   * @param {object} owner The releasing owner.
   * @param {?object} value Its stored value.
   * @param {string} edge The storage kind, embed or ref.
   * @returns {void}
   */
  _ReleaseValue(owner, value, edge)
  {
    if (value === null) return;
    if (edge === "embed")
    {
      // Raw native storage (a handle or typed math array) has no JavaScript class destructor.
      if (ClassInfo.findNearest(value.constructor) !== null) this._End(value, null);
    }
    else this.Destruct(owner, value);
  }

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
    const state = child.__cjs ??= new CjsGraphState();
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
    (object.__cjs ??= new CjsGraphState()).state = CjsGraphState.State.INDESTRUCTIBLE;
  }

  /**
   * The pass: ends, oldest first, each object a whole claims walk has passed without claiming. It stops when
   * `maxTimeForPendingDeletes` has run out, unless more than `maxPendingDeletes` still wait; what it did not reach waits
   * for the next pass. As Carbon's, it ends at least one, and takes each object off the list before ending it
   * (BlueClasses.cpp:535-538), so one whose ending throws does not hold up the rest.
   *
   * @adapted Carbon ends its queue's objects, oldest first, within the same limits (BlueClasses.cpp:518-547); this
   *   ends only objects a claims walk passed, through OnDestruct and FinalDelete.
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
   *   having run at the last Unlock; this runs residual OnDestruct before FinalDelete.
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
   * Runs residual JavaScript cleanup before the ordered native/member ending. A pending object is ACTIVE again
   * while OnDestruct runs; refusal or an exception leaves it ACTIVE. An embedded native value need not have state.
   * @param {object} object The object.
   * @param {?CjsBlueDesManHints} options What it was handed over with.
   * @returns {boolean} Whether the object ended.
   */
  _End(object, options)
  {
    const state = object.__cjs;
    if (state != null)
    {
      if (state.state === CjsGraphState.State.DESTRUCTED || state.state === CjsGraphState.State.INDESTRUCTIBLE) return false;
      state.state = CjsGraphState.State.ACTIVE;
    }
    else if (this._endedValues.has(object)) return false;
    const info = ClassInfo.exposeToBlue(object.constructor);
    if (info.compiled.teardown?.onDestruct && object.OnDestruct(options) === false) return false;
    return this.FinalDelete(object);
  }
}

/** The one destruction manager, made when this module loads; `blue` will hold it. */
export const desMan = new CjsBlueDesMan();
