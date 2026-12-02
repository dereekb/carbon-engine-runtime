import { CjsGraph } from "./CjsGraph.js";
import { CjsGraphState } from "./CjsGraphState.js";
import { guid } from "../utils/guid.js";

/**
 * Our graph ingress for exposure, reading and writing: thin doors over the Blue graph classes (GraphUpdater,
 * the formats and ClassInfo), with per-object state. It has no Carbon donor; its ownership is recorded in
 * the non-Carbon extension register, under ICjsGraphRoot.
 *
 * The current doors route through CjsGraph. This root remains when that facade is removed, and owns our values,
 * guid and destruct doors; {@link IRoot} owns Carbon's Blue behaviour.
 *
 * Planned: the OnModified(key | keys | undefined, opts) door lives here, including for classes that do not extend
 * IRoot. Carbon's OnModified bodies become _OnNotifyMember (graph-methods-review decision 4); this is not built yet.
 */
export class ICjsGraphRoot
{

  /**
   * Runtime state, null until something needs it; only CjsGraph.getState creates it.
   * @type {?CjsGraphState}
   */
  __cjs = null;

  /**
   * Whether this object is being destructed or has been.
   *
   * Thin forward to the graph.
   *
   * @returns {boolean} False for an object with no state.
   */
  IsDestructed()
  {
    return CjsGraph.isDestructed(this);
  }

  /**
   * Ends this object, once: its OnDestruct, then its C++ destruction.
   *
   * Thin forward to the graph, which holds the steps and the state.
   *
   * @param {*} [options] Handed to OnDestruct unchanged.
   * @returns {boolean} True if it ran; false on a second call, or if OnDestruct refused.
   */
  Destruct(options)
  {
    return CjsGraph.destruct(this, options);
  }

  /**
   * What graph Destruct must do for this class, before any C++ destruction. A class overrides it
   * for state JavaScript added and ends with `return super.OnDestruct(options)`; one that must
   * not be destructed returns false and does nothing else.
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
   * Returns this object's values.
   * @param {object} [options] As CjsGraph.get.
   * @returns {object} A plain bag.
   */
  GetValues(options)
  {
    return CjsGraph.get(this, options);
  }

  /**
   * Writes values into this object.
   * @param {?object} values Plain values.
   * @param {object} [options] As CjsGraph.set.
   * @returns {object|false} What changed, or false.
   */
  SetValues(values, options)
  {
    return CjsGraph.set(this, values, options);
  }

  /**
   * Tells this object about its own members after a direct write: OnModified per NOTIFY member, in
   * member-table order, for those named or, with no names, all of them. It never reaches children.
   *
   * For tools and loading; engine code calls Carbon's methods.
   *
   * @param {string|string[]|null} [names=null] One member, several, or null for all.
   * @param {{skipValidation?: boolean}} [options] Opt-outs.
   * @returns {void}
   */
  CommitValues(names = null, options)
  {
    CjsGraph.commitValues(this, names, options);
  }

  /**
   * Visits this object and what its declared members reach, once each.
   * @param {function(object, object, ?object, ?object, number): (boolean|void)} visit Called per object with its class
   *   and where it was found (parent, member, index); false skips its children.
   * @param {object} [options] As CjsGraph.traverse.
   * @returns {number} How many objects were visited.
   */
  Traverse(visit, options)
  {
    return CjsGraph.traverse(this, visit, options);
  }

  /**
   * This object's guid, its session number, kept in its state (`CjsGraphState.guid`): on the first ask the state is
   * made if it has none and the guid is filled from `guid` (global/utils/guid.js).
   *
   * Ours: a guid is not Blue's (graph-methods-review.md § 4, decision 6; cppctamber, 2026-12-02).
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
   * A graph root's guid, as `GetGuid`.
   *
   * @param {ICjsGraphRoot} object A graph root.
   * @returns {number} The guid.
   */
  static getGuid(object)
  {
    return object.GetGuid();
  }

  /**
   * Returns an object's values. The object must be exactly this class.
   *
   * CjsGraph.get behind this class's door.
   *
   * @param {object} object An instance of exactly this class.
   * @param {object} [options] As CjsGraph.get.
   * @returns {object} A plain bag.
   */
  static get(object, options)
  {
    return CjsGraph.get(CjsGraph.door(this, object), options);
  }

  /**
   * Writes values into an object. The object must be exactly this class, and a _type the values name must be it.
   *
   * CjsGraph.set behind this class's door.
   *
   * @param {object} object An instance of exactly this class.
   * @param {?object} values Plain values.
   * @param {object} [options] As CjsGraph.set.
   * @returns {object|false} What changed, or false.
   */
  static set(object, values, options)
  {
    return CjsGraph.set(CjsGraph.door(this, object), CjsGraph.doorValues(this, values), options);
  }

  /**
   * Creates an instance of this class from plain values. A _type the values name must be this class.
   *
   * CjsGraph.from behind this class's door.
   *
   * @param {?object} values Plain values.
   * @param {object} [options] As CjsGraph.from.
   * @returns {object} The new object.
   */
  static from(values, options)
  {
    return CjsGraph.from(this, CjsGraph.doorValues(this, values), options);
  }

  /** Stable class identity. */
  static className = "ICjsGraphRoot";

}

// The root declares its capabilities once; every class below has them along its base list.
CjsGraph.defineLifetime(ICjsGraphRoot, { name: "ICjsGraphRoot", capabilities: [ "destruct" ] });
