// Ours: a compiled walk plan for `blue.traversal` (blue-traversal-scheduler.md; graph-methods-review.md
// § 2 and § 3, round 3). A plan says which rows a walk reads (the row mask), which classes it visits and what it
// calls there, and whether its walk may stop and resume. Each class's part is compiled once, on first sight, into an
// array by `ClassInfo.index`, and the array is dropped when a definition changes (`ClassInfo._revision`).
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";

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
   * Whether the walk may stop when its budget runs out and resume on its next call; a walk that may not runs whole.
   * A merged plan is resumable only if all its plans are (graph-methods-review.md § 3, round 3, point 7).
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
   * @param {boolean} [options.resumable=false] Whether the walk may stop and resume.
   * @param {((info: ClassInfo) => boolean)|null} [options.match=null] Whether the plan visits a class.
   * @param {Function|null} [options.visit=null] What the plan calls for an object it visits.
   */
  constructor({ mask = ClassInfo.RowMask.BLUE, resumable = false, match = null, visit = null } = {})
  {
    this.mask = mask;
    this.resumable = resumable;
    this.match = match;
    this.visit = visit;
  }

  /**
   * One plan serving several: it reads every row any of them reads, visits a class for each plan that visits it, and
   * is resumable only if all of them are. A visit returning false skips the object's children for all of them.
   *
   * @param {CjsBlueTraversalPlan[]} plans The plans, at most 32.
   * @returns {CjsBlueTraversalPlan} The merged plan.
   */
  static merge(plans)
  {
    const merged = new CjsBlueTraversalPlan({ mask: 0, resumable: true });
    for (const plan of plans)
    {
      merged.mask |= plan.mask;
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
   * Compiles a class's part and keeps it. A merged plan's is its plans' parts together.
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
   * A plan's own part: every row of its mask that holds objects and owns them, with Carbon's rule for which rows hold
   * children, and its match.
   *
   * - A weak row (`type.object.weak`, `type.object.ref.weak`) is not owned and is not followed (graph-methods-review.md
   *   § 3, round 3, point 9).
   * - A property row is not read: Carbon's EnumerateChildren reads only rows with a size (Find.h:78), and a property
   *   row has none (MAP_PROPERTY, BlueExposureMacrosPython.h:182-188).
   * - A structure list is entered only when its record class is visited or has children of its own (§ 2): a record
   *   holds no objects in Carbon (IBlueStructureList.h:15-24).
   * - A member's rows of one key are read once.
   *
   * @param {ClassInfo} info The class.
   * @returns {CjsBlueTraversalPart} The part.
   */
  _CompileOwnPart(info)
  {
    const part = { members: [], matches: 0 };
    // Kept before the members compile, so a structure list of its own class finds it.
    this._parts[info.index] = part;
    part.matches = this.match(info) ? 1 : 0;

    const { objects, lists } = info.GetAllObjectMembers(this.mask);
    for (const row of [ ...objects, ...lists ])
    {
      if (row.edgeKind === "weak" || row.edgeKind === "refWeak" || row.role === "property") continue;
      if (part.members.some(member => member.key === row.key && member.index === row.index)) continue;
      if (row.structClass !== null)
      {
        const record = this.GetPart(CjsBlueTraversalPlan._resolve(row.structClass));
        if (record.matches === 0 && record.members.length === 0) continue;
      }
      part.members.push({
        row,
        key: row.key,
        index: row.index,
        slot: row.slot,
        collection: row.collection,
        plainInfo: row.edgeType.length === 0 ? null : CjsBlueTraversalPlan._resolve(row.edgeType[0])
      });
    }
    return part;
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
   * A declared class, by registered name or constructor, as a row names it; null when it has no record.
   *
   * @param {string|Function} type The class.
   * @returns {ClassInfo|null} Its record, built.
   */
  static _resolve(type)
  {
    return typeof type === "string" ? ClassInfo._byName.get(type) ?? null : ClassInfo.findNearest(type);
  }
}
