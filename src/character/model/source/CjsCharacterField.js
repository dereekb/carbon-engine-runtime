import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "../../../global/graph/ICjsGraphRoot.js";
import { CjsCharacterFieldTriangle } from "./CjsCharacterFieldTriangle.js";
import { CjsCharacterFieldTri } from "./CjsCharacterFieldTri.js";
import { CjsCharacterFieldVertexData } from "./CjsCharacterFieldVertexData.js";
import { CjsCharacterFieldVertexPosition } from "./CjsCharacterFieldVertexPosition.js";

// Resource pattern: res:/graphics/character/global/facesetup/*

/**
 * One field of a `.trif` field set: a small triangulated grid whose vertices carry named values. The file's
 * integer-keyed mappings and tuples read as lists of records, each with its key.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterField",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "Attributes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "MarkerPosition", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "Triangles", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "Tris", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "VertData", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "VertPositions", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: ICjsGraphRoot
})
export class CjsCharacterField extends ICjsGraphRoot
{

    /** The field name, its key in the file. */
    @type.string
    name = "";

    /** Authored attribute names. */
    @type.string.array()
    Attributes = [];

    /** Authored 3-component numeric tuple. Kept at the authored double precision. */
    @type.vec3d
    MarkerPosition = new Float64Array(3); // alloc: field default, one per record

    /** Its triangles, each with its key in the file and three vertex indices. */
    @type.list("CjsCharacterFieldTriangle")
    Triangles = new BlueList(CjsCharacterFieldTriangle, { className: "CjsCharacterFieldTriangle" });

    /** Its triangles as corners: each corner a vertex and its position in the field's plane. */
    @type.list("CjsCharacterFieldTri")
    Tris = new BlueList(CjsCharacterFieldTri, { className: "CjsCharacterFieldTri" });

    /** Its vertices' named values, each with its vertex index, the key in the file. */
    @type.list("CjsCharacterFieldVertexData")
    VertData = new BlueList(CjsCharacterFieldVertexData, { className: "CjsCharacterFieldVertexData" });

    /** Its vertices' points, each with its vertex index, the key in the file. */
    @type.list("CjsCharacterFieldVertexPosition")
    VertPositions = new BlueList(CjsCharacterFieldVertexPosition, { className: "CjsCharacterFieldVertexPosition" });

}
