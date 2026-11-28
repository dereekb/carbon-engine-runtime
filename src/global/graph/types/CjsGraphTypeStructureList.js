import { CjsGraph } from "../CjsGraph.js";
import * as CcpLog from "../../logging/ccpLog.js";

/**
 * A structure-list member: records read and written by the list's BlueStructureDefinition, never by the item class's
 * rows. Records have no identity and no per-field flags, so every field of the layout goes with the list.
 *
 * Modelled on: DictReader::ReadStructureList (blue/src/DictReader.cpp:533-654) and YamlWriter::WriteStructureList
 * (blue/src/YamlWriter.cpp:442-445).
 */
export class CjsGraphTypeStructureList
{

  /**
   * Returns a plain array with one record per item, each holding every field of the layout.
   *
   * @adapted values hold each record as a bag by field name, where Carbon's dict holds a list of member values
   */
  Get(target, key, member)
  {
    const list = target[key];
    const { fields } = member.structure;
    const values = new Array(list.length); // alloc: the returned plain array.

    for (let i = 0; i < list.length; i++)
    {
      const record = {}; // alloc: the returned record.
      for (const field of fields)
      {
        const holder = field.index < 0 ? list[i] : list[i][field.key];
        record[field.name] = field.variable.ConvertToValues(field, holder[field.index < 0 ? field.key : field.index]);
      }
      values[i] = record;
    }

    return values;
  }

  /**
   * Reads records into the list. A load appends them to the records the list holds, as Carbon's DictReader does; a
   * set into a live object writes them by position, reusing the records it holds. A bag sets the fields it names and
   * leaves the others at the record's value. A null empties the list.
   * Returns false, or the whole new contents as a plain array.
   *
   * @adapted values hold each record as a bag by field name, where Carbon's dict holds a list of member values
   *   (DictReader.cpp:548-582); a name the layout lacks is logged and skipped, as YamlReader skips a structure list
   *   whose definition does not match (YamlReader.cpp:1556)
   */
  Set(target, key, value, member, options)
  {
    if (value === null && target[key] === null) return false;

    const source = value ?? [];
    const { Item, fields } = member.structure;
    const list = target[key] ??= []; // alloc: a member holding no list gets one.

    // Quirk, reproduced (CE-240): Carbon's DictReader and YamlReader append, its BlackReader replaces the records.
    const start = CjsGraph.isLoadingList(options) ? list.length : 0;
    let changed = start > 0 ? source.length > 0 : list.length !== source.length;

    for (let index = 0; index < source.length; index++)
    {
      const i = start + index;
      if (i >= list.length) list[i] = new Item();
      if (this._setRecord(list[i], source[index], fields, member, options)) changed = true;
    }

    list.length = start + source.length;
    return changed ? Array.from(list) : false;
  }

  /** Writes the fields a bag names into one record; returns whether any changed. */
  _setRecord(record, values, fields, member, options)
  {
    let changed = false;

    for (const name of Object.keys(values))
    {
      if (name === "_type") continue;

      const field = fields.find(field => field.name === name);
      if (field === undefined)
      {
        CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("blue"), "Unknown structure member: %s.%s", member.name, name);
        continue;
      }

      const holder = field.index < 0 ? record : record[field.key];
      if (CjsGraph.valueSet(holder, field.index < 0 ? field.key : field.index, values[name], field, options)) changed = true;
    }

    return changed;
  }

  /**
   * Tests valid input.
   *
   * The graph operation calls it, and passes null around it.
   */
  IsValidValue(value)
  {
    return Array.isArray(value);
  }

  /** Stable class identity. */
  static className = "CjsGraphTypeStructureList";

}
