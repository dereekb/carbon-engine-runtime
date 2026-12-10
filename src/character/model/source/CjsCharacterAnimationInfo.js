import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";
import { CjsCharacterAnimationInfoEntry } from "./CjsCharacterAnimationInfoEntry.js";

// Resource pattern: res:/animation/*

/**
 * Named animation-info records from a single source.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterAnimationInfo",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterAnimationInfo extends CjsCharacterRecord
{

    /** Library identity for this unnamed root; not a key added to the original file. */
    @type.string
    name = "";

    /** The file's animations, each named by its key. */
    @type.list("CjsCharacterAnimationInfoEntry")
    value = new BlueList(CjsCharacterAnimationInfoEntry, { className: "CjsCharacterAnimationInfoEntry" });

}
