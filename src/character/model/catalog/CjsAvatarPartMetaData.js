import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";
import { CjsCharacterModifier } from "./CjsCharacterModifier.js";

/**
 * Authored metadata associated with one character part source.
 * Registered under the client Python class the YAML tag
 * `!!python/object:paperDoll.AvatarPartMetaData` names in metadata.yaml content.
 *
 * `dependantModifiers` and `occludesModifiers` hold each modifier as the character format reads it: its path and
 * weight, 1 when the file states none (`CjsCharacterModifier`).
 */
@meta.define({
  name: "paperDoll.AvatarPartMetaData",
  members: [
    [ meta.ATTR, "sourcePath", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "alternativeTextureSourcePath", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "forcesLooseTop", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "hidesBootShin", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "lod1Replacement", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "lod2Replacement", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "numColorAreas", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "dependantModifiers", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "occludesModifiers", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "soundTag", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "swapTops", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "swapBottom", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "swapSocks", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "wap", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsAvatarPartMetaData extends CjsCharacterRecord
{

    @type.path
    sourcePath = "";

    @type.string
    alternativeTextureSourcePath = "";

    @type.boolean
    forcesLooseTop = false;

    @type.boolean
    hidesBootShin = false;

    @type.string
    lod1Replacement = "";

    @type.string
    lod2Replacement = "";

    /**
     * The part's colour-area count; -1 when the file does not state one, so the
     * catalogue takes its part type's count (`CjsAvatarDataPartType.numColorAreas`).
     */
    @type.int32
    numColorAreas = -1;

    @type.list("CjsCharacterModifier")
    dependantModifiers = new BlueList(CjsCharacterModifier, { className: "CjsCharacterModifier" });

    @type.list("CjsCharacterModifier")
    occludesModifiers = new BlueList(CjsCharacterModifier, { className: "CjsCharacterModifier" });

    /** The part's sound tag; 0 when the file states none. */
    @type.int32
    soundTag = 0;

    @type.boolean
    swapTops = false;

    @type.boolean
    swapBottom = false;

    @type.boolean
    swapSocks = false;

    /** The part's `wap` flag; false when the file states none. */
    @type.boolean
    wap = false;

}
