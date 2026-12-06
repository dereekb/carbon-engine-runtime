import { meta } from "#schema";
// Source: trinity/trinity/Shader/Tr2Material.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";

/**
 * Groups the pass and library parameter records prepared for one effect technique.
 *
 * @carbon
 */
@meta.define("Tr2EffectTechniqueInputs")
export class Tr2EffectTechniqueInputs
{

  /**
   * passes (std::vector<std::unique_ptr<Tr2EffectPassParameters>>): each ends with this technique.
   *
   * @carbon
   */
  @type.object.embed.array("Tr2EffectPassParameters")
  passes = [];

  /**
   * libraries (std::vector<std::unique_ptr<Tr2EffectLibraryParameters>>): each ends with this technique.
   *
   * @carbon
   */
  @type.object.embed.array("Tr2EffectLibraryParameters")
  libraries = [];

}
