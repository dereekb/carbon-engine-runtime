import { CjsGraph } from "../../../../global/graph/CjsGraph.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.h:209-214
//   struct AudioInstance, nested in EveChildInstancedMeshes; flattened for JS
//   as its siblings are. See EveChildInstancedMeshArea.js.
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";
import { EveAudioOccluder } from "../../EveAudioOccluder.js";


/**
 * One instance of an EveChildInstancedMeshes mesh as carbon-audio sees it: its
 * occluder, the index of its mesh, and its transform relative to the child.
 *
 * @carbon
 */
@meta.define({
  "name":"EveChildInstancedMeshes::AudioInstance",
  "carbon":"EveChildInstancedMeshes::AudioInstance"
})
export class EveChildInstancedMeshAudioInstance
{

  /**
   * occluder (EveAudioOccluder, h:211), held by value.
   *
   * @carbon
   */
  @type.object.embed("EveAudioOccluder")
  occluder = new EveAudioOccluder();

  /**
   * mesh (uint32_t, h:212): the mesh's index in EveChildInstancedMeshes.meshes.
   *
   * @carbon
   */
  @type.uint32
  mesh = 0;

  /**
   * localTransform (Matrix, h:213): the instance's transform, which the child's world transform follows.
   *
   * @carbon
   */
  @type.mat4
  localTransform = mat4.create();

  /**
   * Ends the occluder held by value, which releases its registration.
   * Carbon: ~AudioInstance, implicit: occluder (trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.h:211).
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    CjsGraph.finalDelete(this.occluder);
  }

}
