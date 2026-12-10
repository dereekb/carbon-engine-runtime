import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsCharacterDataString } from "./CjsCharacterDataString.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";
import { CjsDataPath } from "../../../global/data/CjsDataPath.js";
import { CjsCharacterDataShaderRule } from "./CjsCharacterDataShaderRule.js";

/**
 * One area shader's generic data: the parameters it takes, the textures and parameters every area drawn with it
 * starts from, and the rules that set more on some of its areas. The generic holds these in `areaShaders`; the
 * shipped defaults are `avatar/data/defaults/generic.js`.
 *
 * Modelled on: EveSOFDataGenericShader (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:2224-2247)
 * Carbon's `m_transparencyTextureName` and `m_doGenerateDepthArea` serve the SOF's depth areas, which the paper doll
 * has none of, so they are not kept. `rules` is ours (`CjsCharacterDataShaderRule`).
 */
@meta.define({
  name: "CjsCharacterDataShader",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "shader", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "parameters", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "defaultTextures", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "defaultParameters", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "rules", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataShader extends IRoot
{

    /** The shader's file name, lowercase (`skinnedavatarbrdflinear.fx`), by which areas find it. */
    @type.string
    shader = "";

    /**
     * Every parameter the shader takes. Kept for Carbon's shape: Carbon filters the hull's parameters by it
     * (EveSOF.cpp:820-827), which the paper doll has none of, so nothing reads it. Each is one string record, as
     * Carbon holds `EveSOFDataGenericString` records (EveSOFData.h:2241).
     */
    @type.list("CjsCharacterDataString")
    parameters = new BlueList(CjsCharacterDataString, { className: "CjsCharacterDataString" });

    /** The textures an area starts from, each filling only a slot the area leaves empty. */
    @type.list("CjsDataPath")
    defaultTextures = new BlueList(CjsDataPath, { className: "CjsDataPath" });

    /**
     * The parameters an area starts from, each set as a Vector4 parameter: a one-component shader constant takes only
     * the first value, as Carbon's `AddParameterFloat` stores a float in every component (`Tr2Effect.AddParameterFloat`),
     * so a one-component value may also be written [ value, 0, 0, 0 ].
     */
    @type.list("CjsDataVector4")
    defaultParameters = new BlueList(CjsDataVector4, { className: "CjsDataVector4" });

    /** The rules that set more parameters on some of its areas. */
    @type.list("CjsCharacterDataShaderRule")
    rules = new BlueList(CjsCharacterDataShaderRule, { className: "CjsCharacterDataShaderRule" });

}
