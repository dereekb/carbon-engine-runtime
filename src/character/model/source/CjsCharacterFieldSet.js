import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";
import { CjsCharacterField } from "./CjsCharacterField.js";

// Resource pattern: res:/graphics/character/global/facesetup/*

/**
 * A source of named sculpt fields, retaining the authored Fields key.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterFieldSet",
  members: [
    [ meta.ATTR, "Fields", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterFieldSet extends CjsCharacterRecord
{

    /** The file's fields, each named by its key. */
    @type.list("CjsCharacterField")
    Fields = new BlueList(CjsCharacterField, { className: "CjsCharacterField" });

}
