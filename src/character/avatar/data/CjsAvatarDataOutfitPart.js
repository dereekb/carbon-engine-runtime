import { meta, type } from "#schema";

/**
 * One part type's random selection chance. The generic's outfitParts and bodyParts hold these rows in sampling
 * order; a part type the chosen list does not name is left as it is.
 *
 * Ours (extensions register): the paper doll is ours; the client's is Python.
 */
@meta.define({
    name: "CjsAvatarDataOutfitPart",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "chance", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataOutfitPart
{

    /** The part type's name (`topMiddle`). */
    @type.string
    name = "";

    /** The chance, 0 to 1, that the selected part is enabled. */
    @type.float32
    chance = 1;

}
