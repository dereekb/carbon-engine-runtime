// Ours: a compiled walk plan for `blue.traversal` (blue-traversal-scheduler.md; graph-methods-review.md
// §§ 2-3). Every rule on how a walk looks at objects is one of the plan's settings: which kinds of row it reads,
// which edges it follows, which classes it visits and enters, which states stop it, and whether it may stop and
// resume. Which rows are or hold class instances is ClassInfo's answer (`GetAllObjectMembers`). Each class's part is
// compiled once, on first sight, into an array by `ClassInfo.index`, and the array is dropped when a definition
// changes (`ClassInfo._revision`).
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { VARTYPE } from "../../global/consts/blue.js";
import { ResourceHandlerMode } from "../../global/consts/resourceHandlerMode.js";
import { CjsGraphState } from "../../global/graph/CjsGraphState.js";

/**
 * One member a part reads, compiled from its row.
 *
 * @typedef {object} CjsBlueTraversalMember
 * @property {import("../../global/blueexposure/VarEntry.js").VarEntry} row The row, handed to a visit.
 * @property {string} key The member's key on the object.
 * @property {number} index The element of an array member the row names, or -1 (`VarEntry.index`).
 * @property {string|number} slot The value's key in its holder (`VarEntry.slot`).
 * @property {string|null} collection How the member stores its objects (`VarEntry.collection`); null for one object.
 * @property {ClassInfo|null} plainInfo The declared class, which a plain object in the member takes; null for none.
 */

/**
 * What a plan does with one class: the members its walk reads, and which of the plan's plans visit the class.
 *
 * @typedef {object} CjsBlueTraversalPart
 * @property {CjsBlueTraversalMember[]} members The members to read; empty for a class without children.
 * @property {number} matches Bit k set when `plans[k]` visits the class.
 */

/**
 * A walk plan: one, or several merged so one walk serves them all. Carbon's EnumerateChildren picks the rows that hold
 * children: IROOT and IROOTPTR attributes with a size, and the list and dict interfaces.
 *
 * Modelled on: EnumerateChildren (blueexposure/include/Find.h:66-137)
 */
export class CjsBlueTraversalPlan
{
  /**
   * The kinds of row the walk reads, `ClassInfo.RowMask` bits; a merged plan's is its plans' together.
   *
   * @type {number}
   */
  mask = ClassInfo.RowMask.BLUE;

  /**
   * The edges the walk follows, by a row's `edgeKind`: `embed`, `ref`, `refWeak`, `weak`. By default what an object
   * owns or keeps: no `weak`, and no `refWeak`, which holds what another object owns (reached by that object's walk),
   * a manager or infrastructure (which manages itself). A resource an object uses is a plain `ref`
   * (graph-methods-review.md § 3, round 3, point 9).
   *
   * @type {string[]}
   */
  edges = [ "embed", "ref" ];

  /**
   * Whether the walk reads the members of a class's objects. By default every class but a resource: a walk visits a
   * resource and never enters it, as what a resource holds is resMan's.
   *
   * @type {(info: ClassInfo) => boolean}
   */
  enter = CjsBlueTraversalPlan.EntersClass;

  /**
   * The `__cjs` states that stop the walk at an object, which it then neither visits nor enters: by default one that
   * lives the whole session (INDESTRUCTIBLE, which covers its subtree) and one that has ended (DESTRUCTED), as one can
   * between a resumable walk's slices (graph-methods-review.md § 3, round 3, point 11).
   *
   * @type {number[]}
   */
  stopStates = [ CjsGraphState.State.INDESTRUCTIBLE, CjsGraphState.State.DESTRUCTED ];

  /**
   * `edges` compiled: bit `CjsBlueTraversalPlan.Edge[kind]` for each.
   *
   * @type {number}
   */
  _edgeBits = 0;

  /**
   * `stopStates` compiled: bit `state + 1` for each, read by the walk for each object it takes.
   *
   * @type {number}
   */
  _stopBits = 0;

  /**
   * Whether the walk may stop when its budget runs out and resume on its next call; a walk that may not runs whole.
   * A merged plan is resumable only if all its plans are (graph-methods-review.md § 3).
   *
   * @type {boolean}
   */
  resumable = false;

  /**
   * Whether the plan visits a class; null on a merged plan, whose plans answer.
   *
   * @type {((info: ClassInfo) => boolean)|null}
   */
  match = null;

  /**
   * What the plan calls for an object of a class it visits: `visit(object, parent, row, index)`, the parent, row and
   * index null, null and -1 for the root. Returning false skips the object's children. Null on a merged plan, and on
   * a plan whose walk supplies its own (`CjsBlueTraversal.Traverse`).
   *
   * @type {((object: object, parent: (object|null), row: (object|null), index: number) => (boolean|void))|null}
   */
  visit = null;

  /**
   * The plans the walk serves, in bit order: the plan itself, or a merged plan's plans.
   *
   * @type {CjsBlueTraversalPlan[]}
   */
  plans = [ this ];

  /**
   * The parts compiled so far, by `ClassInfo.index`.
   *
   * @type {CjsBlueTraversalPart[]}
   */
  _parts = [];

  /**
   * The `ClassInfo._revision` the parts were compiled under.
   *
   * @type {number}
   */
  _revision = -1;

  /**
   * Makes a plan.
   *
   * @param {object} [options] The plan.
   * @param {number} [options.mask=ClassInfo.RowMask.BLUE] The kinds of row to read.
   * @param {string[]} [options.edges=[ "embed", "ref" ]] The edges to follow.
   * @param {(info: ClassInfo) => boolean} [options.enter=CjsBlueTraversalPlan.EntersClass] Whether to read a class's members.
   * @param {number[]} [options.stopStates=[ INDESTRUCTIBLE, DESTRUCTED ]] The states that stop the walk at an object.
   * @param {boolean} [options.resumable=false] Whether the walk may stop and resume.
   * @param {((info: ClassInfo) => boolean)|null} [options.match=null] Whether the plan visits a class.
   * @param {Function|null} [options.visit=null] What the plan calls for an object it visits.
   */
  constructor({
    mask = ClassInfo.RowMask.BLUE,
    edges = [ "embed", "ref" ],
    enter = CjsBlueTraversalPlan.EntersClass,
    stopStates = [ CjsGraphState.State.INDESTRUCTIBLE, CjsGraphState.State.DESTRUCTED ],
    resumable = false,
    match = null,
    visit = null
  } = {})
  {
    this.mask = mask;
    this.edges = edges;
    this.enter = enter;
    this.stopStates = stopStates;
    this.resumable = resumable;
    this.match = match;
    this.visit = visit;
    for (const kind of edges) this._edgeBits |= CjsBlueTraversalPlan.Edge[kind];
    for (const state of stopStates) this._stopBits |= 1 << (state + 1);
  }

  /** A bit for each edge a row can hold its objects on, by `VarEntry.edgeKind`. */
  static Edge = { embed: 1, ref: 2, refWeak: 4, weak: 8 };

  /**
   * The default `enter`: every class but a resource.
   *
   * @param {ClassInfo} info The class.
   * @returns {boolean} Whether its handler mode is not RESOURCE.
   */
  static EntersClass(info)
  {
    return info.ctor.resourceHandlerMode !== ResourceHandlerMode.RESOURCE;
  }

  /**
   * One plan serving several: it visits a class for each plan that visits it, and is resumable only if all of them
   * are. A visit returning false skips the object's children for all of them. The plans must walk alike (the same
   * rows, edges, entered classes and stopping states), so that no plan's visit sees an object only another plan's
   * walk reaches.
   *
   * @param {CjsBlueTraversalPlan[]} plans The plans, at most 32, alike in all but `match`, `visit` and `resumable`.
   * @returns {CjsBlueTraversalPlan} The merged plan.
   * @throws {TypeError} When the plans walk differently.
   */
  static merge(plans)
  {
    const first = plans[0];
    const merged = new CjsBlueTraversalPlan({
      mask: first.mask,
      edges: first.edges,
      enter: first.enter,
      stopStates: first.stopStates,
      resumable: true
    });
    for (const plan of plans)
    {
      if (plan.mask !== merged.mask || plan._edgeBits !== merged._edgeBits || plan.enter !== merged.enter
        || plan._stopBits !== merged._stopBits) throw new TypeError("CjsBlueTraversalPlan.merge: plans that read different rows cannot share a walk.");
      merged.resumable = merged.resumable && plan.resumable;
    }
    merged.plans = plans;
    return merged;
  }

  /**
   * Drops the parts when a definition has changed since they were compiled, a merged plan's plans' too. A walk calls
   * it before it reads parts.
   *
   * @returns {void}
   */
  Refresh()
  {
    if (this._revision !== ClassInfo._revision)
    {
      this._parts.length = 0;
      this._revision = ClassInfo._revision;
    }
    if (this.plans[0] !== this) for (const plan of this.plans) plan.Refresh();
  }

  /**
   * A class's part, compiled on first ask.
   *
   * @param {ClassInfo} info The class.
   * @returns {CjsBlueTraversalPart} The part.
   */
  GetPart(info)
  {
    return this._parts[info.index] ?? this._CompilePart(info);
  }

  /**
   * Compiles a class's part and keeps it once it is whole. A merged plan's is its plans' parts together.
   *
   * @param {ClassInfo} info The class.
   * @returns {CjsBlueTraversalPart} The part.
   */
  _CompilePart(info)
  {
    const part = this.plans[0] === this ? this._CompileOwnPart(info) : this._CompileMergedPart(info);
    this._parts[info.index] = part;
    return part;
  }

  /**
   * A plan's own part: the class's rows the walk follows (`_FollowedRows`), each key and element once, and its match;
   * no members for a class the plan does not enter. A struct, in a structure list or a raw struct row, is entered only
   * when its class is visited or has followed rows of its own (graph-methods-review.md § 2: a walk walks anything that
   * can hold objects, and a struct with no child objects is not walked). The answer reads the struct class's rows, not
   * its part, so it does not depend on which class compiled first.
   *
   * @param {ClassInfo} info The class.
   * @returns {CjsBlueTraversalPart} The part.
   */
  _CompileOwnPart(info)
  {
    const members = [];
    if (!this.enter(info)) return { members, matches: this.match(info) ? 1 : 0 };
    for (const row of this._FollowedRows(info))
    {
      if (members.some(member => member.key === row.key && member.index === row.index)) continue;
      const struct = row.structClass ?? (row.type === VARTYPE.RAWSTRUCT ? row.edgeType[0] : null);
      if (struct !== null)
      {
        const record = CjsBlueTraversalPlan._resolve(struct);
        if (!this.match(record) && this._FollowedRows(record).length === 0) continue;
      }
      members.push({
        row,
        key: row.key,
        index: row.index,
        slot: row.slot,
        collection: row.collection,
        plainInfo: row.edgeType.length === 0 ? null : CjsBlueTraversalPlan._resolve(row.edgeType[0])
      });
    }
    return { members, matches: this.match(info) ? 1 : 0 };
  }

  /**
   * The rows of the plan's mask that are or hold class instances (ClassInfo's answer), on an edge the plan follows.
   *
   * @param {ClassInfo} info The class.
   * @returns {import("../../global/blueexposure/VarEntry.js").VarEntry[]} The rows.
   */
  _FollowedRows(info)
  {
    return info.GetAllObjectMembers(this.mask).filter(row => (this._edgeBits & CjsBlueTraversalPlan.Edge[row.edgeKind]) !== 0);
  }

  /**
   * A merged plan's part: its plans' members, each row once, and bit k for each plan k that visits the class.
   *
   * @param {ClassInfo} info The class.
   * @returns {CjsBlueTraversalPart} The part.
   */
  _CompileMergedPart(info)
  {
    const part = { members: [], matches: 0 };
    for (let k = 0; k < this.plans.length; k++)
    {
      const own = this.plans[k].GetPart(info);
      if (own.matches !== 0) part.matches |= 1 << k;
      for (const member of own.members)
      {
        if (!part.members.some(taken => taken.row === member.row)) part.members.push(member);
      }
    }
    return part;
  }

  /**
   * A declared class, by registered name or constructor, as a row names it. A row naming a class with no record is
   * our bug, and fails where the record is read.
   *
   * @param {string|Function} type The class.
   * @returns {ClassInfo} Its record.
   */
  static _resolve(type)
  {
    return typeof type === "string" ? ClassInfo._byName.get(type) : ClassInfo.findNearest(type);
  }
}
