import { meta } from "#schema";
// Source: trinity/trinity/Eve/IEveUnboundedRenderable.h:14-20


/**
 * Carbon IEveUnboundedRenderable (IEveUnboundedRenderable.h:11-18):
 * renderables that reach outside their owner's bounds, such as a turret
 * firing effect hitting its target. The component interface registered
 * as "UnboundedRenderable" (h:20). The scene collects them directly, so they
 * draw whether the owner is visible, culled or impostored; each one does its
 * own frustum test.
 *
 * @carbon
 */
@meta.define("IEveUnboundedRenderable")
export class IEveUnboundedRenderable
{

  /**
   * Carbon's `virtual void GetUnboundedRenderables( std::vector<ITr2Renderable*>& renderables ) = 0` (h:16).
   *
   * @abstract
   * @param {Array<ITr2Renderable>} _renderables The scene's renderables, appended to.
   * @carbon
   */
  @meta.abstract
  GetUnboundedRenderables(_renderables)
  {
  }

  /**
   * Carbon's `virtual void AddUnboundedQuads( const TriFrustum& frustum, Tr2QuadRenderer& quadRenderer ) const = 0`
   * (h:17).
   *
   * @abstract
   * @param {TriFrustum} _frustum The scene's update frustum.
   * @param {Tr2QuadRenderer} _quadRenderer The quad renderer.
   * @carbon
   */
  @meta.abstract
  AddUnboundedQuads(_frustum, _quadRenderer)
  {
  }

}
