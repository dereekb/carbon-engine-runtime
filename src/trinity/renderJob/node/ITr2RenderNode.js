import { IRoot } from "../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/ITr2RenderNode.h
import { be } from "../../../global/blueexposure/index.js";


/** Dependency-free contract for one node in a Trinity render graph. */
@be.interface("ITr2RenderNode")
export class ITr2RenderNode extends IRoot
{

  /**
   * Validates the node against its requested destinations and named outputs.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  Validate(_destinationDimensions, _outputs, _realTime, _simTime)
  {
  }

  /**
   * Executes the node into its requested destinations.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  Execute(_destinations, _outputs, _realTime, _simTime, _rootTimer, _renderContext)
  {
  }
}
