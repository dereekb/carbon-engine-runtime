// Source: trinity/trinity/Eve/SpaceObject/Children/IEveSpaceObjectChild.h
import { exposure as be } from "#be";
import { Origin } from "../../generated/eve/child/enums.js";
import { IRoot } from "../../../blue/exposure/IRoot.js";


/**
 * Deprecated compatibility identity retained for older serialized and Python
 * type names. New code uses EveSpaceObjectChild.
 *
 * Carbon IEveSpaceObjectChild (IEveSpaceObjectChild.h:54-55) is an empty IRoot. The children that are EveEntity in
 * Carbon hold EveEntity as a later base of their own.
 *
 * @deprecated Use EveSpaceObjectChild.
 */
@be.interface({
  name: "IEveSpaceObjectChild",
  inherit: [ IRoot ]
})
export class IEveSpaceObjectChild extends IRoot
{
  /** EveSpaceObjectChild::Origin (EveSpaceObjectChild.h:66-70). */
  static Origin = Origin;

}
