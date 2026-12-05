import { meta, type } from "#schema";
import { ICjsGraphRoot } from "../graph/ICjsGraphRoot.js";

/**
 * A saved name and an unsigned 64-bit integer value. One of the CjsData<Type> family: plain named values any layer
 * saves as a list, one class per value type.
 *
 * Modelled on: Carbon's Tr2*Parameter classes (trinity/trinity/Shader/Parameter/), less their shader binding
 */
@meta.define({
  name: "CjsDataUint64",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: ICjsGraphRoot
})
export class CjsDataUint64 extends ICjsGraphRoot
{

    /**
     * The entry's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * Its value, an unsigned 64-bit integer: a number while it is a safe integer, a bigint beyond.
     * @type {number|bigint}
     */
    @type.uint64
    value = 0;

}
