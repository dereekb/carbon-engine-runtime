// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveTrailsSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveTrailsSet.cpp
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";

/**
 * Carbon EveTrailsSet::SingleTrailData (h:88-94): one trail as
 * EveTrailsSet::Add stores it (cpp:217-224). Carbon keeps these records private
 * and unmapped. The exposed transform and size let values carry the trails.
 */
@meta.define({
  "name":"EveTrailsSet::SingleTrailData",
  "carbon":"EveTrailsSet::SingleTrailData",
  members: [
    [ meta.ATTR, "transform", meta.PERSIST ],
    [ meta.ATTR, "size", meta.PERSIST ]
  ]
})
export class EveTrailsSetSingleTrailData
{

  /** transform (Matrix): where the trail starts. */
  @type.mat4
  transform = mat4.create();

  /** size (float) */
  @type.float32
  size = 0;

}
