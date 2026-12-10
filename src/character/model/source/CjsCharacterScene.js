import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";
import { CjsCharacterSceneCharacter } from "./CjsCharacterSceneCharacter.js";

// Resource pattern: res:/animation_gstate/scenes/*

/**
 * A scene document containing source character records, without building characters.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterScene",
  members: [
    [ meta.ATTR, "characters", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterScene extends CjsCharacterRecord
{

    /** Ordered authored character records. */
    @type.list("CjsCharacterSceneCharacter")
    characters = new BlueList(CjsCharacterSceneCharacter, { className: "CjsCharacterSceneCharacter" });

}
