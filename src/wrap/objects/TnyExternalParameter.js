import { meta } from "#schema";
import { CjsDataPath } from "../../global/data/CjsDataPath.js";
import { INotify } from "../../blue/exposure/INotify.js";

/**
 * One of the object's external parameters by name (a banner's `AllianceLogoResPath` and the rest), saved as its
 * name and path. It binds every valid native Tr2ExternalParameter of that name, takes the first one's value, and a
 * change to `resFilePath` sets each. Carbon's file-path socket parameter, EveSocketParameterFilePath, is
 * EveSocketParameterString unchanged (EveSocketParameter.h:118-123).
 *
 * Modelled on: EveSocketParameterString (trinity/trinity/Eve/SpaceObject/Children/SocketParameters/EveSocketParameter.h:79-114)
 */
@meta.define({
  name: "TnyExternalParameter",
  interfaces: [ INotify ],
  members: [
    [ meta.ATTR, "name", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "resFilePath", meta.READWRITE | meta.NOTIFY | meta.PERSIST ]
  ],
  chainTo: CjsDataPath
})
export class TnyExternalParameter extends CjsDataPath
{

    /**
     * The bound native external parameters, in the object's order; not saved.
     * @type {Array<import("../../trinity/core/binding/Tr2ExternalParameter.js").Tr2ExternalParameter>}
     */
    _externalParameters = [];

    /**
     * Each bound parameter's value when it was bound.
     * @type {string[]}
     */
    _defaults = [];

    /**
     * Drops the bound parameters and keeps the defaults, as EveSocketParameterString::ClearBindings
     * (EveSocketParameter.cpp:437-440).
     */
    ClearBindings()
    {
        this._externalParameters.length = 0;
    }

    /**
     * Binds a native external parameter when it is valid and has this item's name, taking its value as a default
     * (EveSocketParameterString::BindToExternalParameter, EveSocketParameter.cpp:442-457).
     *
     * @param {import("../../trinity/core/binding/Tr2ExternalParameter.js").Tr2ExternalParameter} externalParameter The native parameter.
     * @returns {boolean} Whether it was bound.
     */
    BindToExternalParameter(externalParameter)
    {
        if (!externalParameter.IsValid() || externalParameter.GetName() !== this.name) return false;
        this._ExtractDefault(externalParameter);
        this._externalParameters.push(externalParameter);
        return true;
    }

    /**
     * Records a bound parameter's value as a default (EveSocketParameter.cpp:459-473).
     * @param {import("../../trinity/core/binding/Tr2ExternalParameter.js").Tr2ExternalParameter} externalParameter The native parameter.
     */
    _ExtractDefault(externalParameter)
    {
        this._defaults.push(externalParameter.GetValue());
    }

    /**
     * Takes the first bound parameter's value as the path (EveSocketParameter.cpp:475-481).
     */
    SetValueToDefault()
    {
        if (this._defaults.length) this.resFilePath = this._defaults[0];
    }

    /**
     * Sets the path on every bound parameter; each SetValue writes its target and notifies it
     * (EveSocketParameter.cpp:488-499; Tr2ExternalParameter.cpp:137-169).
     * @adapted the path is read from resFilePath directly; Carbon reads its own value through a value exposure.
     */
    Propagate()
    {
        for (const externalParameter of this._externalParameters) externalParameter.SetValue(this.resFilePath);
    }

    /**
     * A change to `resFilePath`, the only NOTIFY member, propagates.
     * @param {string} _name The member.
     * @returns {boolean} True.
     * @adapted the graph root's OnModified dispatches to this per-member body.
     */
    _OnNotifyMember(_name)
    {
        this.Propagate();
        return true;
    }

}
