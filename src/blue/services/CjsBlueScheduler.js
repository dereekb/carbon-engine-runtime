// Ours: `blue.scheduler`, frame time (docs projects/blue-lifetime-plan.md § `blue.scheduler`; the rulings are the
// graph methods review § 3, round 2, points 6 and 8, and round 3, point 7). Carbon has no frame-budget allocator:
// each manager spends its own slice, and BlueOS's pump ticks them each frame (blue/src/BlueOS.cpp:641-775).
// Nothing calls it yet: no manager is added, and Blue's pump neither begins its frames nor reports their use.
import { CjsGraph } from "../../global/graph/CjsGraph.js";

/**
 * A manager the scheduler sets the budget of.
 *
 * @typedef {object} CjsBlueSchedulerEntry
 * @property {object} manager The manager.
 * @property {string} member The manager's own budget member, which the scheduler sets each frame.
 * @property {number} slice The manager's own share of the frame, in milliseconds.
 * @property {number} unit Milliseconds in one unit of `member`: 1 for a member in milliseconds, 1000 for seconds.
 * @property {number} allowance This frame's allowance, in milliseconds.
 * @property {number} remaining What is left of this frame's allowance, in milliseconds.
 * @property {number} overrun Time spent past earlier allowances and not yet paid back, in milliseconds.
 */

/**
 * What the scheduler reads from a walk plan; blue.traversal owns plans, and a merged plan is resumable only if
 * all the plans merged into it are.
 *
 * @typedef {object} CjsBlueWalkPlan
 * @property {boolean} resumable Whether the walk may stop and carry on in a later frame; false by default.
 */

/**
 * `CjsBlueScheduler` - one frame budget, shared out as per-manager allowances. Each manager has its own slice;
 * its allowance for a frame is what is left of its slice once earlier overruns are paid back, and the scheduler
 * writes it to the manager's own budget member, which the manager reads as Carbon's managers read theirs. A
 * manager's walks run when the root's last walk cost fits in what is left of its allowance, or, for a resumable
 * walk, while anything is left; a deadline forces a walk regardless, and what it overruns comes out of later
 * frames. It holds no state per root: a root's last walk cost lives in its `__cjs`.
 *
 * Modelled on: BlueResMan::Update (blue/src/BlueResMan.cpp:440-464)
 */
export class CjsBlueScheduler
{
  /**
   * The managers, in the order they were added.
   * @type {CjsBlueSchedulerEntry[]}
   */
  _entries = [];

  /**
   * Adds a manager with its own slice of the frame. Its budget member is set at the next BeginFrame.
   *
   * @param {object} manager The manager.
   * @param {string} member Its budget member, such as the desMan's `maxTimeForPendingDeletes`.
   * @param {number} slice Its share of the frame, in milliseconds, such as Carbon's 1 ms for pending deletes
   *   (BlueClasses.cpp:241) or 5 ms for resMan's main thread (BlueResMan.cpp:78).
   * @param {number} unit Milliseconds in one unit of `member`: 1 for milliseconds, 1000 for seconds.
   * @returns {void}
   */
  AddManager(manager, member, slice, unit)
  {
    this._entries.push({
      manager,
      member,
      slice,
      unit,
      allowance: 0,
      remaining: 0,
      overrun: 0
    });
  }

  /**
   * The frame budget: every manager's slice together, in milliseconds.
   *
   * @returns {number} The budget.
   */
  GetFrameBudget()
  {
    let budget = 0;
    for (let i = 0; i < this._entries.length; i++) budget += this._entries[i].slice;
    return budget;
  }

  /**
   * Starts a frame: each manager's allowance is `max(0, slice - overrun)`, what it cuts pays back the overrun,
   * and the allowance is written to the manager's budget member.
   *
   * @returns {void}
   */
  BeginFrame()
  {
    for (let i = 0; i < this._entries.length; i++)
    {
      const entry = this._entries[i];
      entry.allowance = Math.max(0, entry.slice - entry.overrun);
      entry.overrun = Math.max(0, entry.overrun - entry.slice);
      entry.remaining = entry.allowance;
      entry.manager[entry.member] = entry.allowance / entry.unit;
    }
  }

  /**
   * Records time a manager spent this frame. What goes past its allowance is overrun, paid back from later frames.
   *
   * @param {object} manager An added manager.
   * @param {number} used Milliseconds spent.
   * @returns {void}
   */
  RecordUse(manager, used)
  {
    const entry = this._GetEntry(manager);
    entry.remaining -= used;
    if (entry.remaining < 0)
    {
      entry.overrun -= entry.remaining;
      entry.remaining = 0;
    }
  }

  /**
   * Whether a manager's walk of a root runs this frame. Past a deadline it always does. A resumable walk runs
   * while any of the allowance is left; any other walk runs whole, so it runs only when the root's last walk cost
   * fits in what is left.
   *
   * @param {object} manager The added manager that walks.
   * @param {object} root The root to walk.
   * @param {CjsBlueWalkPlan} plan The walk's plan, merged if it serves several.
   * @param {boolean} deadline Whether the walk is due now whatever it costs.
   * @returns {boolean} Whether to walk.
   */
  CanWalk(manager, root, plan, deadline)
  {
    if (deadline) return true;

    const entry = this._GetEntry(manager);
    if (plan.resumable) return entry.remaining > 0;
    return CjsGraph.getState(root).walkCost <= entry.remaining;
  }

  /**
   * Records a whole walk: its cost becomes the root's last walk cost, and is spent from the manager's allowance.
   * A resumable walk spread over frames reports each part with RecordUse instead.
   *
   * @param {object} manager The added manager that walked.
   * @param {object} root The root walked.
   * @param {number} cost Milliseconds the walk took.
   * @returns {void}
   */
  RecordWalk(manager, root, cost)
  {
    CjsGraph.getState(root).walkCost = cost;
    this.RecordUse(manager, cost);
  }

  /**
   * An added manager's entry.
   *
   * @param {object} manager The manager.
   * @returns {CjsBlueSchedulerEntry} Its entry.
   */
  _GetEntry(manager)
  {
    let i = 0;
    while (this._entries[i].manager !== manager) i++;
    return this._entries[i];
  }
}
