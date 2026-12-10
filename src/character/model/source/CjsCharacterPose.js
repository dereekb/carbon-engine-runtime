import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";
import { CjsCharacterPoseTransform } from "./CjsCharacterPoseTransform.js";

// Resource pattern: res:/graphics/character/*

/**
 * A named source containing bone-keyed pose records.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterPose",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterPose extends CjsCharacterRecord
{

    /** Library identity for this unnamed root; not a key added to the original file. */
    @type.string
    name = "";

    /** The pose's bone records, each named by its bone; not a SOF transform. */
    @type.list("CjsCharacterPoseTransform")
    value = new BlueList(CjsCharacterPoseTransform, { className: "CjsCharacterPoseTransform" });

}
