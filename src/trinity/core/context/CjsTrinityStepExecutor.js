import { meta } from "#schema";


/**
 * Nominal renderer contract driven by Trinity render contexts and jobs.
 */
@meta.define("CjsTrinityStepExecutor")
export class CjsTrinityStepExecutor
{

  /**
   * Begins one canonical render step.
   *
   * @abstract
   */
  @meta.abstract
  BeginStep(_step, _realTime, _simTime, _job, _context)
  {
  }

  /**
   * Executes one canonical render step.
   *
   * @abstract
   */
  @meta.abstract
  ExecuteStep(_step, _realTime, _simTime, _job, _context)
  {
  }

  /**
   * Ends one canonical render step.
   *
   * @abstract
   */
  @meta.abstract
  EndStep(_step, _realTime, _simTime, _job, _context)
  {
  }

  // The render context forwards BeginScene and EndScene to its backend
  // (Tr2RenderContextDx11.h:70-71). The executor handles individual steps
  // and their render-target batches.

  /**
   * Opens a render-target and depth-stencil batch bracket.
   *
   * @abstract
   */
  @meta.abstract
  BeginBatch(_owner, _context)
  {
  }

  /**
   * Closes a render-target and depth-stencil batch bracket.
   *
   * @abstract
   */
  @meta.abstract
  EndBatch(_owner, _context)
  {
  }

}
