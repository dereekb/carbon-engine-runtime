// Source: trinity/trinity/Eve/EveInstancedMeshManager.h:240-251
import { type, meta } from "#schema";
import { EveInstancedMeshManagerInstanceBufferAllocation } from "./EveInstancedMeshManagerInstanceBufferAllocation.js";


/**
 * Carbon EveInstancedMeshManager::MeshData (private, h:240-251): everything
 * the manager keeps for one MeshKey - the mesh groups registered under it,
 * the mesh's bounding radius and per-LOD screen-size
 * thresholds (filled on first registration), and the per-frame culling and
 * binning results the draw side fills.
 */
@meta.define({"name":"EveInstancedMeshManager::MeshData","carbon":"EveInstancedMeshManager::MeshData"})
export class EveInstancedMeshManagerMeshData
{

  /** meshGroups (std::vector<MeshGroup>). */
  @type.object.embed.array("EveInstancedMeshManager::MeshGroup")
  meshGroups = [];

  /** radius (float): the mesh's bounding-sphere radius plus its centre's distance from the origin. */
  @type.float32
  radius = 0;

  /** maxScreenSize (float). */
  @type.float32
  maxScreenSize = 0;

  /** totalVisibleInstances (uint32_t). */
  @type.uint32
  totalVisibleInstances = 0;

  /** currentAllocation (InstanceBuffer::Allocation), embedded by value. */
  @type.object.embed("EveInstancedMeshManager::InstanceBuffer::Allocation")
  currentAllocation = new EveInstancedMeshManagerInstanceBufferAllocation();

  /**
   * lodIndices (std::vector<std::vector<std::pair<const void*, uint32_t>>>):
   * per LOD slot (two per LOD: plain and mirrored), the visible instances
   * binned there, each as [instance, perObjectDataIndex].
   */
  lodIndices = [];

  /** screenSizeThresholds (std::vector<float>): each LOD's authored maximum screen size. */
  @type.float32Array
  screenSizeThresholds = new Float32Array(0); // alloc: empty until authored

}
