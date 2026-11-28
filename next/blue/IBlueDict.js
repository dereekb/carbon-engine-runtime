// Source: blueexposure/include/IBlueDict.h:16-22 (IBlueDict)
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { meta } from "../../npm/dist/global/blueexposure/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";

/**
 * `IBlueDict`: a dictionary of objects by name.
 *
 * Deprecated: do not use. Use a list of name and value item classes, as SOF's `EveSOFDataParameter*` do.
 *
 * Carbon: IBlueDict (blueexposure/include/IBlueDict.h:16-22)
 */
export class IBlueDict extends IRoot
{
  /**
   * `GetLength()`: the number of entries.
   *
   * @abstract
   * @returns {number} The number of entries.
   */
  GetLength() {}

  /**
   * `Subscript(key)`: the object under a name.
   *
   * @abstract
   * @param {string} key The name.
   * @returns {object|null} The object, or null.
   */
  Subscript(key) {}

  /**
   * `AssignSubscript(key, value)`: sets the object under a name.
   *
   * @abstract
   * @param {string} key The name.
   * @param {object|null} value The object.
   * @returns {boolean} Whether it was set.
   */
  AssignSubscript(key, value) {}

  /**
   * `GetKey(index)`: the name of an entry.
   *
   * @abstract
   * @param {number} index The entry.
   * @returns {string|null} The name.
   */
  GetKey(index) {}
}

for (const method of [ "GetLength", "Subscript", "AssignSubscript", "GetKey" ])
{
  meta.decorateMethod(IBlueDict, method, be.abstract);
}
be.interface("IBlueDict")(IBlueDict);
