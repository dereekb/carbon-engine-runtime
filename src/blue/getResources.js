import { CjsGraph } from "../global/graph/CjsGraph.js";
import { ResourceHandlerMode } from "../global/consts/resourceHandlerMode.js";

/**
 * The resource selection follows owned embed/ref members. Members marked notOwned and Carbon's weak references
 * are skipped by the traversal; their holders manage them elsewhere. Structure lists remain excluded: their items
 * are records, not objects.
 *
 * @type {object}
 */
const resourceSelection = CjsGraph.compileSelection({
  matchClass: info => info.ctor.resourceHandlerMode === ResourceHandlerMode.RESOURCE,
  edges: [ "embed", "ref" ],
  acceptMember: member => member.iid !== "IBlueStructureList"
});

/**
 * The array the running GetResources fills; Collect pushes into it, so no closure is made per call.
 * @type {?Array<*>}
 */
let collecting = null;

/**
 * The plan's visitor: one resource, into the array being filled.
 * @param {object} resource A matched resource.
 * @returns {void}
 */
function Collect(resource)
{
  collecting.push(resource);
}

/**
 * Collects the unique resources reachable from an object, including a
 * resource root, and follows resource dependencies, since resources are graph
 * edges like any other. Replaces the supplied array's contents and returns it.
 *
 * Ours: Carbon has no such collector. It is `CjsGraph.select` with the resource
 * plan, which visits each object once and skips branches whose classes cannot
 * reach a resource. Resources are listed in the walk's order.
 *
 * @param {object|null} root Root whose declared graph is visited.
 * @param {Array<*>} out Replaced output array.
 * @returns {Array<*>} The supplied output array.
 */
export function GetResources(root, out)
{
  out.length = 0;
  if (!root) return out;

  // A getter or visitor may run a GetResources of its own; the outer array is restored after it.
  const outer = collecting;
  collecting = out;
  try
  {
    CjsGraph.select(root, resourceSelection, Collect);
  }
  finally
  {
    collecting = outer;
  }
  return out;
}
