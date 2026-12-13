import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

/**
 * Authored character projection profile with external texture references.
 * Registered under the client Python class the YAML tag `paperDoll.ProjectedDecal` names in .proj content. Older
 * content names it by its former module path; the shipped generic's `sourceTagNames` maps that tag here.
 *
 * The collection is optional and may be empty even when the decoded source values exist in `characterDefinitions`;
 * a consumer that needs a profile-to-part join must diagnose a missing one rather than assume the catalog is
 * populated. The tattoo bake reads a projection (`CjsAvatarSources.getProjectedLayers`): its `mode` and
 * `headEnabled` choose whether a part type draws it, and the part type's bake rows read its textures and values by
 * field name.
 */
@meta.define({
  name: "paperDoll.ProjectedDecal",
  members: [
    [ meta.ATTR, "sourcePath", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "label", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "mode", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "angleRotation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "aspectRatio", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "azimuth", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "texturePath", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "textureResource", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "maskPath", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "maskResource", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "headEnabled", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bodyEnabled", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "flipx", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "flipy", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "height", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "incline", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "layer", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "layeres", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "maskPathEnabled", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "offsetx", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "offsety", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "pitch", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "planarBeta", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "planarScale", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "posx", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "posy", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "posz", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "radius", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "roll", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "scale", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "yaw", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsProjectedDecal extends CjsCharacterRecord
{

    /** The file's `sourcePath`; empty when it states none. No rule reads it. */
    @type.path
    sourcePath = "";

    /** The file's `label`; empty when it states none. No rule reads it. */
    @type.string
    label = "";

    /**
     * The projection's mode: a part type draws only a projection of its `projectionMode`
     * (`CjsAvatarSources.getProjectedLayers`), and its `bakeDecalValues` rows may pack it.
     */
    @type.int32
    mode = 0;

    /**
     * The projection's `angleRotation`, which the part type's `bakeDecalValues` rows pack into the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.float64
    angleRotation = 0;

    /**
     * The projection's `aspectRatio`, which the part type's `bakeDecalFloats` rows hand to the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.float64
    aspectRatio = 1;

    /** The file's `azimuth`; 0 when it states none. No rule reads it. */
    @type.float64
    azimuth = 0;

    /**
     * The projection's texture, which the part type's `bakeDecalTextures` rows bind in the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.path
    texturePath = "";

    /** The content census contains only null; the non-null resource type is unresolved. */
    @type.string
    textureResource = "";

    /**
     * The projection's mask, which the part type's `bakeDecalTextures` rows bind in the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.path
    maskPath = "";

    /** The content census contains only null; the non-null resource type is unresolved. */
    @type.string
    maskResource = "";

    /**
     * Whether the projection draws on the head: a part type draws only one enabled for it
     * (`CjsAvatarSources.getProjectedLayers`).
     */
    @type.boolean
    headEnabled = false;

    /** The file's `bodyEnabled`; false when it states none. No rule reads it. */
    @type.boolean
    bodyEnabled = false;

    /**
     * The projection's `flipx`, which the part type's `bakeDecalValues` rows pack into the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.boolean
    flipx = false;

    /**
     * The projection's `flipy`, which the part type's `bakeDecalValues` rows pack into the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.boolean
    flipy = false;

    /**
     * The projection's `height`, which the part type's `bakeDecalValues` rows pack into the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.float64
    height = 0;

    /** The file's `incline`; 0 when it states none. No rule reads it. */
    @type.float64
    incline = 0;

    /** The file's `layer`; 0 when it states none. No rule reads it. */
    @type.int32
    layer = 0;

    /**
     * Optional scene-recipe spelling, preserved separately from layer when authored. Layer indices start at 0, so
     * -1 means the scene recipe did not author it.
     */
    @type.int32
    layeres = -1;


    /**
     * The projection's `maskPathEnabled`, which the part type's `bakeDecalValues` rows pack into the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.boolean
    maskPathEnabled = false;

    /**
     * The projection's `offsetx`, which the part type's `bakeDecalValues` rows pack into the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.float64
    offsetx = 0;

    /**
     * The projection's `offsety`, which the part type's `bakeDecalValues` rows pack into the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.float64
    offsety = 0;

    /**
     * The projection's `pitch`, which the part type's `bakeDecalValues` rows pack into the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.float64
    pitch = 0;

    /** The file's `planarBeta`; 0 when it states none. No rule reads it. */
    @type.float64
    planarBeta = 0;

    /** The file's `planarScale`; 0 when it states none. No rule reads it. */
    @type.float64
    planarScale = 0;

    /**
     * The projection's `posx`, which the part type's `bakeDecalValues` rows pack into the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.float64
    posx = 0;

    /**
     * The projection's `posy`, which the part type's `bakeDecalValues` rows pack into the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.float64
    posy = 0;

    /**
     * The projection's `posz`, which the part type's `bakeDecalValues` rows pack into the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.float64
    posz = 0;

    /**
     * The projection's `radius`, which the part type's `bakeDecalValues` rows pack into the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.float64
    radius = 0;

    /**
     * The projection's `roll`, which the part type's `bakeDecalValues` rows pack into the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.float64
    roll = 0;

    /**
     * The projection's `scale`, which the part type's `bakeDecalValues` rows pack into the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.float64
    scale = 0;

    /**
     * The projection's `yaw`, which the part type's `bakeDecalValues` rows pack into the tattoo bake
     * (`CjsAvatarSources.getBake`).
     */
    @type.float64
    yaw = 0;

}
