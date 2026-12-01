// Ours: `blue.traversal`, the JavaScript-only walks over the object graph (blue-traversal-scheduler.md,
// blue-lifetime-plan.md § blue.traversal; graph-methods-review.md §§ 2-3). Blue's own EnumerateChildren and Find stay
// Carbon's and do not come here. Nothing calls it yet.
//
// How each walk looks at objects is its plan's settings (CjsBlueTraversalPlan): the claims walk follows only what an
// object owns and keeps out of resources; the others follow everything an object uses. The prebuilt
// plans read every kind of row (BLUE | BLUE_IMPOSTER | CJS): a member our side adds can hold a resource or an object
// a pending object needs.
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { ResourceHandlerMode } from "../../global/consts/resourceHandlerMode.js";
import { ICjsGraphRoot } from "../../global/graph/ICjsGraphRoot.js";
import { IRoot } from "../exposure/IRoot.js";
import { CjsBlueTraversalPlan } from "./CjsBlueTraversalPlan.js";
import { CjsBlueTraversalWalk } from "./CjsBlueTraversalWalk.js";

/** Every kind of row. */
const ALL_ROWS = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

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
 * Whether a class's instances carry graph state (`__cjs`, declared by IRoot and ICjsGraphRoot), so a pending mark can
 * be on them: what the claims plan visits. A structure record or a helper class has none.
 *
 * @param {ClassInfo} info The class.
 * @returns {boolean} Whether the class is, or has as a base, IRoot or ICjsGraphRoot.
 */
function HasGraphState(info)
{
  const { bases } = ClassInfo.ready(info).compiled;
  return info.ctor === IRoot || info.ctor === ICjsGraphRoot || bases.includes(IRoot) || bases.includes(ICjsGraphRoot);
}

/**
 * Whether a class's instances are no resources: what the claims plan enters.
 *
 * @param {ClassInfo} info The class.
 * @returns {boolean} Whether its handler mode is not RESOURCE.
 */
function IsNoResource(info)
{
  return !IsResource(info);
}

/**
 * What the claims plan visits: a class with graph state that is no resource.
 *
 * @param {ClassInfo} info The class.
 * @returns {boolean} Whether to visit it.
 */
function HasGraphStateNoResource(info)
{
  return IsNoResource(info) && HasGraphState(info);
}

/**
 * Every class: what `Traverse` visits.
 *
 * @returns {boolean} True.
 */
function Every()
{
  return true;
}

/**
 * `blue.traversal`: the prebuilt walks and the generic one, over compiled plans. A walk the caller does not keep runs
 * whole on a walk of its own nesting depth; a resumable walk is the caller's own `CjsBlueTraversalWalk`. Carbon's
 * AllReferences::Update walks everything reachable from a root within a time budget, and EnumerateChildren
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
   * The GetResources plan: matches each resource, reading every kind of row; runs whole. `GetResources` supplies the
   * visit that collects them.
   *
   * @type {CjsBlueTraversalPlan}
   */
  resourcesPlan = new CjsBlueTraversalPlan({ mask: ALL_ROWS, match: IsResource });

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
   * The claims plan: calls `claim(object, parent, row, index)` on every object reached that carries graph state and
   * is no resource, reading every kind of row and following only what each object owns (no `refWeak`); it does not
   * enter a resource, which is resMan's, outside the desMan's remit. Runs whole (graph-methods-review.md § 3). The
   * destruction manager supplies the claim.
   *
   * @param {(object: object, parent: (object|null), row: (object|null), index: number) => void} claim The visit.
   * @returns {CjsBlueTraversalPlan} The plan.
   */
  CreateClaimsPlan(claim)
  {
    return new CjsBlueTraversalPlan({
      mask: ALL_ROWS,
      edges: [ "embed", "ref" ],
      enter: IsNoResource,
      match: HasGraphStateNoResource,
      visit: claim
    });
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
    return this._Run(root, plan, null);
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
    return this._Run(root, this._plans[mask] ??= new CjsBlueTraversalPlan({ mask, match: Every }), visit);
  }

  /**
   * Calls `KeepAlive()` on every object beneath `root` that has it, whole. The scheduler's slices run
   * `keepAlivePlan` on a walk of their own.
   *
   * @param {object} root Where the walk starts.
   * @returns {number} How many objects it reached.
   */
  KeepGraphAlive(root)
  {
    return this._Run(root, this.keepAlivePlan, null);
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
    this._Run(root, this.resourcesPlan, resource => { out.push(resource); });
    return out;
  }

  /**
   * Runs a whole walk on the walk of this nesting depth. The walk lets go of what it holds when its `Run` ends.
   *
   * @param {object} root Where the walk starts.
   * @param {CjsBlueTraversalPlan} plan The plan.
   * @param {Function|null} visit The visit of a plan that has none of its own.
   * @returns {number} How many objects it reached.
   */
  _Run(root, plan, visit)
  {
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
      this._depth--;
    }
  }
}
