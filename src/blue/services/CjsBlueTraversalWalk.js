// Ours: one walk of a `CjsBlueTraversalPlan` (blue-traversal-scheduler.md). Iterative, depth first, each
// object once. A resumable plan's walk keeps its stack and its set of objects reached between calls and stops when
// its budget runs out; any other runs whole. What it holds is let go when it ends, whether it finishes or throws.
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { BlueOS } from "./BlueOS.js";

/**
 * A walk: `Start` it at a root under a plan, then `Run` it until it answers true. Carbon's AllReferences::Update keeps
 * its stack across calls, checks its deadline before each object it takes off the stack, and enumerates each object's
 * children (EnumerateChildren, blueexposure/include/Find.h:66-148), pushing those it has not reached in this pass.
 *
 * Modelled on: AllReferences::Update (blue/src/AllReferences.cpp:25-136)
 */
export class CjsBlueTraversalWalk
{
  /**
   * How many objects the walk has reached since it started.
   *
   * @type {number}
   */
  count = 0;

  /**
   * The plan; null when the walk is idle.
   *
   * @type {import("./CjsBlueTraversalPlan.js").CjsBlueTraversalPlan|null}
   */
  _plan = null;

  /**
   * The plan's parts array, read on the hot path.
   *
   * @type {import("./CjsBlueTraversalPlan.js").CjsBlueTraversalPart[]|null}
   */
  _parts = null;

  /**
   * The visit of each of the plan's plans, by bit.
   *
   * @type {Function[]}
   */
  _visits = [];

  /**
   * Objects reached whose children are still to read, each followed by its part's members: Carbon's `m_stack`.
   *
   * @type {Array<object|Array>}
   */
  _stack = [];

  /**
   * Every object reached in this walk.
   *
   * @type {Set<object>}
   */
  _seen = new Set();

  /**
   * Starts a walk at `root`: visits it as the plan says, and leaves its children to `Run`.
   *
   * @param {object} root Where the walk starts.
   * @param {import("./CjsBlueTraversalPlan.js").CjsBlueTraversalPlan} plan The plan.
   * @param {Function|null} [visit=null] The visit of a plan that has none of its own (`CjsBlueTraversal.Traverse`).
   * @returns {void}
   */
  Start(root, plan, visit = null)
  {
    this._Begin(plan, visit);
    try
    {
      this._Reach(root, null, null, -1);
    }
    catch (error)
    {
      this.Clear();
      throw error;
    }
  }

  /**
   * Walks on. A resumable plan's walk stops once `budget` milliseconds have passed and answers false, to resume on
   * the next call; it checks before each object it takes off the stack, as Carbon does. Any other runs to the end.
   * At the end, or on an error, the walk lets go of everything it holds.
   *
   * @param {number} [budget=Infinity] Milliseconds this call may take.
   * @returns {boolean} True when the walk has ended.
   */
  Run(budget = Infinity)
  {
    const timed = this._plan.resumable && budget !== Infinity;
    const end = timed ? BlueOS.monotonic() + budget : Infinity;
    const stack = this._stack;
    let suspended = false;
    try
    {
      this._plan.Refresh();
      while (stack.length !== 0)
      {
        if (timed && BlueOS.monotonic() > end)
        {
          suspended = true;
          return false;
        }

        const members = stack.pop();
        const object = stack.pop();
        for (let i = 0; i < members.length; i++)
        {
          const member = members[i];
          const value = (member.index < 0 ? object : object[member.key])[member.slot];
          if (value === null) continue;

          if (member.collection === null)
          {
            this._Reach(value, object, member, -1);
          }
          else if (member.collection === "list" || member.collection === "array")
          {
            for (let j = 0; j < value.length; j++)
            {
              if (value[j] !== null) this._Reach(value[j], object, member, j);
            }
          }
          else
          {
            let j = 0;
            for (const item of value.values())
            {
              if (item !== null) this._Reach(item, object, member, j);
              j++;
            }
          }
        }
      }
      return true;
    }
    finally
    {
      if (!suspended) this.Clear();
    }
  }

  /**
   * Lets go of everything the walk holds: its stack, the objects reached, the plan and its visits. `count` stays, for
   * whoever measures the walk.
   *
   * @returns {void}
   */
  Clear()
  {
    this._stack.length = 0;
    this._seen.clear();
    this._visits.length = 0;
    this._plan = null;
    this._parts = null;
  }

  /**
   * Takes a plan, with nothing reached yet.
   *
   * @param {import("./CjsBlueTraversalPlan.js").CjsBlueTraversalPlan} plan The plan.
   * @param {Function|null} visit The visit of a plan that has none of its own.
   * @returns {void}
   */
  _Begin(plan, visit)
  {
    this.Clear();
    plan.Refresh();
    this._plan = plan;
    this._parts = plan._parts;
    for (let k = 0; k < plan.plans.length; k++) this._visits[k] = plan.plans[k].visit ?? visit;
    this.count = 0;
  }

  /**
   * Reaches one object, unless the walk has: visits it for each plan that visits its class, then leaves its children
   * on the stack unless a visit answered false or the class has none.
   *
   * @param {object} object The object.
   * @param {object|null} parent Where it was found; null for the root.
   * @param {import("./CjsBlueTraversalPlan.js").CjsBlueTraversalMember|null} member The member it was found in; null
   *   for the root.
   * @param {number} index Its place in that member's collection; -1 for a single object or the root.
   * @returns {void}
   */
  _Reach(object, parent, member, index)
  {
    if (this._seen.has(object)) return;
    this._seen.add(object);
    this.count++;

    // A plain object (a raw struct) has no class of its own and takes its member's declared class.
    const classIndex = object.constructor[ClassInfo.indexKey];
    const part = classIndex === undefined
      ? this._plan.GetPart(member.plainInfo)
      : this._parts[classIndex] ?? this._plan.GetPart(ClassInfo.findNearest(object.constructor));

    let prune = false;
    for (let matches = part.matches, k = 0; matches !== 0; matches >>>= 1, k++)
    {
      if ((matches & 1) !== 0 && this._visits[k](object, parent, member === null ? null : member.row, index) === false) prune = true;
    }
    if (!prune && part.members.length !== 0) this._stack.push(object, part.members);
  }
}
