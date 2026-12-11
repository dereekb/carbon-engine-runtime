import { CjsGraphState } from "./CjsGraphState.js";
import { guid } from "../utils/guid.js";
import { BeClasses } from "../blueexposure/registry.js";
import { ClassInfoCompile } from "../blueexposure/ClassInfoCompile.js";

/**
 * Our graph ingress for exposure, reading and writing: thin doors over the Blue graph classes (GraphUpdater,
 * the formats and ClassInfo), with per-object state. It has no Carbon donor; its ownership is recorded in
 * the non-Carbon extension register, under ICjsGraphRoot.
 *
 * Every door routes through Blue's graph service (`BeClasses.graph`). This root owns our values,
 * guid and destruct doors; {@link IRoot} owns Carbon's Blue behaviour.
 *
 * OnModified tells this object about selected keys through Blue's graph service. Native notification bodies
 * are named _OnNotifyMember; classes without IRoot inheritance can use the same public door.
 */
export class ICjsGraphRoot
{

  /**
   * Runtime state, null until a guid or a lifetime operation needs it.
   * @type {?CjsGraphState}
   */
  __cjs = null;

  /**
   * Whether this object is being destructed or has been.
   *
   * @returns {boolean} False for an object with no state.
   */
  IsDestructed()
  {
    return this.__cjs?.state === CjsGraphState.State.DESTRUCTED;
  }

  /**
   * Whether this object is waiting for the destruction manager's claims check.
   * A pending object is still alive; querying it creates no state.
   *
   * @returns {boolean} False for an object with no state.
   */
  IsPendingDestruct()
  {
    return this.__cjs?.state === CjsGraphState.State.PENDING;
  }

  /**
   * `Lock()`: a holder takes this object. Carbon's `RootRefLock` adds a reference (BlueClass.h:85-89); here it is
   * the desMan's door for a hold, on the root that owns destruction, so every graphable class has it.
   *
   * @carbon
   * @notImplemented no reference count: Carbon locks temporaries too, and a temporary Lock on a pending object would
   *   take it off the desMan's queue with nothing to put it back. A holder claims what it takes where it takes it
   *   (`blue.desMan.Claim`, scheduler page step 11).
   * @returns {void}
   */
  Lock()
  {
  }

  /**
   * `Unlock()`: a holder lets this object go. Carbon's `RootRefLock` releases a reference and deletes the object at
   * zero (BlueClass.h:91-98); here it is the desMan's door for a release, on the root that owns destruction.
   *
   * @carbon
   * @notImplemented no reference count: without one, a release cannot tell a holder letting go from a temporary
   *   ending. A holder hands what it lets go to the desMan where it lets go (`DestructChild`, `ReleaseChild`,
   *   scheduler page step 11).
   * @returns {void}
   */
  Unlock()
  {
  }

  /**
   * Ends this object, once: its OnDestruct, then the desMan's FinalDelete (each level's `_Destructor` and member
   * release). What its pointer members held waits for the desMan's claims pass.
   *
   * Thin forward to the desMan, which holds the steps and the state.
   *
   * @param {*} [options] Handed to OnDestruct unchanged.
   * @returns {boolean} True if it ran; false on a second call, or if OnDestruct refused.
   */
  Destruct(options)
  {
    return BeClasses.graph.desMan._End(this, options);
  }

  /**
   * What graph Destruct must do for this class, before any C++ destruction. A class overrides it
   * for state JavaScript added and ends with `return super.OnDestruct(options)`; one that must
   * not be destructed returns false and does nothing else.
   *
   * Only two things keep an object from ending, as in Carbon, which has no veto hook:
   * - a resource: Carbon's cache takes a strong reference while being told the resource is going
   *   (RootRefLockWR::Unlock, blueexposure/include/BlueWeakRef.h:117-134; MotherLode). Here BlueAsyncRes returns
   *   false, because resMan ends resources;
   * - a manager, service or system that holds a count it never releases. Here the desMan skips it as INDESTRUCTIBLE
   *   before this is called.
   * Nothing else should refuse. Carbon's delayed delete (RootRefLock::destroy, blueexposure/include/BlueClass.h:147-155)
   * only defers; that is the desMan's pending queue, not a refusal.
   *
   * Only Destruct calls it. It never hands its own object to the desMan or ends it: ending runs it again, without
   * bound.
   *
   * @param {object} [options] What Destruct was given.
   * @returns {boolean} True: the root has nothing to do and refuses nothing.
   */
  OnDestruct(options)
  {
    return true;
  }

  /**
   * Copies a live source into this object through Blue's graph service.
   * @param {object} source A live object of this object's class.
   * @param {import("../../blue/exposure/CjsBlueClassesGraph.js").CjsBlueClassesGraphOptions} [options] Copy row mask.
   * @returns {?object} This object, or null when copying fails.
   * @throws {TypeError} When source and destination have different classes.
   */
  Copy(source, options)
  {
    return BeClasses.graph.Copy(this, source, options);
  }

  /**
   * Creates a copy of this live object through Blue's graph service, retaining shared topology.
   * @param {import("../../blue/exposure/CjsBlueClassesGraph.js").CjsBlueClassesGraphOptions} [options] Copy row mask.
   * @returns {?object} A new object of this object's class, or null when copying fails.
   */
  Clone(options)
  {
    return BeClasses.graph.Clone(this, options);
  }

  /**
   * Tells this object of a member change or ordered batch through Blue's graph service.
   * @adapted the graph supplies ordered JavaScript keys to the renamed native notification body.
   * @param {string|string[]} [keys] Explicit keys, or all declared NOTIFY members when omitted.
   * @param {object} [options] Passed to the graph service unchanged.
   * @returns {*} The body's answer for one key; a batch returns false only when a body answers false.
   */
  OnModified(keys, options)
  {
    return BeClasses.graph.OnModified(this, keys, options);
  }

  /**
   * Returns this object's values through Blue's graph service.
   * @param {import("../../blue/exposure/CjsBlueClassesGraph.js").CjsBlueClassesGraphOptions} [options] Target and row/output options.
   * @returns {object} Plain values with defaults and `_type`, unless an output option omits a member.
   * @throws {TypeError} For an unsupported target.
   */
  GetValues(options)
  {
    return BeClasses.graph.GetValues(this, options);
  }

  /**
   * Writes plain values through Blue's graph service.
   * @param {object} values Plain values; live objects are not values input.
   * @param {import("../../blue/exposure/CjsBlueClassesGraph.js").CjsBlueClassesGraphOptions} [options] Target and update options.
   * @returns {boolean} True when a member of any object changed; false for no change or refusal.
   * @throws {TypeError} For a non-plain root, unsupported target or values a member refuses.
   */
  SetValues(values, options)
  {
    return BeClasses.graph.SetValues(this, values, options);
  }


  /**
   * Visits this object and every object its members reach, once each, this object first. The walk is Blue's
   * (`BeClasses.graph.traversal`); callers use this door, not the service.
   * @param {(object: object, parent: (object|null), row: (object|null), index: number) => (boolean|void)} visit Called
   *   per object with where it was found: its holder, the member's row and the list index, or -1 outside a list; this
   *   object comes first with null, null and -1. Returning false skips that object's children.
   * @param {object} [options] The walk.
   * @param {number} [options.mask=BLUE | BLUE_IMPOSTER | CJS] The kinds of row to read: by default every typed row,
   *   members never exposed included; `ClassInfo.RowMask.BLUE` or `BLUE_IMPOSTER` on request.
   * @returns {number} How many objects it reached.
   */
  Traverse(visit, options)
  {
    return BeClasses.graph.traversal.Traverse(this, visit, options);
  }

  /**
   * This object's guid, its session number, kept in its state (`CjsGraphState.guid`): on the first ask the state is
   * made if it has none and the guid is filled from `guid` (global/utils/guid.js).
   *
   * This is a session identifier for the object, not a Blue class identifier.
   *
   * @returns {number} The guid, 1 or more.
   */
  GetGuid()
  {
    const state = this.__cjs ??= new CjsGraphState();
    if (state.guid === 0) state.guid = guid();
    return state.guid;
  }

  /**
   * Creates an instance of this class from plain values. A _type the values name must be this class. No values is
   * `from()` or `from({}, options)`: the object gets its class defaults; null is not values and throws.
   *
   * @param {object} [values] Plain values; `{}` when omitted.
   * @param {import("../../blue/exposure/CjsBlueClassesGraph.js").CjsBlueClassesGraphOptions} [options] Values target and creation options.
   * @returns {object} The new object.
   */
  static from(values = {}, options)
  {
    return BeClasses.graph.ClassFrom(this, values, options);
  }

  /**
   * Creates a copy of a live source through Blue's graph service, retaining shared topology.
   * The source determines the new object's class, not the constructor receiving this call.
   * @param {object} source The live object copied.
   * @param {import("../../blue/exposure/CjsBlueClassesGraph.js").CjsBlueClassesGraphOptions} [options] Copy row mask.
   * @returns {?object} A new object of the source's class, or null when copying fails.
   */
  static clone(source, options)
  {
    return BeClasses.graph.Clone(source, options);
  }

  /** Stable class identity. */
  static className = "ICjsGraphRoot";

}

// The root's lifetime record precedes the classes that inherit its state and doors: a define with
// `chainTo: ICjsGraphRoot` needs it before that class's own registerLifetime would write it.
ClassInfoCompile.registerLifetime(ICjsGraphRoot);

