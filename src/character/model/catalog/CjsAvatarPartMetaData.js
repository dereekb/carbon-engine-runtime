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

    /** The file's `sourcePath`; empty when it states none. No rule reads it. */
    @type.path
    sourcePath = "";

    /**
     * A folder below the sex's root whose maps and palettes an accessory also searches
     * (`CjsAvatarDataMgr._GetAccessoryFolders`); empty for none.
     */
    @type.string
    alternativeTextureSourcePath = "";

    /** The file's `forcesLooseTop` flag; false when it states none. No rule reads it. */
    @type.boolean
    forcesLooseTop = false;

    /** The file's `hidesBootShin` flag; false when it states none. No rule reads it. */
    @type.boolean
    hidesBootShin = false;

    /** The file's `lod1Replacement`; empty when it states none. No rule reads it. */
    @type.string
    lod1Replacement = "";

    /** The file's `lod2Replacement`; empty when it states none. No rule reads it. */
    @type.string
    lod2Replacement = "";

    /**
     * The part's colour-area count; -1 when the file does not state one, so the
     * catalogue takes its part type's count (`CjsAvatarDataPartType.numColorAreas`).
     */
    @type.int32
    numColorAreas = -1;

    /** The parts this part brings with it, or the utility shapes it requests (`CjsAvatarRules`). */
    @type.list("CjsCharacterModifier")
    dependantModifiers = new BlueList();

    /** What this part occludes, or the utility shapes it subtracts from (`CjsAvatarRules`). */
    @type.list("CjsCharacterModifier")
    occludesModifiers = new BlueList();

    /** The part's sound tag; 0 when the file states none. */
    @type.int32
    soundTag = 0;

    /** The file's `swapTops` flag; false when it states none. No rule reads it. */
    @type.boolean
    swapTops = false;

    /** The file's `swapBottom` flag; false when it states none. No rule reads it. */
    @type.boolean
    swapBottom = false;

    /** The file's `swapSocks` flag; false when it states none. No rule reads it. */
    @type.boolean
    swapSocks = false;

    /** The part's `wap` flag; false when the file states none. */
    @type.boolean
    wap = false;

}
