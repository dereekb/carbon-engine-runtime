// Source: blue/src/BlackWriter.h
// Source: blue/src/BlackWriter.cpp
// Source: blue/src/BlackWriter_Blue.cpp
import { exposure as be } from "#be";
import { type } from "../../../global/blueexposure/type.js";
import { meta } from "../../../global/blueexposure/meta.js";
import { ClassInfo } from "../../../global/blueexposure/ClassInfo.js";
import { BlueVariable } from "../../../global/blueexposure/BlueVariable.js";
import { getWrapperLayout } from "../../../global/blueexposure/blueMathWrappers.js";
import { BlueStructureDataType as T } from "../../../global/consts/blue.js";
import { CjsByteWriter } from "../../../resource/format/CjsByteWriter.js";
import { IRootWriter } from "../../format/IRootWriter.js";

/** Carbon's live-object writer for version 1 Black files. */
export class BlackWriter extends IRootWriter
{
  /** Native MemStream replaced by the existing little-endian memory cursor. */
  _outputStream = null;
  /** @carbon */
  _stringMap = new Map();
  /** @carbon */
  _strings = [];
  /** @carbon */
  _wstringMap = new Map();
  /** @carbon */
  _wstrings = [];
  /** @carbon */
  _referenceMap = new Map();

  /**
   * Carbon: ~BlackWriter (blue/src/BlackWriter.cpp:13-16).
   * @implemented
   * @returns {void}
   * @carbon
   */
  _Destructor() {}

  /**
   * Writes header, narrow/wide string tables, then the root and reference data.
   * @adapted CjsByteWriter replaces MemStream; UTF-8 and UTF-16LE match the native reader's platform strings.
   * @param {?object} root Live registered object.
   * @param {object} stream IBlueStream-shaped sink with Write(bytes, size).
   * @returns {void} Carbon's successful Result is undefined in JavaScript.
   */
  WriteObjectToStream(root, stream)
  {
    this._strings.length = 0;
    this._wstrings.length = 0;
    this._outputStream = new CjsByteWriter();
    this._WriteIRoot__Pointer(root);
    const data = this._outputStream.toBytes();

    const strings = new CjsByteWriter();
    strings.i16(this._strings.length);
    for (const value of this._strings)
    {
      strings.utf8(value);
      strings.u8(0);
    }
    const wstrings = new CjsByteWriter();
    wstrings.i16(this._wstrings.length);
    for (const value of this._wstrings)
    {
      for (let i = 0; i < value.length; ++i) wstrings.u16(value.charCodeAt(i));
      wstrings.u16(0);
    }

    const header = new CjsByteWriter();
    header.u32(0xb1acf11e);
    header.u32(this.GetCurrentVersion());
    header.i32(strings.length);
    const headerData = header.toBytes();
    stream.Write(headerData, headerData.byteLength);
    const stringData = strings.toBytes();
    stream.Write(stringData, stringData.byteLength);
    const wideSize = new CjsByteWriter();
    wideSize.i32(wstrings.length);
    const wideSizeData = wideSize.toBytes();
    stream.Write(wideSizeData, wideSizeData.byteLength);
    const wideData = wstrings.toBytes();
    stream.Write(wideData, wideData.byteLength);
    stream.Write(data, data.byteLength);

    // Carbon clears maps only on successful completion, retaining the table vectors.
    this._outputStream = null;
    this._stringMap.clear();
    this._wstringMap.clear();
    this._referenceMap.clear();
  }

  /**
   * Returns the version written into the file header.
   * @implemented
   * @returns {number} Carbon's current format version.
   * @carbon
   */
  GetCurrentVersion() { return 1; }

  /**
   * Exposes the native version getter as a read-only property.
   * @implemented
   * @returns {number} The Blue read-only property.
   */
  get currentVersion() { return this.GetCurrentVersion(); }

  /**
   * Returns the narrow string table from the last write.
   * @implemented
   * @returns {string[]} A copy, as Carbon returns its vector by value.
   */
  GetStrings() { return this._strings.slice(); }

  /**
   * Returns the wide string table from the last write.
   * @implemented
   * @returns {string[]} A copy, as Carbon returns its vector by value.
   */
  GetWStrings() { return this._wstrings.slice(); }

  /**
   * Writes a uint16 index into the narrow string table.
   * @implemented
   * @param {string} key Member name.
   * @returns {void}
   * @carbon
   */
  _WriteMemberName(key) { this._outputStream.u16(this._GetStringIndex(key)); }

  /**
   * Writes the low eight bits of the native signed byte.
   * @implemented
   * @param {number} value Signed byte.
   * @returns {void}
   * @carbon
   */
  _WriteInt8(value) { this._outputStream.u8(value); }

  /**
   * Writes a signed little-endian 16-bit integer.
   * @implemented
   * @param {number} value Signed short.
   * @returns {void}
   * @carbon
   */
  _WriteInt16(value) { this._outputStream.i16(value); }

  /**
   * Writes a signed little-endian 32-bit integer.
   * @implemented
   * @param {number} value Signed int.
   * @returns {void}
   * @carbon
   */
  _WriteInt32(value) { this._outputStream.i32(value); }

  /**
   * Writes an unsigned little-endian 32-bit integer.
   * @implemented
   * @param {number} value Unsigned int.
   * @returns {void}
   * @carbon
   */
  _WriteUInt32(value) { this._outputStream.u32(value); }

  /**
   * Writes a signed little-endian 64-bit integer.
   * @implemented
   * @param {number|bigint} value Signed long long.
   * @returns {void}
   * @carbon
   */
  _WriteInt64(value) { this._outputStream.i64(value); }

  /**
   * Writes an unsigned little-endian 64-bit integer.
   * @implemented
   * @param {number|bigint} value Unsigned long long.
   * @returns {void}
   * @carbon
   */
  _WriteUInt64(value) { this._WriteScalar("setBigUint64", BigInt(value), 8); }

  /**
   * Writes one IEEE-754 binary32 value without normalisation.
   * @implemented
   * @param {number} value Float.
   * @returns {void}
   * @carbon
   */
  _WriteFloat(value) { this._WriteScalar("setFloat32", value, 4); }

  /**
   * Writes one IEEE-754 binary64 value without normalisation.
   * @implemented
   * @param {number} value Double.
   * @returns {void}
   * @carbon
   */
  _WriteDouble(value) { this._WriteScalar("setFloat64", value, 8); }

  /**
   * Writes the unnormalised native scalar bits, including NaN and negative zero.
   * @adapted DataView supplies byte order; the shared byte cursor's float helpers normalise these values.
   * @param {string} method DataView setter.
   * @param {number|bigint} value Scalar.
   * @param {number} size Byte width.
   * @returns {void}
   */
  _WriteScalar(method, value, size)
  {
    const scalar = BlackWriter.scratch.scalar;
    scalar[method](0, value, true);
    this._outputStream.bytes(new Uint8Array(scalar.buffer, 0, size)); // alloc: variable-width view, immediately copied.
  }

  /**
   * Writes contiguous binary32 components without a count prefix.
   * @implemented
   * @param {ArrayLike<number>} values Floats.
   * @param {number} numValues Count.
   * @returns {void}
   * @carbon
   */
  _WriteFloatArray(values, numValues)
  {
    for (let i = 0; i < numValues; ++i) this._WriteFloat(values[i]);
  }

  /**
   * Writes contiguous matrix components without dimensions or a count prefix.
   * @implemented
   * @param {ArrayLike<number>} values Matrix.
   * @param {number} numRows Rows.
   * @param {number} numColumns Columns.
   * @returns {void}
   * @carbon
   */
  _WriteFloatMatrix(values, numRows, numColumns) { this._WriteFloatArray(values, numRows * numColumns); }

  /**
   * Writes the narrow string index, not the text bytes.
   * @implemented
   * @param {string} value Narrow string.
   * @returns {void}
   * @carbon
   */
  _WriteChar(value) { this._outputStream.u16(this._GetStringIndex(value)); }

  /**
   * Writes the wide string index, not the text bytes.
   * @implemented
   * @param {string} value Wide string.
   * @returns {void}
   * @carbon
   */
  _WriteWChar(value) { this._outputStream.u16(this._GetWStringIndex(value)); }

  /**
   * Writes an embedded class record, with its byte size before its class name and members.
   * @adapted The existing byte cursor replaces Carbon's temporary MemStream.
   * @param {object} instance Live object.
   * @param {?object} defaultInstance Parent-provided comparison object.
   * @returns {void}
   * @carbon
   */
  _WriteIRoot__Reference(instance, defaultInstance)
  {
    const previous = this._outputStream;
    this._outputStream = new CjsByteWriter();
    this._WriteInt16(this._GetStringIndex(ClassInfo.exposeToBlue(instance.constructor).classId));
    this._WriteMembers(instance, defaultInstance);
    const data = this._outputStream.toBytes();
    this._outputStream = previous;
    this._WriteInt32(data.byteLength);
    this._outputStream.bytes(data);
  }

  /**
   * Emits zero, an existing reference, or an ID followed by its first class record.
   * @adapted JS identity replaces adjusted IRoot pointers; the temporary Lock/Unlock scope is retained.
   * @param {?object} instance Live root or null.
   * @returns {void}
   * @carbon
   */
  _WriteIRoot__Pointer(instance)
  {
    if (instance === null) { this._WriteInt32(0); return; }
    this._Lock(instance);
    try
    {
      if (this._referenceMap.has(instance)) this._WriteInt32(this._referenceMap.get(instance));
      else
      {
        const referenceIndex = this._referenceMap.size + 1;
        this._referenceMap.set(instance, referenceIndex);
        this._WriteInt32(referenceIndex);
        this._WriteIRoot__Reference(instance, null);
      }
    }
    finally { this._Unlock(instance); }
  }

  /**
   * Writes the signed 32-bit item count.
   * @implemented
   * @param {number} size Item count.
   * @returns {void}
   * @carbon
   */
  _WriteVectorBegin(size) { this._WriteInt32(size); }

  /**
   * Emits nothing; a native vector has only its count prefix.
   * @implemented
   * @param {number} size Item count.
   * @returns {void}
   * @carbon
   */
  _WriteVectorEnd(size) {}

  /**
   * Packs records at their declared native offsets, then patches shared strings.
   * @adapted JS records have no raw native memory: declared fields are packed, and native padding/pointer-only bytes are zero.
   * @param {object|Array} list Native structure list or declared record array.
   * @param {?object} [entry=null] Array member's compiled structure layout.
   * @returns {void}
   * @carbon
   */
  _WriteStructureList(list, entry = null)
  {
    const plain = Array.isArray(list);
    const size = plain ? entry.structure.size : list.GetStructureSize();
    const fields = plain ? entry.structure.fields : list.GetStructureDefinition();
    const count = plain ? list.length : list.GetSize();
    this._WriteInt32(count);
    this._WriteInt16(size);
    if (!count) return;
    const data = new Uint8Array(count * size); // alloc: variable-sized native record payload.
    const view = new DataView(data.buffer);
    for (let i = 0; i < count; ++i)
    {
      const item = plain ? list[i] : list.GetAt(i);
      for (const field of fields)
      {
        const storage = item[plain ? field.key : field.name];
        const value = plain && field.index >= 0 ? storage[field.index] : storage;
        this._PackStructureMember(view, i * size + field.offset, value, field.dataType, plain);
      }
    }
    this._PatchStringsInStructureList(list, view, entry);
    this._outputStream.bytes(data);
  }

  /**
   * Encodes the native scalar storage that Carbon copies with memcpy.
   * @adapted Object fields replace struct memory; packed FLOAT16 values are already half bits, as BlueStructureList stores them.
   * @param {DataView} view Packed payload.
   * @param {number} offset Field offset.
   * @param {*} value Scalar or components.
   * @param {number} dataType Native definition code.
   * @param {boolean} flat Typed record vectors are flat; native list matrices use component groups.
   * @returns {void}
   */
  _PackStructureMember(view, offset, value, dataType, flat)
  {
    const kind = dataType & T.DT_TYPE_MASK;
    const count = ((dataType & T.DT_SIZE_MASK) >> T.DT_SIZE_OFFSET) + 1;
    const unsigned = (dataType & T.DT_UNSIGNED_BIT) !== 0;
    for (let i = 0; i < count; ++i)
    {
      const component = count === 1 ? value : value[i];
      switch (kind)
      {
        case T.DT_INT8: view.setUint8(offset + i, component); break;
        case T.DT_INT16:
          if (unsigned) view.setUint16(offset + i * 2, component, true);
          else view.setInt16(offset + i * 2, component, true);
          break;
        case T.DT_INT32:
          if (unsigned) view.setUint32(offset + i * 4, component, true);
          else view.setInt32(offset + i * 4, component, true);
          break;
        case T.DT_FLOAT16: view.setUint16(offset + i * 2, component, true); break;
        case T.DT_FLOAT32: view.setFloat32(offset + i * 4, component, true); break;
        case T.DT_FLOAT32x4:
          for (let j = 0; j < 4; ++j) view.setFloat32(offset + i * 16 + j * 4, flat ? value[i * 4 + j] : component[j], true);
          break;
        case T.DT_BOOL8: view.setUint8(offset + i, component ? 1 : 0); break;
        case T.DT_SHAREDSTRING: break; // Patched in Carbon's field/row/component order below.
      }
    }
  }

  /**
   * Replaces each eight-byte native shared-string slot with its uint16 table index.
   * @adapted Values come from records rather than native pointers; the matching declared Black layout uses eight-byte slots.
   * @param {object|Array} list Structure records.
   * @param {DataView} view Packed data, initially zero in string slots.
   * @param {?object} entry Plain array layout.
   * @returns {void}
   * @carbon
   */
  _PatchStringsInStructureList(list, view, entry)
  {
    const plain = Array.isArray(list);
    const fields = plain ? entry.structure.fields : list.GetStructureDefinition();
    const size = plain ? entry.structure.size : list.GetStructureSize();
    const count = plain ? list.length : list.GetSize();
    for (const field of fields)
    {
      if ((field.dataType & T.DT_TYPE_MASK) !== T.DT_SHAREDSTRING) continue;
      const components = ((field.dataType & T.DT_SIZE_MASK) >> T.DT_SIZE_OFFSET) + 1;
      for (let i = 0; i < count; ++i)
      {
        const item = plain ? list[i] : list.GetAt(i);
        const storage = item[plain ? field.key : field.name];
        const value = plain && field.index >= 0 ? storage[field.index] : storage;
        for (let j = 0; j < components; ++j)
        {
          view.setUint16(i * size + field.offset + j * 8, this._GetStringIndex(components === 1 ? value : value[j]), true);
        }
      }
    }
  }

  /**
   * Writes and releases even an empty custom buffer, unlike YamlWriter.
   * @adapted Concrete JS persist owners return a typed view or {buffer, byteSize} instead of two pointer outputs.
   * @param {object} persist ICustomPersist owner.
   * @param {string} propertyName Member name.
   * @returns {void}
   * @carbon
   */
  _WriteBinaryBlock(persist, propertyName)
  {
    const result = persist.GetWriteBufferAndSize(propertyName);
    const buffer = result === null ? null : ArrayBuffer.isView(result) ? result : result.buffer;
    const size = result === null ? 0 : ArrayBuffer.isView(result) ? result.byteLength : result.byteSize;
    this._WriteMemberName(propertyName);
    this._WriteInt32(size);
    if (size) this._outputStream.bytes(new Uint8Array(buffer.buffer, buffer.byteOffset, size)); // alloc: variable-sized borrowed buffer view.
    persist.ReleaseWriteBuffer(buffer);
  }

  /**
   * Interns a null-terminated narrow string in first-use order.
   * @implemented
   * @param {string} value Narrow string.
   * @returns {number} Native uint16 index, including overflow.
   * @carbon
   */
  _GetStringIndex(value)
  {
    // Carbon takes a char*, so its first zero terminates the value.
    value = value.split("\0", 1)[0];
    if (this._stringMap.has(value)) return this._stringMap.get(value);
    const index = this._stringMap.size & 0xffff;
    this._stringMap.set(value, index);
    this._strings.push(value);
    return index;
  }

  /**
   * Interns a null-terminated wide string in first-use order.
   * @implemented
   * @param {string} value Wide string.
   * @returns {number} Native uint16 index, including overflow.
   * @carbon
   */
  _GetWStringIndex(value)
  {
    value = value.split("\0", 1)[0];
    if (this._wstringMap.has(value)) return this._wstringMap.get(value);
    const index = this._wstringMap.size & 0xffff;
    this._wstringMap.set(value, index);
    this._wstrings.push(value);
    return index;
  }

  /**
   * Emits the same embedded class record as Carbon's typed math wrapper.
   * @adapted Typed-array components stand in for the wrapper's native FLOAT members.
   * @param {ArrayLike<number>} value Math storage.
   * @param {ArrayLike<number>} defaults Parent-provided defaults.
   * @param {string} className Native wrapper ID.
   * @returns {void}
   */
  _WriteMathWrapper(value, defaults, className)
  {
    const layout = getWrapperLayout(className);
    const previous = this._outputStream;
    this._outputStream = new CjsByteWriter();
    this._WriteInt16(this._GetStringIndex(className));
    for (let i = 0; i < layout.elements.length; ++i)
    {
      if (this._skipDefaults && BlueVariable.areEqual__FLOAT(null, value[i], defaults[i])) continue;
      this._WriteMemberName(layout.elements[i]);
      this._WriteFloat(value[i]);
    }
    const data = this._outputStream.toBytes();
    this._outputStream = previous;
    this._WriteInt32(data.byteLength);
    this._outputStream.bytes(data);
  }

  /** Scalar byte scratch; copied into the output before any recursive call. */
  static scratch = { scalar: new DataView(new ArrayBuffer(8)) };
}

meta.decorateField(BlackWriter, "currentVersion", type.uint32);
be.define({
  name: "BlackWriter",
  inherit: [ IRootWriter ],
  members: [
    [ be.METHOD, "WriteObjectToStream", be.WRAP ],
    [ be.METHOD, "WriteObjectToFile", be.WRAP ],
    [ be.PROP_RO, "currentVersion" ],
    [ be.METHOD, "GetStrings", be.WRAP ],
    [ be.METHOD, "GetWStrings", be.WRAP ]
  ]
})(BlackWriter);
