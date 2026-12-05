// Source: blue/src/IRootWriter.h:18-91
// Source: blue/src/IRootWriter.cpp:9-261
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { BlueMemberIterator } from "../../global/blueexposure/BlueMemberIterator.js";
import { BeClasses, getRegisteredConstructor } from "../../global/blueexposure/registry.js";
import { VARTYPE } from "../../global/consts/blue.js";
import { GraphMemberFlags } from "../../global/blueexposure/graphTraits.js";
import { exposure as be } from "#be";
import { meta } from "#schema";
import { IRoot } from "../exposure/IRoot.js";
import { blue } from "../blue.js";
import "../io/MemStream.js";
import { IList } from "../exposure/IList.js";
import { IBlueStructureList } from "../exposure/IBlueStructureList.js";
import { ICustomPersist } from "../exposure/ICustomPersist.js";
import { IBlueObjectProxy } from "../interfaces/IBlueObjectProxy.js";
import * as CcpLog from "../../global/logging/ccpLog.js";

/** Carbon's persisted-member writer, dispatching shared rows to the concrete format's primitives. */
export class IRootWriter extends IRoot
{
  /** m_fileName: the destination used in diagnostics. @carbon */
  _fileName = "";

  /** m_skipDefaults: compare against an uninitialized factory instance. @carbon */
  _skipDefaults = true;

  /**
   * Ours: the name of the variable's method that gives a member's value to the primitives. Carbon's writers read
   * members natively, so `ConvertToCarbon`; GraphWriter's doors name the values or JSON pair.
   *
   * @type {string}
   */
  _convertToName = "ConvertToCarbon";

  /** Ours: native rows by default; values mode explicitly admits authored rows. */
  allowedOrigins = ClassInfo.blueOrigins;

  /**
   * `WriteObjectToFile(root, fileName)`: writes `root` to the file.
   *
   * Carbon: IRootWriter::WriteObjectToFile (blue/src/IRootWriter.cpp:223-235)
   *
   * @adapted the bytes are written to a MemStream and handed to Blue's outputs (`blue.outputs.Write`), which write
   *   files; Carbon writes to a ResFile it creates. So it is async, and a missing output throws as `Write` does, where
   *   Carbon returns "Couldn't create file". The file holds what was written whatever the result, as Carbon's does.
   * @param {object} root The object.
   * @param {string} fileName The file's path.
   * @returns {Promise<string|null>} The writer's error message, or null.
   */
  async WriteObjectToFile(root, fileName)
  {
    this._fileName = fileName;

    const file = BeClasses.CreateInstance("MemStream");

    const result = this.WriteObjectToStream(root, file);
    await blue.outputs.Write(fileName, file.LockData(file.GetSize()).slice(0, file.GetSize()));
    file.UnlockData();
    return result;
  }

  /**
   * Writes the root to the supplied stream (IRootWriter.h:32).
   * @abstract
   * @param {object} root The root.
   * @param {object} stream The IBlueStream sink.
   * @returns {void}
   */
  WriteObjectToStream(root, stream) {}

  /**
   * Walks BlueMemberIterator, skipping equal defaults and dispatching each VARTYPE (IRootWriter.cpp:14-221).
   * @adapted Shared rows and JavaScript storage replace native offsets; runtime-only resource rows are omitted.
   *   Native smart-pointer scopes call Lock/Unlock. Plain authored classes have no reference-count API. Members
   *   compare against the class's cached default (ClassInfo.getDefaults), which the writer never releases, where
   *   Carbon creates one per object and releases it (:25-30, :220); with defaults not skipped nothing compares, so
   *   none is made.
   * @param {object} instance The source.
   * @param {?object} [defaultInstance=null] Embedded defaults, or null for the class's.
   * @returns {void}
   */
  _WriteMembers(instance, defaultInstance = null)
  {
    const proxy = this._QueryInterface(instance, IBlueObjectProxy);
    try
    {
      if (proxy !== null) proxy.GetObject();
      const embedded = defaultInstance !== null;
      if (embedded) this._Lock(defaultInstance);
      else if (this._skipDefaults) defaultInstance = ClassInfo.getDefaults(instance.constructor);

      for (const it = new BlueMemberIterator(instance, this.allowedOrigins); ; it.Next())
      {
        if (this._skipDefaults) it.SkipEquals(defaultInstance);
        if (it.Eof()) break;
        const entry = it.Entry();
        if ((entry.flags & GraphMemberFlags.RUNTIMEONLY) !== 0) continue;
        if (entry.type === VARTYPE.BINARYBLOCK)
        {
          const persist = this._QueryInterface(instance, ICustomPersist);
          if (persist !== null)
          {
            try { this._WriteBinaryBlock(persist, entry.name); }
            finally { this._Unlock(persist); }
          }
          continue;
        }

        const value = it.Var()[entry.slot];
        const defaults = defaultInstance === null ? null : it.Var(defaultInstance)[entry.slot];
        this._WriteMemberName(entry.name);
        if (!this._WriteMember(entry, value, defaults))
        {
          CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"),
            "Writer writing member '%s' of class %s", entry.name, it.Type().classId);
          this._WriteChar("Error");
          // Bug (IRootWriter.cpp:213-220; Carbon known defect CE-260): this return skips a passed-in default's Unlock.
          // Ours unlocks only a passed-in default, so a class with no factory is written without comparison where Carbon
          // crashes. A wrapped member still requires a default for the comparison.
          return;
        }
      }
      if (embedded) this._Unlock(defaultInstance);
    }
    finally
    {
      if (proxy !== null) this._Unlock(proxy);
    }
  }

  /**
   * Dispatches the native WriteMembers switch; extra numeric/container storage keeps the existing JS adaptation.
   * @adapted Shared VarEntry fields replace native union reads, and a plain value is fetched through the row's
   *   variable by the method this writer's `_convertToName` names before its primitive: the type system is the one
   *   place a value leaves JavaScript storage, and each format only encodes. Values containers recurse through their
   *   item rows; objects, lists and dictionaries stay with the writer.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The row.
   * @param {*} value Stored value.
   * @param {*} defaults Comparison storage for an embedded object.
   * @returns {boolean} False for a native unsupported type.
   */
  _WriteMember(entry, value, defaults)
  {
    const variable = entry.variable, convertTo = this._convertToName;
    switch (entry.type)
    {
      case VARTYPE.LONG: this._WriteInt32(variable[convertTo](entry, value)); break;
      case VARTYPE.ULONG: this._WriteUInt32(variable[convertTo](entry, value)); break;
      case VARTYPE.BYTE: this._WriteInt8(variable[convertTo](entry, value)); break;
      case VARTYPE.SHORT: this._WriteInt16(variable[convertTo](entry, value)); break;
      case VARTYPE.FLOAT: this._WriteFloat(variable[convertTo](entry, value)); break;
      case VARTYPE.FLOATARRAY: this._WriteFloatArray(variable[convertTo](entry, value), entry.GetFloatArraySize()); break;
      case VARTYPE.DOUBLE: this._WriteDouble(variable[convertTo](entry, value)); break;
      case VARTYPE.BOOL: this._WriteInt8(variable[convertTo](entry, value)); break;
      case VARTYPE.IROOT: this._WriteEmbedded(value, defaults, entry); break;
      case VARTYPE.IROOTPTR: case VARTYPE.IROOTWEAKREF: this._WriteIRoot__Pointer(value); break;
      case VARTYPE.CSTRING: case VARTYPE.REFERENCE: case VARTYPE.STDSTRING: case VARTYPE.SHAREDSTRING:
        this._WriteChar(variable[convertTo](entry, value)); break;
      case VARTYPE.WCSTRING: case VARTYPE.WREFERENCE: case VARTYPE.STDWSTRING: case VARTYPE.SHAREDSTRINGW:
        this._WriteWChar(variable[convertTo](entry, value)); break;
      case VARTYPE.INT64: this._WriteInt64(variable[convertTo](entry, value)); break;
      case VARTYPE.UINT64: this._WriteUInt64(variable[convertTo](entry, value)); break;
      case VARTYPE.CHARARRAY: case VARTYPE.PYOBJECTPTR: return false;
      default: return this._WriteValuesMember(entry, value);
    }
    return true;
  }

  /**
   * Selects native list/dictionary/structure interfaces before the embedded-object overload (IRootWriter.cpp:103-134).
   * @adapted A list's plain array or a dictionary's Map is the existing JavaScript equivalent of native member storage;
   *   a wrapped member holds its wrapper's storage, so its wrapper class gives the record to write.
   * @param {object} value The embedded storage.
   * @param {?object} defaults Its comparison instance.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The row.
   * @returns {void}
   */
  _WriteEmbedded(value, defaults, entry)
  {
    // A wrapped member: the wrapper class gives the record its storage holds, written as an embedded object of it.
    if (entry.wrapped !== null)
      return this._WriteEmbeddedRecord(entry.iid, entry.wrapped.writeWrapped(value, defaults, this._skipDefaults), ClassInfo.exposeToBlue(entry.wrapped));
    // A list held as a plain array and a dictionary held as a Map cannot be cast.
    if (value.constructor === Array) return this._WriteList(value);
    if (value instanceof Map) return this._WriteDict(value);
    const list = this._QueryInterface(value, IList);
    if (list !== null)
    {
      try { this._WriteList(list); } finally { this._Unlock(list); }
      return;
    }
    const dict = this._QueryInterface(value, getRegisteredConstructor("IBlueDict"));
    if (dict !== null)
    {
      try { this._WriteDict(dict); } finally { this._Unlock(dict); }
      return;
    }
    const structures = this._QueryInterface(value, IBlueStructureList);
    if (structures !== null)
    {
      try { this._WriteStructureList(structures); } finally { this._Unlock(structures); }
      return;
    }
    this._WriteIRoot__Reference(value, defaults);
  }

  /**
   * Writes IList's object pointers in order (IRootWriter.cpp:244-254).
   * @adapted A plain array is the declared native-list storage adaptation.
   * @param {object|Array} list The list.
   * @returns {void}
   */
  _WriteList(list)
  {
    const plain = Array.isArray(list), size = plain ? list.length : list.GetSize();
    this._WriteVectorBegin(size);
    for (let i = 0; i < size; ++i) this._WriteIRoot__Pointer(plain ? list[i] : list.GetAt(i));
    this._WriteVectorEnd(size);
  }

  /**
   * Writes alternating dictionary keys and object pointers (IRootWriter.cpp:256-268).
   * @adapted Map entries replace native GetKey/Subscript for JavaScript dictionary storage.
   * @param {object|Map} dict The dictionary.
   * @returns {void}
   */
  _WriteDict(dict)
  {
    const plain = dict instanceof Map, size = plain ? dict.size : dict.GetLength();
    this._WriteVectorBegin(size);
    if (plain)
    {
      for (const [key, value] of dict) { this._WriteChar(key); this._WriteIRoot__Pointer(value); }
    }
    else
    {
      for (let i = 0; i < size; ++i)
      {
        const key = dict.GetKey(i);
        this._WriteChar(key);
        this._WriteIRoot__Pointer(dict.Subscript(key));
      }
    }
    this._WriteVectorEnd(size);
  }

  /**
   * Writes the already-supported JavaScript typed-array and values-container rows without schema descriptors.
   * A typed array is fetched through the row's variable in this writer's form, as _WriteMember fetches a value.
   * @param {import("../../global/blueexposure/VarEntry.js").VarEntry} entry The row.
   * @param {*} value Its storage.
   * @returns {boolean} Whether this is a supported JavaScript storage type.
   */
  _WriteValuesMember(entry, value)
  {
    switch (entry.type)
    {
      case VARTYPE.DOUBLEARRAY: case VARTYPE.INTARRAY:
      case VARTYPE.INT8ARRAY: case VARTYPE.UINT8ARRAY: case VARTYPE.UINT8CLAMPEDARRAY:
      case VARTYPE.INT16ARRAY: case VARTYPE.UINT16ARRAY: case VARTYPE.UINT32ARRAY:
      {
        const values = entry.variable[this._convertToName](entry, value);
        this._WriteVectorBegin(values.length);
        for (const item of values)
        {
          if (entry.type === VARTYPE.DOUBLEARRAY) this._WriteDouble(item);
          else if (entry.type === VARTYPE.UINT32ARRAY) this._WriteUInt32(item);
          else this._WriteInt32(item);
        }
        this._WriteVectorEnd(values.length);
        return true;
      }
      case VARTYPE.STD_VECTOR: case VARTYPE.VALUES:
        if (value === null) { this._WriteIRoot__Pointer(null); return true; }
        this._WriteVectorBegin(value.length ?? value.size);
        for (const item of value)
          if (!this._WriteMember(entry.item, item, null)) this._WriteChar("Error");
        this._WriteVectorEnd(value.length ?? value.size);
        return true;
      case VARTYPE.RAWSTRUCT:
        this._WriteRawValue(value);
        return true;
      case VARTYPE.VALUESMAP:
        this._WriteValuesMap(value, entry.item);
        return true;
      default:
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "Unknown blue type in member %s", entry.name);
        return false;
    }
  }

  /**
   * Queries the registered interface table, retaining the native smart-pointer result.
   * @adapted Shared constructor/IID identity replaces native offsets and works without initializing Blue services.
   *   A class with no define of its own answers as its nearest declared ancestor, as QueryThisInterface does.
   * @param {object} value The object.
   * @param {?Function} Interface The interface, or null for an unported interface.
   * @returns {?object} The acquired object, or null.
   */
  _QueryInterface(value, Interface)
  {
    if (Interface === null) return null;
    const name = ClassInfo.getData(Interface).classId;
    if (getRegisteredConstructor(name) !== Interface || !ClassInfo.exposeToBlue(value.constructor).compiled.interfaces.has(name)) return null;
    this._Lock(value);
    return value;
  }

  /**
   * Acquires a supplied native comparison object or interface.
   * @adapted Plain authored classes have no IRoot counter; the IRoot methods remain deferred no-ops.
   * @param {object} value The object.
   * @returns {void}
   */
  _Lock(value)
  {
    const info = ClassInfo.exposeToBlue(value.constructor);
    if (info.blue || info.compiled.bases.includes(IRoot)) value.Lock();
  }

  /**
   * Releases the native reference at Carbon's release point.
   * @adapted Plain authored classes have no IRoot counter; this supplies no destruction policy.
   * @param {object} value The object.
   * @returns {void}
   */
  _Unlock(value)
  {
    const info = ClassInfo.exposeToBlue(value.constructor);
    if (info.blue || info.compiled.bases.includes(IRoot)) value.Unlock();
  }
  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {string} key Primitive input.
   * @returns {void}
   */
  _WriteMemberName(key) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {number} value Primitive input.
   * @returns {void}
   */
  _WriteInt8(value) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {number} value Primitive input.
   * @returns {void}
   */
  _WriteInt16(value) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {number} value Primitive input.
   * @returns {void}
   */
  _WriteInt32(value) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {number} value Primitive input.
   * @returns {void}
   */
  _WriteUInt32(value) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {number|bigint} value Primitive input.
   * @returns {void}
   */
  _WriteInt64(value) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {number|bigint} value Primitive input.
   * @returns {void}
   */
  _WriteUInt64(value) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {number} value Primitive input.
   * @returns {void}
   */
  _WriteFloat(value) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {number} value Primitive input.
   * @returns {void}
   */
  _WriteDouble(value) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {?string} value Primitive input.
   * @returns {void}
   */
  _WriteChar(value) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {?string} value Primitive input.
   * @returns {void}
   */
  _WriteWChar(value) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {ArrayLike<number>} values Primitive input.
   * @param {number} numValues Additional primitive input.
   * @returns {void}
   */
  _WriteFloatArray(values, numValues) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {object} persist Primitive input.
   * @param {string} propertyName Additional primitive input.
   * @returns {void}
   */
  _WriteBinaryBlock(persist, propertyName) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {object} instance Primitive input.
   * @param {?object} defaultInstance Additional primitive input.
   * @returns {void}
   */
  _WriteIRoot__Reference(instance, defaultInstance) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {?object} instance Primitive input.
   * @returns {void}
   */
  _WriteIRoot__Pointer(instance) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {number} size Primitive input.
   * @returns {void}
   */
  _WriteVectorBegin(size) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {number} size Primitive input.
   * @returns {void}
   */
  _WriteVectorEnd(size) {}

  /**
   * Concrete format primitive declared by IRootWriter.h:39-73.
   * @abstract
   * @param {import("../exposure/BlueStructureList.js").BlueStructureList} list The structure list.
   * @returns {void}
   */
  _WriteStructureList(list) {}

  /**
   * Writes a JavaScript values container through the concrete format.
   * @abstract
   * @param {Map|object} value Primitive input.
   * @param {object} item Additional primitive input.
   * @returns {void}
   */
  _WriteValuesMap(value, item) {}

  /**
   * Writes a JavaScript values container through the concrete format.
   * @abstract
   * @param {*} value Primitive input.
   * @returns {void}
   */
  _WriteRawValue(value) {}
  /**
   * Writes a wrapped member's record as an embedded object of its class, in the format's own framing; its members
   * go through _WriteRecordMembers.
   *
   * Ours: Carbon writes the wrapper object itself (_WriteIRoot__Reference); ours holds the wrapper's storage.
   * @abstract
   * @param {string} className The wrapper class's registered name.
   * @param {object} record Member name to value, in write order.
   * @param {object} definition The wrapper class's compiled class.
   * @returns {void}
   */
  _WriteEmbeddedRecord(className, record, definition) {}

  /**
   * Writes each member of a record, its name then its value by the class's row for it, as _WriteMembers does.
   *
   * Ours: see _WriteEmbeddedRecord.
   * @param {object} record Member name to value, in write order.
   * @param {object} definition The record's compiled class.
   * @returns {void}
   */
  _WriteRecordMembers(record, definition)
  {
    for (const name of Object.keys(record))
    {
      this._WriteMemberName(name);
      this._WriteMember(definition.entries.get(name), record[name], null);
    }
  }
}

be.define({ name: "IRootWriter", abstract: true, inherit: [ IRoot ] })(IRootWriter);
meta.decorateMethod(IRootWriter, "WriteObjectToStream", meta.abstract);

meta.decorateMethod(IRootWriter, "_WriteMemberName", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteInt8", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteInt16", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteInt32", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteUInt32", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteInt64", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteUInt64", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteFloat", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteDouble", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteChar", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteWChar", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteFloatArray", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteBinaryBlock", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteIRoot__Reference", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteIRoot__Pointer", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteVectorBegin", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteVectorEnd", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteStructureList", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteValuesMap", meta.abstract);
meta.decorateMethod(IRootWriter, "_WriteRawValue", meta.abstract);

meta.decorateMethod(IRootWriter, "_WriteEmbeddedRecord", meta.abstract);
