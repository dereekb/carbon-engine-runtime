import { meta, type } from "#schema";
import { ICjsGraphRoot } from "../graph/ICjsGraphRoot.js";

/**
 * A saved name and a boolean value. One of the CjsData<Type> family: plain named values any layer saves as a list, one
 * class per value type.
 *
 * Modelled on: Carbon's Tr2*Parameter classes (trinity/trinity/Shader/Parameter/), less their shader binding
 */
@meta.define({
  name: "CjsDataBool",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: ICjsGraphRoot
})
export class CjsDataBool extends ICjsGraphRoot
{

    /**
     * The entry's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * Its value.
     * @type {boolean}
     */
    @type.boolean
    value = false;

}
