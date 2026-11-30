// Ours: `blue.traversal`, the JavaScript-only walks over the object graph (blue-traversal-scheduler.md,
// blue-lifetime-plan.md § blue.traversal; graph-methods-review.md § 2 and § 3, round 3). Blue's own EnumerateChildren
// and Find stay Carbon's and do not come here. Nothing calls it yet.
//
// Every walk follows each owned object member of the rows its plan's mask names, and no weak one. The prebuilt
// plans read every kind of row (BLUE | BLUE_IMPOSTER | CJS): a member our side adds can hold a resource or an object
// a pending object needs.
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { ResourceHandlerMode } from "../../global/consts/resourceHandlerMode.js";
import { CjsBlueTraversalPlan } from "./CjsBlueTraversalPlan.js";
import { CjsBlueTraversalWalk } from "./CjsBlueTraversalWalk.js";

/** Every kind of row. */
const ALL_ROWS = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

/**
 * The array the running GetResources fills, so its visit makes no closure per call.
 *
 * @type {Array<object>|null}
 */
let collecting = null;

/**
 * Whether a class has `KeepAlive`: what the keep-alive plan visits.
 *
 * @param {ClassInfo} info The class.
 * @returns {boolean} Whether its instances have the method.
 */
function HasKeepAlive(info)
{
  return typeof info.ctor.prototype.KeepAlive === "function";
}

/**
 * The keep-alive plan's visit: the object renews its own links, and only those.
 *
 * @param {object} object The object.
 * @returns {void}
 */
function KeepAlive(object)
{
  object.KeepAlive();
}

/**
 * Whether a class's instances are resources: what the GetResources plan visits.
 *
 * @param {ClassInfo} info The class.
 * @returns {boolean} Whether its handler mode is RESOURCE.
 */
function IsResource(info)
{
  return info.ctor.resourceHandlerMode === ResourceHandlerMode.RESOURCE;
}

/**
 * The GetResources plan's visit: one resource, into the array being filled.
 *
 * @param {object} resource The resource.
 * @returns {void}
 */
function Collect(resource)
{
  collecting.push(resource);
}

/**
 * Every class: what the claims plan and `Traverse` visit.
 *
 * @returns {boolean} True.
 */
function Every()
{
  return true;
}

/**
 * `blue.traversal`: the prebuilt walks and the generic one, over compiled plans. A walk the caller does not keep runs
 * whole on a walk of its own nesting depth, which lets go of everything when it ends; a resumable walk is the
 * caller's (`CreateWalk`).
 *
 * Carbon's AllReferences::Update walks everything reachable from a root within a time budget, and EnumerateChildren
 * (blueexposure/include/Find.h:66-148) says which rows hold children.
 *
 * Modelled on: AllReferences::Update (blue/src/AllReferences.cpp:25-136)
 */
export class CjsBlueTraversal
{
  /**
   * The keep-alive plan: calls `KeepAlive()` on each object reached whose class has it, reading every kind of row,
   * structures included; resumable.
   *
   * @type {CjsBlueTraversalPlan}
   */
  keepAlivePlan = new CjsBlueTraversalPlan({ mask: ALL_ROWS, resumable: true, match: HasKeepAlive, visit: KeepAlive });

  /**
   * The GetResources plan: collects each resource reached, reading every kind of row; runs whole.
   *
   * @type {CjsBlueTraversalPlan}
   */
  resourcesPlan = new CjsBlueTraversalPlan({ mask: ALL_ROWS, match: IsResource, visit: Collect });

  /**
   * `Traverse`'s plans by row mask, made on first use; their walks supply the visit.
   *
   * @type {CjsBlueTraversalPlan[]}
   */
  _plans = [];

  /**
   * The walks of whole walks, by nesting depth, kept for reuse.
   *
   * @type {CjsBlueTraversalWalk[]}
   */
  _walks = [];

  /**
   * How many whole walks are running, one inside another's visit.
   *
   * @type {number}
   */
  _depth = 0;

  /**
   * The claims plan: calls `claim(object, parent, row, index)` on every object reached, reading every kind of row;
   * runs whole (graph-methods-review.md § 3, round 3, point 7). The destruction manager supplies the claim.
   *
   * @param {(object: object, parent: (object|null), row: (object|null), index: number) => void} claim The visit.
   * @returns {CjsBlueTraversalPlan} The plan.
   */
  CreateClaimsPlan(claim)
  {
    return new CjsBlueTraversalPlan({ mask: ALL_ROWS, match: Every, visit: claim });
  }

  /**
   * A walk for the caller to keep: `Start(root, plan)`, then `Run(budget)` until it answers true. A resumable plan's
   * walk stops when its budget runs out and resumes on the next `Run`.
   *
   * @returns {CjsBlueTraversalWalk} The walk.
   */
  CreateWalk()
  {
    return new CjsBlueTraversalWalk();
  }

  /**
   * Walks a plan whole from `root`, a merged plan included.
   *
   * @param {object} root Where the walk starts.
   * @param {CjsBlueTraversalPlan} plan The plan.
   * @returns {number} How many objects it reached.
   */
  Walk(root, plan)
  {
    const walk = this._walks[this._depth] ??= new CjsBlueTraversalWalk();
    this._depth++;
    try
    {
      walk.Start(root, plan);
      walk.Run();
      return walk.count;
    }
    finally
    {
      walk.Clear();
      this._depth--;
    }
  }

  /**
   * The generic walk, whole: `visit(object, parent, row, index)` for every object reached from `root`, the root
   * first with null, null and -1; returning false skips that object's children.
   *
   * @param {object} root Where the walk starts.
   * @param {(object: object, parent: (object|null), row: (object|null), index: number) => (boolean|void)} visit The visit.
   * @param {object} [options] The walk.
   * @param {number} [options.mask=ClassInfo.RowMask.BLUE] The kinds of row to read.
   * @returns {number} How many objects it reached.
   */
  Traverse(root, visit, { mask = ClassInfo.RowMask.BLUE } = {})
  {
    const plan = this._plans[mask] ??= new CjsBlueTraversalPlan({ mask, match: Every });
    const walk = this._walks[this._depth] ??= new CjsBlueTraversalWalk();
    this._depth++;
    try
    {
      walk.Start(root, plan, visit);
      walk.Run();
      return walk.count;
    }
    finally
    {
      walk.Clear();
      this._depth--;
    }
  }

  /**
   * Calls `KeepAlive()` on every object beneath `root` that has it, whole. The scheduler's slices use
   * `keepAlivePlan` on a walk of its own (`CreateWalk`).
   *
   * @param {object} root Where the walk starts.
   * @returns {number} How many objects it reached.
   */
  KeepGraphAlive(root)
  {
    return this.Walk(root, this.keepAlivePlan);
  }

  /**
   * The resources reachable from `root`, each once, `root` included when it is one; replaces `out`'s contents.
   *
   * @param {object} root Where the walk starts.
   * @param {Array<object>} out The array to fill.
   * @returns {Array<object>} `out`.
   */
  GetResources(root, out)
  {
    out.length = 0;
    // A visit inside another walk may run a GetResources of its own; the outer array comes back after it.
    const outer = collecting;
    collecting = out;
    try
    {
      this.Walk(root, this.resourcesPlan);
    }
    finally
    {
      collecting = outer;
    }
    return out;
  }
}
