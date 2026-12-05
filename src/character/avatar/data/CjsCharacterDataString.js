import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * One string in a list of the character library's data: Carbon's lists hold objects, not plain values, so a list of
 * strings is a list of these, as EveSOFDataGeneric's string vectors are.
 *
 * Modelled on: EveSOFDataGenericString (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:63-76)
 */
@meta.define({
  name: "CjsCharacterDataString",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "str", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataString extends IRoot
{

    /** The string. */
    @type.string
    str = "";

}
