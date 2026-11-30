// Ours: a compiled walk plan for `blue.traversal` (blue-traversal-scheduler.md; graph-methods-review.md
// §§ 2-3). A plan says which rows a walk reads (the row mask), which classes it visits and what it
// calls there, and whether its walk may stop and resume. Each class's part is compiled once, on first sight, into an
// array by `ClassInfo.index`, and the array is dropped when a definition changes (`ClassInfo._revision`).
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { VARTYPE } from "../../global/consts/blue.js";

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
   * Whether the walk follows only what an object owns, skipping `type.object.ref.weak` rows as well as weak ones. Only
   * the claims walk does: an object uses what such a row holds (a texture parameter's texture), but ending the object
   * must not end it (graph-methods-review.md § 3, point 9). Every other walk follows them, as Carbon's EnumerateChildren
   * follows every IROOTPTR (Find.h:78).
   *
   * @type {boolean}
   */
  owned = false;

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
   * @param {boolean} [options.owned=false] Whether the walk follows only what an object owns.
   * @param {boolean} [options.resumable=false] Whether the walk may stop and resume.
   * @param {((info: ClassInfo) => boolean)|null} [options.match=null] Whether the plan visits a class.
   * @param {Function|null} [options.visit=null] What the plan calls for an object it visits.
   */
  constructor({ mask = ClassInfo.RowMask.BLUE, owned = false, resumable = false, match = null, visit = null } = {})
  {
    this.mask = mask;
    this.owned = owned;
    this.resumable = resumable;
    this.match = match;
    this.visit = visit;
  }

  /**
   * One plan serving several: it visits a class for each plan that visits it, and is resumable only if all of them
   * are. A visit returning false skips the object's children for all of them. The plans must read the same rows, so
   * that no plan's visit sees an object only another plan's rows reach.
   *
   * @param {CjsBlueTraversalPlan[]} plans The plans, at most 32, all of one row mask and one `owned`.
   * @returns {CjsBlueTraversalPlan} The merged plan.
   * @throws {TypeError} When the plans' row masks or `owned` differ.
   */
  static merge(plans)
  {
    const merged = new CjsBlueTraversalPlan({ mask: plans[0].mask, owned: plans[0].owned, resumable: true });
    for (const plan of plans)
    {
      if (plan.mask !== merged.mask || plan.owned !== merged.owned) throw new TypeError("CjsBlueTraversalPlan.merge: plans that read different rows cannot share a walk.");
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
   * A plan's own part: the class's object rows the walk follows (`_FollowedRows`), each key and element once, and its match. A
   * structure list is entered only when its record class is visited or has followed object rows of its own
   * (graph-methods-review.md § 2): a record holds no objects in Carbon (IBlueStructureList.h:15-24). The answer reads
   * the record class's rows, not its part, so it does not depend on which class compiled first.
   *
   * @param {ClassInfo} info The class.
   * @returns {CjsBlueTraversalPart} The part.
   */
  _CompileOwnPart(info)
  {
    const members = [];
    for (const row of this._FollowedRows(info))
    {
      if (members.some(member => member.key === row.key && member.index === row.index)) continue;
      if (row.structClass !== null)
      {
        const record = CjsBlueTraversalPlan._resolve(row.structClass);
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
   * The rows of the plan's mask that hold objects a walk follows, as Carbon's EnumerateChildren picks them
   * (Find.h:76-92) and our port of it does (CjsGraph._enumerateRow):
   *
   * - not a weak row (`type.object.weak`, IROOTWEAKREF), which Carbon does not read either;
   * - on an `owned` plan, not a `type.object.ref.weak` row: the object uses what it holds but does not own it
   *   (graph-methods-review.md § 3, point 9);
   * - not a property row: Carbon reads only rows with a size (Find.h:78), and MAP_PROPERTY has none
   *   (BlueExposureMacrosPython.h:182-188);
   * - not a raw struct, nor an embedded member of no declared class: they hold storage, not objects.
   *
   * @param {ClassInfo} info The class.
   * @returns {import("../../global/blueexposure/VarEntry.js").VarEntry[]} The rows.
   */
  _FollowedRows(info)
  {
    return info.GetAllObjectMembers(this.mask).filter(row =>
      row.edgeKind !== "weak" && !(this.owned && row.edgeKind === "refWeak") && row.role !== "property" && row.type !== VARTYPE.RAWSTRUCT
      && !(row.edgeKind === "embed" && row.edgeType.length === 0));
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
