// Ours: the one walk that changes objects (graph-methods-review.md § 5, the GraphUpdater decision and port map).
// Source: blue/src/IRootWriter.cpp:14-268 (WriteMembers, WriteList, WriteDict)
// Source: blue/src/YamlWriter.cpp:322-382 (WriteIRoot by reference and by pointer: the class event map and aliases)
// Source: blueexposure/BlueMemberIterator.cpp:121-176 (SkipEquals, IsEqual, IsInteresting)
import * as CcpLog from "../../global/logging/ccpLog.js";
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { beMapMemberOffset } from "../../global/blueexposure/blueUtil.js";
import { EDITFLAGS, VARTYPE } from "../../global/consts/blue.js";
import { meta } from "#schema";
import { BeClasses } from "./classes/registry.js";
import { BlueClasses } from "./BlueClasses.js";
import { BlueStructureList } from "./BlueStructureList.js";
import { IBlueStructureList } from "./IBlueStructureList.js";
import { ICustomPersist } from "./ICustomPersist.js";
import { IList } from "./IList.js";
import { ICjsGraphRoot } from "../../global/graph/ICjsGraphRoot.js";

const { BLUE, BLUE_IMPOSTER } = ClassInfo.RowMask;

/** What `_WriteMember` returns for a member Carbon's writer cannot write (IRootWriter.cpp:166-209). */
const ERROR = Symbol("GraphUpdater.ERROR");

/**
 * Ours: one walk over an object's members that gives its values and, in a later step, takes values back into it. Its
 * values out are Carbon's writer's member walk with values for a stream: each member its row's `ConvertToValues`, an
 * object as its values with `_type`, and an object met again as `{ _ref }` to the `_id` its first values take.
 *
 * Carbon has no dict writer; its Python side converts one member at a time (ConvertToPython).
 *
 * Modelled on: IRootWriter::WriteMembers (blue/src/IRootWriter.cpp:14-230)
 * Modelled on: Copier::CopyToInternal (blueexposure/Copier.cpp:137-213)
 */
export class GraphUpdater
{
  /**
   * The kinds of row walked, `ClassInfo.RowMask` bits: Carbon's and our mapped rows by default
   * (graph-methods-review.md § 4, decision 3).
   *
   * @type {number}
   */
  mask = BLUE | BLUE_IMPOSTER;

  /**
   * IRootWriter's `m_skipDefaults`: whether a member equal to the class's default is left out. Off by default: values
   * are full (graph-methods-review.md § 4, decision 6), where Carbon's writer skips by default (IRootWriter.cpp:9-12).
   *
   * @type {boolean}
   */
  _skipDefaults = false;

  /**
   * Ours: whether values leave out the `_guid` of each object-list item that is a graph root (graph-methods-review.md
   * § 4, decision 6).
   *
   * @type {boolean}
   */
  _skipGUIDs = false;

  /**
   * YamlWriter's `m_classEventMap`: each object written, to its values (YamlWriter.cpp:324).
   *
   * @type {Map<object, object>}
   */
  _classEventMap = new Map();

  /**
   * YamlWriter's `m_anchorNumber`: the next `_id` (YamlWriter.cpp:369-371).
   *
   * @type {number}
   */
  _anchorNumber = 0;

  /**
   * Ours: an object's values: every persisted member of the mask's rows, defaults included unless `skipDefaults`,
   * `_type`, and, on an object list's items that are graph roots, `_guid` unless `skipGUIDs`. An object met again is
   * `{ _ref }` to the `_id` its first values are given then.
   *
   * Carbon has no dict writer; YamlWriter::WriteObjectToStream writes its root as here (YamlWriter.cpp:46).
   *
   * @param {object} object The object.
   * @param {{mask?: number, skipDefaults?: boolean, skipGUIDs?: boolean}} [options={}] The rows walked
   *   (`ClassInfo.RowMask` bits), whether members equal to the class's default (`ClassInfo.getDefaults`) are left out,
   *   and whether guids are.
   * @returns {object} The values.
   */
  GetValues(object, options = {})
  {
    this.mask = options.mask ?? BLUE | BLUE_IMPOSTER;
    this._skipDefaults = options.skipDefaults === true;
    this._skipGUIDs = options.skipGUIDs === true;
    try
    {
      return this._WriteIRoot__Reference(object, null);
    }
    finally
    {
      this._classEventMap.clear();
      this._anchorNumber = 0;
    }
  }

  /**
   * Carbon: YamlWriter::WriteIRoot( const IRoot& instance, IRoot* defaultInstance ) (blue/src/YamlWriter.cpp:322-345):
   * the object recorded before its members, its class name, then its members.
   *
   * @adapted values in place of mapping events, `_type` for the `type` key. The object's metadata is not written.
   * @param {object} instance The object.
   * @param {?object} defaultInstance Its default, or null for its class's.
   * @returns {object} Its values.
   */
  _WriteIRoot__Reference(instance, defaultInstance)
  {
    const values = { _type: ClassInfo.exposeToBlue(instance.constructor).classId };
    this._classEventMap.set(instance, values);
    this._WriteMembers(instance, defaultInstance, values);
    return values;
  }

  /**
   * Carbon: YamlWriter::WriteIRoot( const IRoot* instance ) (blue/src/YamlWriter.cpp:349-382): null, an alias of an
   * object already written, anchoring it on its first alias, or the object.
   *
   * @adapted `_id` on the first values for the anchor and `{ _ref }` for the alias.
   * @param {?object} instance The object, or null.
   * @returns {?object} Its values, an alias, or null.
   */
  _WriteIRoot__Pointer(instance)
  {
    if (instance === null) return null;

    const written = this._classEventMap.get(instance);
    if (written === undefined) return this._WriteIRoot__Reference(instance, null);
    written._id ??= this._anchorNumber++;
    return { _ref: written._id };
  }

  /**
   * Carbon: IRootWriter::WriteMembers (blue/src/IRootWriter.cpp:14-221): each interesting member in turn, the members
   * equal to the default skipped when skipping defaults, a binary block through the object's ICustomPersist, every
   * other member by its type. A member that cannot be written is "Error" and ends the object's members.
   *
   * @adapted the rows are `GetEntries(mask)` (graph-methods-review.md § 1b), walked as BlueMemberIterator walks a table
   *   (`_IsInteresting`, SkipEquals through `AreEqual`); each value goes into the values under the member's name. The
   *   default is the class's cached one (`ClassInfo.getDefaults`), made only when skipping defaults, where Carbon makes
   *   one per object (:25-30); a class with no factory is written without comparison (CE-260; cppctamber, 2026-12-01).
   *   Carbon's first step, making the object behind an IBlueObjectProxy resident (:16-21), is left out: the proxy is
   *   blue's, which this layer does not import (layers.json, blue/exposure).
   * @param {object} instance The object.
   * @param {?object} defaultInstance Its default, or null for its class's.
   * @param {object} values Its values, written into.
   * @returns {void}
   */
  _WriteMembers(instance, defaultInstance, values)
  {
    if (this._skipDefaults && defaultInstance === null) defaultInstance = ClassInfo.getDefaults(instance.constructor);

    const rows = ClassInfo.exposeToBlue(instance.constructor).GetEntries(this.mask);
    for (let i = 0; i < rows.length; i++)
    {
      const entry = rows[i];
      if (!GraphUpdater._IsInteresting(entry)) continue;

      const value = beMapMemberOffset(instance, entry)[entry.slot];
      const defaults = defaultInstance === null ? null : beMapMemberOffset(defaultInstance, entry)[entry.slot];
      if (this._skipDefaults && defaultInstance !== null && entry.variable.AreEqual(entry, value, defaults)) continue;

      if (entry.type === VARTYPE.BINARYBLOCK)
      {
        const persist = this._QueryInterface(instance, ICustomPersist);
        if (persist !== null) values[entry.name] = this._WriteBinaryBlock(persist, entry.name);
        continue;
      }

      const written = this._WriteMember(entry, value, defaults);
      if (written === ERROR)
      {
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "Writer writing member '%s' of class %s",
          entry.name, entry.owner.classId);
        values[entry.name] = "Error";
        return;
      }
      values[entry.name] = written;
    }
  }

  /**
   * Carbon: IRootWriter::WriteMembers' switch on the member's type (blue/src/IRootWriter.cpp:76-210): a value, an
   * embedded object or container, a pointer or weak reference; CHARARRAY, PYOBJECTPTR and an unknown type cannot be
   * written.
   *
   * @adapted each value is its row's `ConvertToValues`, where Carbon's writer hands the member to a format primitive.
   *   DOUBLEARRAY and INTARRAY, missing from Carbon's switch, convert as FLOATARRAY does, and so do our typed arrays.
   *   Our containers of values (STD_VECTOR, VALUES, VALUESMAP) hold their items' values, each by the item row; our raw
   *   struct (RAWSTRUCT) is written as an embedded object of its class.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The row.
   * @param {*} value The member's value.
   * @param {*} defaults The default's value of the member, for an embedded object.
   * @returns {*} The values, or ERROR.
   */
  _WriteMember(entry, value, defaults)
  {
    switch (entry.type)
    {
      case VARTYPE.LONG: case VARTYPE.ULONG: case VARTYPE.BYTE: case VARTYPE.SHORT: case VARTYPE.FLOAT:
      case VARTYPE.FLOATARRAY: case VARTYPE.DOUBLE: case VARTYPE.BOOL:
      case VARTYPE.CSTRING: case VARTYPE.REFERENCE: case VARTYPE.STDSTRING: case VARTYPE.STDWSTRING:
      case VARTYPE.WCSTRING: case VARTYPE.WREFERENCE: case VARTYPE.INT64: case VARTYPE.UINT64:
      case VARTYPE.SHAREDSTRING: case VARTYPE.SHAREDSTRINGW:
      case VARTYPE.DOUBLEARRAY: case VARTYPE.INTARRAY:
      case VARTYPE.INT8ARRAY: case VARTYPE.UINT8ARRAY: case VARTYPE.UINT8CLAMPEDARRAY:
      case VARTYPE.INT16ARRAY: case VARTYPE.UINT16ARRAY: case VARTYPE.UINT32ARRAY:
        return entry.variable.ConvertToValues(entry, value);
      case VARTYPE.IROOT:
        return this._WriteEmbedded(entry, value, defaults);
      case VARTYPE.IROOTPTR: case VARTYPE.IROOTWEAKREF:
        return this._WriteIRoot__Pointer(entry.variable.ConvertToValues(entry, value));
      case VARTYPE.STD_VECTOR: case VARTYPE.VALUES:
      {
        if (value === null) return null;
        const items = [];
        for (const item of value) items.push(this._WriteMember(entry.item, item, null));
        return items;
      }
      case VARTYPE.VALUESMAP:
      {
        if (value === null) return null;
        const items = {};
        for (const [ key, item ] of value instanceof Map ? value : Object.entries(value)) items[key] = this._WriteMember(entry.item, item, null);
        return items;
      }
      case VARTYPE.RAWSTRUCT:
        return this._WriteIRoot__Reference(value, defaults);
      case VARTYPE.CHARARRAY: case VARTYPE.PYOBJECTPTR:
        return ERROR;
      default:
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "Unknown blue type in member %s", entry.name);
        return ERROR;
    }
  }

  /**
   * Carbon: IRootWriter::WriteMembers' IROOT case (blue/src/IRootWriter.cpp:103-135): a list, a dict, a structure
   * list, or an embedded object written with its default.
   *
   * @adapted a plain array, a Set or a Map cannot be cast, so the row's collection says what it holds; a wrapped member
   *   holds its wrapper's value, which is its row's `ConvertToValues`.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The row.
   * @param {object} value The embedded member.
   * @param {*} defaults The default's value of the member.
   * @returns {*} Its values.
   */
  _WriteEmbedded(entry, value, defaults)
  {
    if (entry.wrapped !== null) return entry.variable.ConvertToValues(entry, value);
    if (this._QueryInterface(value, IList) !== null) return this._WriteList(value);
    if (entry.collection === "map") return this._WriteDict(value);
    if (this._QueryInterface(value, IBlueStructureList) !== null) return this._WriteStructureList(value);
    if (entry.collection !== null) return this._WriteList(value);
    return this._WriteIRoot__Reference(value, defaults);
  }

  /**
   * Carbon: IRootWriter::WriteList (blue/src/IRootWriter.cpp:244-254): each item as a pointer, in order.
   *
   * @adapted the items are iterated, a BlueList, a plain array or a Set alike, where Carbon calls GetSize and GetAt.
   *   An item written here that is a graph root carries its guid as `_guid` (ours, `ICjsGraphRoot.getGuid`) unless
   *   skipping guids: list matching in `Update` is its one reader (graph-methods-review.md § 5).
   * @param {Iterable<?object>} list The list.
   * @returns {Array<?object>} The items' values.
   */
  _WriteList(list)
  {
    const items = [];
    for (const item of list)
    {
      const values = this._WriteIRoot__Pointer(item);
      if (!this._skipGUIDs && values !== null && Object.hasOwn(values, "_type") && BeClasses.DynamicCast(item, ICjsGraphRoot) !== null)
        values._guid = ICjsGraphRoot.getGuid(item);
      items.push(values);
    }
    return items;
  }

  /**
   * Carbon: IRootWriter::WriteDict (blue/src/IRootWriter.cpp:256-268): each key, then its object as a pointer.
   *
   * @adapted a Map's entries, and the values keyed by name, where Carbon writes alternating keys and objects.
   * @param {Map<string, ?object>} dict The dictionary.
   * @returns {object} The objects' values by key.
   */
  _WriteDict(dict)
  {
    const items = {};
    for (const [ key, item ] of dict) items[key] = this._WriteIRoot__Pointer(item);
    return items;
  }

  /**
   * Ours: a structure list's records, each as its script record (BlueStructureList.blueStructureList_StructurePyObject,
   * BlueStructureList.cpp:352-394), the form Carbon's Python side gives a record.
   *
   * Carbon's YamlWriter writes the definition and positional items (YamlWriter.cpp:442-639); a dict has no writer.
   *
   * @param {BlueStructureList} list The structure list.
   * @returns {object[]} The records.
   */
  _WriteStructureList(list)
  {
    const records = [];
    for (let i = 0; i < list.GetSize(); i++) records.push(BlueStructureList.blueStructureList_StructurePyObject(list, list.GetAt(i)));
    return records;
  }

  /**
   * Ours: a binary block's bytes, from its owner's ICustomPersist, copied before the owner's buffer is released.
   *
   * Carbon's IRootWriter hands the block to the format (IRootWriter.cpp:57-67), and YamlWriter writes it as base64
   * (YamlWriter.cpp:154-183).
   *
   * @param {object} persist The owner, as ICustomPersist.
   * @param {string} propertyName The member's name.
   * @returns {Uint8Array} The bytes.
   */
  _WriteBinaryBlock(persist, propertyName)
  {
    const buffer = persist.GetWriteBufferAndSize(propertyName);
    const bytes = buffer.slice();
    persist.ReleaseWriteBuffer(buffer);
    return bytes;
  }

  /**
   * Ours: Carbon's `BlueCastPtr` to an interface, through BlueClasses.QueryThisInterface, silent.
   *
   * @param {object} value The object.
   * @param {Function} Interface The interface.
   * @returns {?object} The object, or null.
   */
  _QueryInterface(value, Interface)
  {
    return BeClasses.QueryThisInterface(value, Interface, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
  }

  /**
   * Carbon: BlueMemberIterator::IsInteresting (blueexposure/BlueMemberIterator.cpp:151-176), writing: a member with
   * PERSIST.
   *
   * @adapted a row of ours carries PERSIST in its graph flags too, as `ClassInfo.GetEntry` reads it.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The row.
   * @returns {boolean} Whether the member is written.
   */
  static _IsInteresting(entry)
  {
    const flags = entry.origin === ClassInfo.Origin.BLUE ? entry.editFlags : entry.editFlags | entry.flags;
    return (flags & EDITFLAGS.PERSIST) !== 0;
  }
}

meta.define({ name: "GraphUpdater" })(GraphUpdater);
