import { meta, type } from "#schema";
import { vec4 } from "#math/vec4";
import { ICjsGraphRoot } from "../graph/ICjsGraphRoot.js";

/**
 * A saved name and a colour value. One of the CjsData<Type> family: plain named values any layer saves as a list, one
 * class per value type.
 *
 * Modelled on: Carbon's Tr2*Parameter classes (trinity/trinity/Shader/Parameter/), less their shader binding
 */
@meta.define({
  name: "CjsDataColor",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: ICjsGraphRoot
})
export class CjsDataColor extends ICjsGraphRoot
{

    /**
     * The entry's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * Its value, RGBA.
     * @type {vec4}
     */
    @type.color
    value = vec4.create();

}
