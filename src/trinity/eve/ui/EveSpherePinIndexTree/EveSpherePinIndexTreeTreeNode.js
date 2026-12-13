import { meta } from "#schema";
// Source: trinity/trinity/Eve/UI/EveSpherePinIndexTree.cpp
/** Native TreeNode storage; plain JS links replace allocated C++ child pointers. */
@meta.define({"name":"EveSpherePinIndexTree::TreeNode","carbon":"EveSpherePinIndexTree::TreeNode"})
export class EveSpherePinIndexTreeTreeNode
{
  /** thetaMin (float): the low end of the node's theta range (cpp:26). */
  thetaMin = 0;
  /** thetaMax (float): the high end of its theta range (cpp:26). */
  thetaMax = 0;
  /** phiMin (float): the low end of its phi range (cpp:26). */
  phiMin = 0;
  /** phiMax (float): the high end of its phi range (cpp:26). */
  phiMax = 0;
  /** left (TreeNode*): the child below the split, the lower half of the wider range (cpp:28). */
  left = null;
  /** right (TreeNode*): the child above the split (cpp:29). */
  right = null;
  /** faces (std::vector<Face*>): the faces the node holds (cpp:31). */
  faces = [];
}
