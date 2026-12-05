import { meta, type } from "#schema";
import { ICjsGraphRoot } from "../graph/ICjsGraphRoot.js";

/**
 * A saved name and a signed 32-bit integer value. One of the CjsData<Type> family: plain named values any layer saves
 * as a list, one class per value type.
 *
 * Modelled on: Carbon's Tr2*Parameter classes (trinity/trinity/Shader/Parameter/), less their shader binding
 */
@meta.define({
  name: "CjsDataInt32",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: ICjsGraphRoot
})
export class CjsDataInt32 extends ICjsGraphRoot
{

    /**
     * The entry's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * Its value, a signed 32-bit integer.
     * @type {number}
     */
    @type.int32
    value = 0;

}
