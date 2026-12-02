// Ours: `blue.scheduler`, frame time (docs projects/blue-lifetime-plan.md § `blue.scheduler`; the rulings are in
// graph-methods-review.md § 3). Carbon has no frame-budget allocator: each manager spends its own slice, and BlueOS's
// pump ticks them each frame. Nothing calls it yet: no manager or walk is added, and Blue's pump neither begins its
// frames nor reports their use.
import { CjsGraph } from "../../global/graph/CjsGraph.js";

/**
 * A manager whose budget member the scheduler sets.
 *
 * @typedef {object} CjsBlueSchedulerManager
 * @property {object} manager The manager.
 * @property {string} member The manager's own budget member.
 * @property {number} slice The manager's own slice of the frame, in milliseconds; above 0.
 * @property {number} unit Milliseconds in one unit of `member`: 1 for a member in milliseconds, 1000 for seconds.
 */

/**
 * A walk that runs in the scheduler's own time.
 *
 * @typedef {object} CjsBlueSchedulerWalk
 * @property {CjsBlueWalkPlan} plan The walk's plan.
 * @property {number} slice The walk's slice of the frame, in milliseconds.
 * @property {number} deadline Frames the walk has to complete a pass before it is forced.
 * @property {number} used Milliseconds the walk has spent this frame.
 * @property {number} waited Frames since the walk last completed a pass.
 */

/**
 * What the scheduler reads from a walk plan; blue.traversal owns plans, and a merged plan is resumable only if
 * all the plans merged into it are.
 *
 * @typedef {object} CjsBlueWalkPlan
 * @property {boolean} resumable Whether the walk may stop and carry on in a later frame; false by default.
 */

/**
 * `CjsBlueScheduler` - shares out the frame. Each manager keeps its own slice, as Carbon's do, and the scheduler
 * writes it to the manager's own budget member each frame; Blue's pump reports what each one used, and what goes
 * past a slice is this frame's overrun. The walks run in the scheduler's own time, their slices together: its
 * allowance is `max(0, walks' slices - overrun so far this frame)`, taken once, and each walk spends from what is
 * left of it, up to what is left of its own slice. A whole walk runs when the root's last walk
 * cost, kept in the root's `__cjs`, fits; a resumable one while anything is left. A walk that has had `deadline`
 * frames without completing a pass is forced until it completes one.
 *
 * Modelled on: BlueOS::PumpOSInternal (blue/src/BlueOS.cpp:647-779)
 */
export class CjsBlueScheduler
{
  /**
   * The managers, in the order they were added.
   * @type {CjsBlueSchedulerManager[]}
   */
  _managers = [];

  /**
   * The walks, in the order they were added.
   * @type {CjsBlueSchedulerWalk[]}
   */
  _walks = [];

  /**
   * Milliseconds the managers have spent past their slices this frame.
   * @type {number}
   */
  _overrun = 0;

  /**
   * The scheduler's own time: every walk's slice together, in milliseconds.
   * @type {number}
   */
  _walkSlice = 0;

  /**
   * Milliseconds the walks have spent this frame.
   * @type {number}
   */
  _walkUsed = 0;

  /**
   * Adds a manager with its own slice of the frame. Its budget member is set at the next BeginFrame.
   *
   * @param {object} manager The manager.
   * @param {string} member Its budget member, such as the desMan's `maxTimeForPendingDeletes`.
   * @param {number} slice Its slice in milliseconds, above 0, such as Carbon's 1 ms for pending deletes
   *   (BlueClasses.cpp:241) or 5 ms for resMan's main thread (BlueResMan.cpp:78).
   * @param {number} unit Milliseconds in one unit of `member`: 1 for milliseconds, 1000 for seconds.
   * @returns {void}
   */
  AddManager(manager, member, slice, unit)
  {
    this._managers.push({
      manager,
      member,
      slice,
      unit
    });
  }

  /**
   * Adds a walk with its slice of the scheduler's time and its deadline.
   *
   * @param {CjsBlueWalkPlan} plan The walk's plan, such as the claims walk's.
   * @param {number} slice Its slice in milliseconds.
   * @param {number} deadline Frames it has to complete a pass; from the next one it is forced.
   * @returns {void}
   */
  AddWalk(plan, slice, deadline)
  {
    this._walks.push({
      plan,
      slice,
      deadline,
      used: 0,
      waited: 0
    });
    this._walkSlice += slice;
  }

  /**
   * Starts a frame: no overrun yet, each manager's slice written to its budget member, and each walk's time
   * renewed and one more frame on its wait.
   *
   * @returns {void}
   */
  BeginFrame()
  {
    this._overrun = 0;
    this._walkUsed = 0;

    for (let i = 0; i < this._managers.length; i++)
    {
      const entry = this._managers[i];
      entry.manager[entry.member] = entry.slice / entry.unit;
    }

    for (let i = 0; i < this._walks.length; i++)
    {
      const walk = this._walks[i];
      walk.used = 0;
      walk.waited++;
    }
  }

  /**
   * Records what a manager spent this frame; what goes past its slice is overrun, taken from the walks' time.
   *
   * @param {object} manager An added manager.
   * @param {number} used Milliseconds spent.
   * @returns {void}
   */
  RecordUse(manager, used)
  {
    let i = 0;
    while (this._managers[i].manager !== manager) i++;
    const slice = this._managers[i].slice;
    if (used > slice) this._overrun += used - slice;
  }

  /**
   * The milliseconds a walk of a root may take now, for the walk's `Run(budget)`; 0 means not now. A walk past its
   * deadline gets Infinity. A resumable walk gets what is left of its allowance. Any other walk runs whole, so it
   * gets Infinity when allowance is positive and the root's last walk cost fits in what is left, else 0. A root
   * never walked has cost 0, so its first whole walk runs while allowance remains.
   *
   * @param {CjsBlueWalkPlan} plan An added walk's plan.
   * @param {object} root The root to walk.
   * @returns {number} Milliseconds, 0, or Infinity.
   */
  GetWalkTime(plan, root)
  {
    const walk = this._GetWalk(plan);
    if (walk.waited > walk.deadline) return Infinity;

    const left = Math.max(0, Math.min(walk.slice - walk.used, this._walkSlice - this._overrun - this._walkUsed));
    if (left === 0 || plan.resumable) return left;
    return CjsGraph.getState(root).walkCost <= left ? Infinity : 0;
  }

  /**
   * Records a whole walk of a root: its cost becomes the root's last walk cost and is spent from the walk's time.
   *
   * @param {CjsBlueWalkPlan} plan An added walk's plan.
   * @param {object} root The root walked.
   * @param {number} cost Milliseconds the walk took.
   * @returns {void}
   */
  RecordWalk(plan, root, cost)
  {
    CjsGraph.getState(root).walkCost = cost;
    this.RecordWalkPart(plan, cost);
  }

  /**
   * Records part of a resumable walk, spent from the walk's time.
   *
   * @param {CjsBlueWalkPlan} plan An added walk's plan.
   * @param {number} used Milliseconds the part took.
   * @returns {void}
   */
  RecordWalkPart(plan, used)
  {
    this._GetWalk(plan).used += used;
    this._walkUsed += used;
  }

  /**
   * Says that a walk has completed a pass over every root; its deadline starts again.
   *
   * @param {CjsBlueWalkPlan} plan An added walk's plan.
   * @returns {void}
   */
  EndPass(plan)
  {
    this._GetWalk(plan).waited = 0;
  }

  /**
   * An added walk's entry.
   *
   * @param {CjsBlueWalkPlan} plan The walk's plan.
   * @returns {CjsBlueSchedulerWalk} Its entry.
   */
  _GetWalk(plan)
  {
    let i = 0;
    while (this._walks[i].plan !== plan) i++;
    return this._walks[i];
  }
}
