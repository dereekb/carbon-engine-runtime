import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import { meta } from "#schema";
// Source: trinity/trinity/Shader/Tr2Material.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { Tr2StaticResourceBindings } from "../Tr2StaticResourceBindings.js";
import { Tr2MaterialStageInput } from "./Tr2MaterialStageInput.js";
import { PassParametersOwner } from "./PassParametersOwner.js";

/**
 * Collects one effect library's local and global stage inputs, rerouted parameters, and static bindings.
 *
 * @carbon
 */
@meta.define({
  name: "Tr2EffectLibraryParameters",
  inherit: [ PassParametersOwner ]
})
export class Tr2EffectLibraryParameters extends PassParametersOwner
{

  /**
   * m_localInput (Tr2MaterialStageInput)
   *
   * @carbon
   */
  @type.object.embed("Tr2MaterialStageInput")
  localInput = new Tr2MaterialStageInput();

  /**
   * m_globalInput (Tr2MaterialStageInput)
   *
   * @carbon
   */
  @type.object.embed("Tr2MaterialStageInput")
  globalInput = new Tr2MaterialStageInput();

  /** m_globalStaticBindings (Tr2StaticResourceBindings), held by value (Shader/Tr2Material.h:158). */
  globalStaticBindings = new Tr2StaticResourceBindings();

  /**
   * m_reroutedParameters (std::vector<ITriReroutable*>)
   *
   * @carbon
   */
  @type.object.weak.array("ITriReroutable")
  reroutedParameters = [];

  /**
   * m_usedResources (std::vector<ITr2EffectValuePtr>)
   *
   * @carbon
   */
  @type.object.ref.array("ITr2EffectValue")
  usedResources = [];

  /**
   * m_usedTextures (Tr2BindlessResourcesAL)
   *
   * @carbon
   */
  usedTextures = null;

  /**
   * m_usedTexturesDirty (bool): true from the constructor (Shader/Tr2Material.cpp:98-100).
   *
   * @carbon
   */
  @type.boolean
  usedTexturesDirty = true;

  /**
   * Releases the library's static bindings and stage storage.
   * Carbon: ~Tr2EffectLibraryParameters, implicit: m_localInput, m_globalInput, m_globalStaticBindings (1bcd480b trinity/trinity/Shader/Tr2Material.h:155-158).
   * @adapted Explicit owned-member calls replace C++ value destruction; the library has no written destructor body.
   * @adapted Bindless used-texture storage is unported and never acquired by this class.
   * @returns {void}
   */
  _Destructor()
  {
    CjsGraph.finalDelete(this.globalStaticBindings);
    CjsGraph.finalDelete(this.globalInput);
    CjsGraph.finalDelete(this.localInput);
  }

  // States: Tr2Material.cpp:108-117, statement for statement.

  /**
   * Records a resource this library binds and marks the used-texture list stale.
   *
   * @implemented
   * @carbon
   */
  AddUsedResource(resource)
  {
    this.usedResources.push(resource);
    this.usedTexturesDirty = true;
  }

  /**
   * Records a parameter whose value destination has been rerouted into this
   * library's storage.
   *
   * @implemented
   * @carbon
   */
  AddReroutable(reroutable)
  {
    this.reroutedParameters.push(reroutable);
  }

}
