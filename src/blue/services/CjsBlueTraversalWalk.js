// Ours: one walk of a `CjsBlueTraversalPlan` (blue-traversal-scheduler.md). Iterative, depth first, each
// object once. A resumable plan's walk keeps its stack and its set of objects reached between calls and stops when
// its budget runs out; any other runs whole. What it holds is let go when it ends, whether it finishes or throws.
// The plan's stop states end the walk at an object (`CjsBlueTraversalPlan.stopStates`; the states are the desMan's,
// blue-lifetime-plan.md § The object state).
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { BlueOS } from "./BlueOS.js";

/**
 * Whether a walk stops at an object: its state is one of the plan's stop states. An object with no state, or a record
 * with no `__cjs` at all, does not stop it.
 *
 * @param {object} object The object.
 * @param {number} stopBits The plan's `_stopBits`.
 * @returns {boolean} Whether to leave it unvisited and unentered.
 */
function Stops(object, stopBits)
{
  const state = object.__cjs;
  return state != null && (stopBits & (1 << (state.state + 1))) !== 0;
}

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
   * Class definitions used when this walk first reaches its root; queued member arrays belong to that revision.
   *
   * @type {number}
   */
  _revision = -1;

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
   * The root, until the first `Run` reaches it.
   *
   * @type {object|null}
   */
  _root = null;

  /**
   * Starts a walk at `root` under a plan; `Run` reaches the root first. A walk that has ended, or was cleared, is
   * started again before it runs.
   *
   * @param {object} root Where the walk starts.
   * @param {import("./CjsBlueTraversalPlan.js").CjsBlueTraversalPlan} plan The plan.
   * @param {Function|null} [visit=null] The visit of a plan that has none of its own (`CjsBlueTraversal.Traverse`).
   * @returns {void}
   */
  Start(root, plan, visit = null)
  {
    this.Clear();
    plan.Refresh();
    this._plan = plan;
    this._parts = plan._parts;
    for (let k = 0; k < plan.plans.length; k++) this._visits[k] = plan.plans[k].visit ?? visit;
    this._root = root;
    this.count = 0;
  }

  /**
   * Walks on. A resumable plan's walk stops once `budget` milliseconds have passed and answers false, to resume on
   * the next call; it checks before each object it takes off the stack, as Carbon does. Any other runs to the end.
   * At the end, or on an error, the walk lets go of everything it holds: this is the one place it does. Calling `Run`
   * again from one of the walk's own visits is not supported; a visit that needs a walk runs another one. A walk that
   * has ended is started again before it runs.
   *
   * @param {number} [budget=Infinity] Milliseconds this call may take.
   * @returns {boolean} True when the walk has ended.
   * @throws {Error} When definitions changed while member arrays were queued; start a new walk to use them.
   */
  Run(budget = Infinity)
  {
    const timed = this._plan.resumable && budget !== Infinity;
    const end = timed ? BlueOS.monotonic() + budget : Infinity;
    const stack = this._stack;
    let suspended = false;
    try
    {
      if (stack.length !== 0 && this._revision !== ClassInfo._revision)
      {
        throw new Error("CjsBlueTraversalWalk.Run: class definitions changed; restart the walk.");
      }
      this._plan.Refresh();
      if (this._root !== null)
      {
        this._revision = ClassInfo._revision;
        const root = this._root;
        this._root = null;
        this._Reach(root, null, null, -1);
      }

      while (stack.length !== 0)
      {
        if (timed && BlueOS.monotonic() > end)
        {
          suspended = true;
          return false;
        }

        const members = stack.pop();
        const object = stack.pop();
        if (Stops(object, this._plan._stopBits)) continue;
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
    this._revision = -1;
    this._root = null;
  }

  /**
   * Reaches one object, unless the walk has or it stops the walk (`Stops`): visits it for each plan that visits its
   * class, then leaves its children on the stack unless a visit answered false or the class has none.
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
    if (Stops(object, this._plan._stopBits)) return;
    this.count++;

    // A plain object has no class of its own and takes its member's declared class.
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
