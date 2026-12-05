import { meta, type } from "#schema";
import { vec4 } from "#math/vec4";
import { ICjsGraphRoot } from "../graph/ICjsGraphRoot.js";

/**
 * A saved name and a Vector4 value. One of the CjsData<Type> family: plain named values any layer saves as a list, one
 * class per value type.
 *
 * Modelled on: Tr2Vector4Parameter (trinity/trinity/Shader/Parameter/Tr2Vector4Parameter.h:13-80), less its shader
 * binding
 */
@meta.define({
  name: "CjsDataVector4",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: ICjsGraphRoot
})
export class CjsDataVector4 extends ICjsGraphRoot
{

    /**
     * The entry's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * Its value.
     * @type {vec4}
     */
    @type.vec4
    value = vec4.create();

}
