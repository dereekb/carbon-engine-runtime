import { IRoot } from "../exposure/IRoot.js";
// Source: blue/include/ITr2DebugRenderer2.h:13-14,189-194
// Source: trinity/trinity/Eve/Renderable/Stretch/EveStretch_Blue.cpp:8
import { be } from "#schema";


/**
 * Debug-rendering contract shared by Trinity and providers such as audio.
 * Blue owns the contract, so providers need no Trinity implementation dependency.
 * Carbon and JavaScript derive it from IRoot.
 */
@be.interface("ITr2DebugRenderable")
export class ITr2DebugRenderable extends IRoot
{
  /**
   * Adds this object's supported debug options to the caller's set.
   * Native signature: void GetDebugOptions(Tr2DebugRendererOptions& options) = 0.
   *
   * @abstract
   * @param {Set<string>} _options The caller-owned set, adapting std::set<std::string>.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  GetDebugOptions(_options)
  {
  }

  /**
   * Submits this object's debug information to the supplied renderer.
   * Native signature: void RenderDebugInfo(ITr2DebugRenderer2& renderer) = 0.
   *
   * @abstract
   * @param {object} _renderer The caller's debug renderer.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  RenderDebugInfo(_renderer)
  {
  }
}

// Carbon defines an IID, not a class factory. JavaScript registers the interface
// constructor so named declarations and nominal composition resolve one identity.
