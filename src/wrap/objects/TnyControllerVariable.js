import { meta, type } from "#schema";
import { CjsDataFloat } from "../../global/data/CjsDataFloat.js";
import { INotify } from "../../blue/exposure/INotify.js";
import { Type } from "../../trinity/controllers/enums.js";

/**
 * One controller variable the object's content declares (a ship's siege or stance variable and the rest), saved as
 * its name, type and value, with the fields of the content's Tr2ControllerFloatVariable. Its holder gives it the
 * object to write to; a change to `value` sets the variable through that object's SetControllerVariable, which keeps
 * it and passes it to the object's controllers, effect children and overlays (EveSpaceObject2.cpp:4263-4286).
 *
 * Modelled on: Tr2ActionSetExternalControllerVariable (trinity/trinity/Controllers/Actions/Tr2ActionSetExternalControllerVariable.cpp:34-64)
 */
@meta.define({
  name: "TnyControllerVariable",
  interfaces: [ INotify ],
  members: [
    [ meta.ATTR, "name", meta.READ | meta.PERSIST ],
    [ meta.ATTR_CHOOSER, "variableType", meta.READ | meta.PERSIST | meta.ENUM, "trinity.Tr2ControllerFloatVariable.Type" ],
    [ meta.ATTR, "value", meta.READWRITE | meta.NOTIFY | meta.PERSIST ]
  ],
  chainTo: CjsDataFloat
})
export class TnyControllerVariable extends CjsDataFloat
{

    /**
     * The declared variable's type, FLOAT, INTEGER, BOOLEAN or ENUM; the value stays a float, 1 for true
     * (Tr2ControllerFloatVariable.h:10-16).
     * @type {number}
     */
    @type.int32
    @type.enum("trinity.Tr2ControllerFloatVariable.Type")
    variableType = Type.FLOAT;

    /**
     * The object whose SetControllerVariable this item calls, given by its holder; not saved.
     * @type {import("../../trinity/eve/spaceObject/EveSpaceObject2.js").EveSpaceObject2|null}
     */
    _destination = null;

    /**
     * Sets the object this item writes to.
     * @param {import("../../trinity/eve/spaceObject/EveSpaceObject2.js").EveSpaceObject2} object The live object.
     */
    SetDestinationObject(object)
    {
        this._destination = object;
    }

    /**
     * A change to `value`, the only NOTIFY member, sets the variable on the destination, as
     * Tr2ActionSetExternalControllerVariable::Start (Tr2ActionSetExternalControllerVariable.cpp:41-62).
     * @param {string} _name The member.
     * @returns {boolean} True.
     * @adapted the graph root's OnModified dispatches to this per-member body; the value is this item's own.
     */
    _OnNotifyMember(_name)
    {
        this._destination.SetControllerVariable(this.name, this.value);
        return true;
    }

}
