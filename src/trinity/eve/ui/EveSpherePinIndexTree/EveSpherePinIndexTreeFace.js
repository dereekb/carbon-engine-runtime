import { meta } from "#schema";
// Source: trinity/trinity/Eve/UI/EveSpherePinIndexTree.cpp
import { vec3 } from "#math/vec3";

/** Native face record; its AABB midpoint and enclosing radius are Cartesian. */
@meta.define({"name":"EveSpherePinIndexTree::Face","carbon":"EveSpherePinIndexTree::Face"})
export class EveSpherePinIndexTreeFace
{
  /** center (Vector3): the face's bounding-box midpoint (cpp:41). */
  center = vec3.create();
  /** radius (float): the radius about `center` that encloses the face (cpp:42). */
  radius = 0;
  /** index1 (unsigned int): the face triangle's first vertex index (cpp:43). */
  index1 = 0;
  /** index2 (unsigned int): its second vertex index (cpp:43). */
  index2 = 0;
  /** index3 (unsigned int): its third vertex index (cpp:43). */
  index3 = 0;
  /** flag (bool): set while the face is among the marked faces, so it is gathered once (cpp:45, :561-563, :640). */
  flag = false;
}
