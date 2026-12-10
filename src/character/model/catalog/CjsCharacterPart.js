import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";
import { CjsCharacterType } from "../source/CjsCharacterType.js";
import { CjsCharacterColorVariation } from "../source/CjsCharacterColorVariation.js";
import { CjsProjectedDecal } from "./CjsProjectedDecal.js";
import { CjsCharacterModifier } from "./CjsCharacterModifier.js";

/** Character library value record; no resource decoding or character construction. */
@meta.define({
    name: "CjsCharacterPart",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "partType", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "metadata", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "types", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "colorVariations", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "projectedDecals", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "dependantModifiers", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "occludesModifiers", meta.READWRITE | meta.PERSIST ]
    ],
    chainTo: CjsCharacterRecord
})
export class CjsCharacterPart extends CjsCharacterRecord
{

    /** Canonical part folder identity. */
    @type.string
    name = "";

    /**
     * The part type it is an item of (a `CjsAvatarDataPartType` name). The avatar catalogue sets it when it indexes the
     * part under that part type's category; it stays empty for a part no part type lists (a dependant, a body carrier).
     */
    @type.string
    partType = "";

    /** Optional source metadata. */
    @type.object.ref("paperDoll.AvatarPartMetaData")
    metadata = null;

    /** The part's types, each identified by its library ID (`_pdpID`, its file). */
    @type.list("CjsCharacterType")
    types = new BlueList(CjsCharacterType, { className: "CjsCharacterType" });

    /** The part's colour variations, each identified by its library ID (`_pdpID`, its file). */
    @type.list("CjsCharacterColorVariation")
    colorVariations = new BlueList(CjsCharacterColorVariation, { className: "CjsCharacterColorVariation" });

    /** The part's projections, each identified by its library ID (`_pdpID`, its file). */
    @type.list("paperDoll.ProjectedDecal")
    projectedDecals = new BlueList(CjsProjectedDecal, { className: "paperDoll.ProjectedDecal" });

    /** Parsed dependencies beside the raw metadata strings. */
    @type.list("CjsCharacterModifier")
    dependantModifiers = new BlueList(CjsCharacterModifier, { className: "CjsCharacterModifier" });

    /** Parsed occlusions beside the raw metadata strings. */
    @type.list("CjsCharacterModifier")
    occludesModifiers = new BlueList(CjsCharacterModifier, { className: "CjsCharacterModifier" });

}
