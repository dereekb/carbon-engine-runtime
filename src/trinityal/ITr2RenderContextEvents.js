// Source: trinity/trinityal/ITr2RenderContextEvents.h:14-17
//
//     struct ITr2RenderContextEvents
//     {
//         virtual void OnContextCreated( Tr2PrimaryRenderContextAL& renderContext ) = 0;
//     };
//
// The callbacks a backend context makes to its owner: each backend holds an
// `ITr2RenderContextEvents* m_events` and calls OnContextCreated once its device
// exists (Tr2RenderContextStub.cpp:237-240). Carbon declares it as a plain C++
// interface (not a BLUE_INTERFACE), so it has no Blue exposure.
// Implemented in Carbon by Tr2RenderContextBase (Tr2RenderContext.h:25).
import { meta } from "#schema";

/**
 * A set of callbacks from Tr2RenderContextAL.
 *
 * @abstract
 * @carbon
 */
@meta.define({ name: "ITr2RenderContextEvents", abstract: true })
export class ITr2RenderContextEvents
{
  /**
   * Carbon pure virtual `OnContextCreated`: the backend context was created.
   *
   * @abstract
   * @param {object} _renderContext The Tr2PrimaryRenderContextAL created.
   * @returns {void}
   * @carbon
   */
  @meta.abstract
  OnContextCreated(_renderContext)
  {
  }
}
