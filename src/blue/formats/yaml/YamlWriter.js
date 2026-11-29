// Source: blue/src/YamlWriter.h
// Source: blue/src/YamlWriter.cpp
import { ClassInfo } from "../../../global/blueexposure/ClassInfo.js";
import { BlueStructureDataType } from "../../../global/consts/blue.js";
import { BlueStructureList } from "../../exposure/BlueStructureList.js";
import { BeObjectMetadata } from "../../services/BlueObjectMetadata.js";
import { exposure as be } from "#be";
import { Alias, Document, Pair, Scalar, YAMLMap, YAMLSeq, isSeq } from "yaml";
import { IRootWriter } from "../../format/IRootWriter.js";
import { Base64 } from "../../format/Base64.js";
import { BLUE_OBJECT_METADATA_KEY } from "../../interfaces/IBlueObjectMetadata.js";
import * as CcpLog from "../../../global/logging/ccpLog.js";

/**
 * Authoring metadata safe to publish. Adapted from YamlWriter.cpp:333:
 * Carbon emits every key; private authoring paths can identify a person's
 * machine, so output takes an explicit allow-list.
 * Reading metadata is unrestricted; this policy applies only to writing.
 */
const YAML_WRITER_METADATA_KEYS = new Set([
  "nodePosition", "typeID", "SofDna", "SofParentHullName", "sof_source_id"
]);

/** Carbon's YAML writer, using buffered yaml nodes in place of libyaml events. */

export class YamlWriter extends IRootWriter
{
  /**
   * IRootWriter's: the name of the variable's method that gives a member's value; the primitives take Carbon-typed
   * values, so `ConvertToCarbon`.
   *
   * @type {string}
   */
  _convertToName = "ConvertToCarbon";

  /** m_classEventMap: source identities to their first mapping events. @carbon */
  _classEventMap = new Map();

  /** @carbon */
  _dataStream = null;
  /** @carbon */
  _anchorNumber = 0;
  _document = null;
  /** @carbon */
  _events = [];

  /**
   * Emits UTF-8 through IBlueStream.Write. Adapted: yaml emits one buffered
   * string rather than calling a native output callback for each chunk.
   * Carbon's Result<void> success is represented by undefined.
   *
   * @adapted
   * @param {object} root Root object.
   * @param {object} stream Host IBlueStream-shaped sink with Write(bytes, size).
   * @returns {void}
   */

  WriteObjectToStream(root, stream)
  {
    const text = this.WriteObjectToString(root);
    this._dataStream = stream;
    try
    {
      const bytes = new TextEncoder().encode(text);
      // CE-201, YamlWriter.cpp:67-76 quirk: failed output is logged, but the method
      // still returns success. Do not turn a short write into an exception.
      if (!this._WriteToStream(bytes, bytes.byteLength)) this._ReportError("write error");
    }
    finally { this._Cleanup(); }
  }

  /**
   * Returns the C++ output string. Adapted: yaml owns AST nodes rather than
   * libyaml events; its flow wrapping and escaping may differ from libyaml.
   *
   * @adapted
   * @param {object} root Root object.
   * @returns {string} Red text.
   */

  WriteObjectToString(root)
  {
    this._Cleanup();
    try
    {
      this._document = new Document(undefined, { customTags: [
        { tag: "tag:yaml.org,2002:float", default: true, format: "CARBON",
          identify: value => typeof value === "number", test: /^(?:[-+]?(?:\d+(?:\.\d*)?|\.\d+)|[-+]?(?:inf|nan))$/,
          stringify: node => node.source },
        { tag: "tag:yaml.org,2002:str", default: true, format: "CARBON_QUOTED",
          identify: value => typeof value === "string", stringify: node => YamlWriter._Quote(node.value) },
        { tag: "tag:yaml.org,2002:str", default: true, format: "CARBON_PLAIN",
          identify: value => typeof value === "string", stringify: node => node.value }
      ] });
      this._WriteIRoot__Reference(root, null);
      return this._document.toString({
        indent: 4, indentSeq: false, lineWidth: 80,
        flowCollectionPadding: false, directives: false
      });
    }
    finally { this._Cleanup(); }
  }

  /**
   * Writes an unquoted member name; yaml may quote syntactically ambiguous names.
   *
   * @adapted
   * @carbon
   */

  _WriteMemberName(key) { this._AddScalarEvent(key); }

  /**
   * Emits a signed byte after C++ argument conversion.
   *
   * @implemented
   * @carbon
   */

  _WriteInt8(value) { this._WriteInt32((Number(value) << 24) >> 24); }

  /**
   * Emits a signed short after C++ argument conversion.
   *
   * @implemented
   * @carbon
   */

  _WriteInt16(value) { this._WriteInt32((Number(value) << 16) >> 16); }

  /**
   * Emits signed decimal int32.
   *
   * @implemented
   * @carbon
   */

  _WriteInt32(value) { this._AddScalarEvent(Number(value) | 0); }

  /**
   * Emits unsigned decimal uint32.
   *
   * @implemented
   * @carbon
   */

  _WriteUInt32(value) { this._AddScalarEvent(Number(value) >>> 0); }

  /**
   * BigInt replaces native int64 storage without passing through Number.
   *
   * @adapted
   * @carbon
   */

  _WriteInt64(value) { this._AddScalarEvent(BigInt.asIntN(64, BigInt(value))); }

  /**
   * BigInt replaces native uint64 storage without passing through Number.
   *
   * @adapted
   * @carbon
   */

  _WriteUInt64(value) { this._AddScalarEvent(BigInt.asUintN(64, BigInt(value))); }

  /**
   * Emits %.7f, retaining one fraction digit; BigInt arithmetic replaces printf.
   *
   * @adapted
   * @carbon
   */

  _WriteFloat(value) { this._AddScalarEvent(Math.fround(value), "number", YamlWriter._Fixed(Math.fround(value), 7)); }

  /**
   * Emits %.12f, retaining one fraction digit; BigInt arithmetic replaces printf.
   *
   * @adapted
   * @carbon
   */

  _WriteDouble(value) { this._AddScalarEvent(value, "number", YamlWriter._Fixed(value, 12)); }

  /**
   * JS strings already hold Unicode; output is quoted and non-ASCII escaped.
   *
   * @adapted
   * @carbon
   */

  _WriteChar(value) { this._AddScalarEvent(String(value).split("\0", 1)[0], "quoted"); }

  /**
   * A native null wide pointer becomes null; JS strings replace wchar_t storage.
   *
   * @adapted
   * @carbon
   */

  _WriteWChar(value)
  {
    if (value === null) this._AddScalarEvent(null);
    else this._WriteChar(value);
  }

  /**
   * Takes the owner's returned Uint8Array in place of C++ output pointers.
   * Base64 bytes stay one scalar, as Carbon emits them.
   * A one-byte block cannot form a yaml AST: report that native malformed-event
   * bug as an error instead of silently producing a repaired block.
   *
   * @adapted
   * @carbon
   */

  _WriteBinaryBlock(persist, propertyName)
  {
    const buffer = persist.GetWriteBufferAndSize(propertyName);
    const size = buffer.byteLength;
    // Bug (YamlWriter.cpp:157-162; Carbon known defect CE-200): an empty buffer is skipped and never released.
    if (size === 0) return;
    this._WriteMemberName(propertyName);

    // Fixes CE-199: Carbon's YamlWriter.cpp:167 / Base64.cpp:39 bug allocates
    // two bytes for four base64 characters and emits a key without a value;
    // ours throws explicitly because yaml's AST cannot emit that broken stream. Carbon still releases the buffer
    // there (YamlWriter.cpp:181-182), so ours releases it before throwing.
    if (size === 1)
    {
      persist.ReleaseWriteBuffer(buffer);
      throw new Error("YamlWriter: Carbon's one-byte binary block produces malformed YAML.");
    }
    // YamlWriter.cpp:176 sets plain_implicit=1: the !!binary tag is omitted
    // when the encoded value can be emitted in plain style.
    this._AddScalarEvent(Base64.ToBase64(buffer), "raw");

    persist.ReleaseWriteBuffer(buffer);
  }

  /**
   * Begins a block sequence using an AST node in place of a sequence-start event.
   *
   * @adapted
   * @carbon
   */

  _WriteVectorBegin(_size)
  {
    const node = new YAMLSeq(this._document.schema);
    this._AddEvent(node);
    this._events.push({ node, key: null });
  }

  /**
   * Ends the current sequence; AST ownership replaces the native end event.
   *
   * @adapted
   * @carbon
   */

  _WriteVectorEnd(_size) { this._events.pop(); }

  /**
   * Flow scalar sequence, with each value rounded as a native float.
   *
   * @adapted
   * @carbon
   */

  _WriteFloatArray(values, numValues)
  {
    this._WriteVectorBegin(numValues);
    this._events.at(-1).node.flow = true;
    for (let i = 0; i < numValues; ++i) this._WriteFloat(values[i]);
    this._WriteVectorEnd(numValues);
  }

  /**
   * Emits rows without allocating numeric scratch; JS indexes replace pointer increments.
   *
   * @adapted
   * @carbon
   */

  _WriteFloatMatrix(values, numRows, numColumns)
  {
    this._WriteVectorBegin(numRows);
    for (let row = 0; row < numRows; ++row)
    {
      this._WriteVectorBegin(numColumns);
      this._events.at(-1).node.flow = true;
      for (let column = 0; column < numColumns; ++column) this._WriteFloat(values[row * numColumns + column]);
      this._WriteVectorEnd(numColumns);
    }
    this._WriteVectorEnd(numRows);
  }

  /**
   * Native %g six-significant-digit spelling for packed FLOAT32x4 values.
   *
   * @adapted
   * @carbon
   */

  _WriteFloatSequence(values, count)
  {
    this._WriteVectorBegin(count);
    this._events.at(-1).node.flow = true;
    for (let i = 0; i < count; ++i)
    {
      const value = Math.fround(values[i]);
      this._AddScalarEvent(value, "number", YamlWriter._General(value));
    }
    this._WriteVectorEnd(count);
  }

  /**
   * Records the first mapping before writing its type, metadata and native members (YamlWriter.cpp:322-345).
   *
   * @adapted metadata output is restricted to YAML_WRITER_METADATA_KEYS to
   *   avoid publishing machine-identifying authoring paths.
   * @carbon
   */

  _WriteIRoot__Reference(instance, defaultInstance)
  {
    const mapping = this._AddMappingStartEvent();
    this._classEventMap.set(instance, mapping);
    this._WriteMemberName("type");
    this._AddScalarEvent(ClassInfo.exposeToBlue(instance.constructor).classId);
    const metadata = BeObjectMetadata.GetMetadata(instance);
    if (metadata)
    {
      const keys = Object.keys(metadata).filter(key => YAML_WRITER_METADATA_KEYS.has(key)).sort();
      if (keys.length)
      {
        this._WriteMemberName(BLUE_OBJECT_METADATA_KEY);
        this._AddMappingStartEvent();
        for (const key of keys)
        {
          this._WriteChar(key);
          this._WriteChar(metadata[key]);
        }
        this._AddMappingEndEvent();
      }
    }
    this._WriteMembers(instance, defaultInstance);
    this._AddMappingEndEvent();
  }

  /**
   * Anchors are retrofitted on second sight (YamlWriter.cpp:349-382).
   *
   * @adapted JavaScript identity replaces adjusted native IRoot pointers; Lock/Unlock retain its temporary scope.
   * @carbon
   */

  _WriteIRoot__Pointer(instance)
  {
    if (instance === null || instance === undefined) return this._AddScalarEvent(null);
    this._Lock(instance);
    try
    {
      const written = this._classEventMap.get(instance);
      if (written)
      {
        written.anchor ??= "ID" + this._anchorNumber++;
        this._AddAliasEvent(written.anchor);
      }
      else this._WriteIRoot__Reference(instance, null);
    }
    finally { this._Unlock(instance); }
  }

  /**
   * Writes the native structure definition and each component by its data-type code (YamlWriter.cpp:440-639).
   * @adapted Each field is read from the record's field for it (its key and index) in place of its byte offset;
   *   FLOAT16 members hold their half bits.
   * @param {import("../../exposure/BlueStructureList.js").BlueStructureList} list The structure list.
   * @returns {void}
   */
  _WriteStructureList(list)
  {
    const { fields } = list.GetItemLayout();
    const size = list.GetSize();
    this._AddMappingStartEvent();
    this._WriteMemberName("structure");
    this._WriteVectorBegin(fields.length);
    this._events.at(-1).node.flow = true;
    for (const field of fields)
    {
      this._WriteVectorBegin(3);
      this._events.at(-1).node.flow = true;
      this._WriteChar(field.name);
      this._WriteInt32(field.dataType);
      this._WriteInt32(field.offset);
      this._WriteVectorEnd(3);
    }
    this._WriteVectorEnd(fields.length);
    this._WriteMemberName("items");
    this._WriteVectorBegin(size);
    for (let i = 0; i < size; ++i)
    {
      const item = list.GetAt(i);
      this._WriteVectorBegin(fields.length);
      this._events.at(-1).node.flow = true;
      for (const field of fields)
      {
        const storage = item[field.key];
        const value = field.index >= 0 ? storage[field.index] : storage;
        this._WriteStructureMember(value, field.dataType);
      }
      this._WriteVectorEnd(fields.length);
    }
    this._WriteVectorEnd(size);
    this._AddMappingEndEvent();
  }

  /**
   * Dispatches the native packed member loop, including unsigned promotion and half-bit conversion.
   * @adapted Component indices replace native pointer increments (YamlWriter.cpp:497-630).
   * @param {*} value The member's scalar or component storage.
   * @param {number} dataType BlueStructureDataType bits.
   * @returns {void}
   */
  _WriteStructureMember(value, dataType)
  {
    const T = BlueStructureDataType;
    const kind = dataType & T.DT_TYPE_MASK;
    const count = ((dataType & T.DT_SIZE_MASK) >> T.DT_SIZE_OFFSET) + 1;
    const unsigned = (dataType & T.DT_UNSIGNED_BIT) !== 0;
    if (count > 1)
    {
      this._WriteVectorBegin(count);
      this._events.at(-1).node.flow = true;
    }
    for (let i = 0; i < count; ++i)
    {
      const component = count === 1 ? value : kind === T.DT_FLOAT32x4 ? value.subarray(i * 4, i * 4 + 4) : value[i];
      switch (kind)
      {
        case T.DT_INT8:
          if (unsigned) this._WriteInt32(Number(component) & 0xff);
          else this._WriteInt8(component);
          break;
        case T.DT_INT16: this._WriteInt32(unsigned ? Number(component) & 0xffff : (Number(component) << 16) >> 16); break;
        case T.DT_INT32:
          if (unsigned) this._WriteInt64(Number(component) >>> 0);
          else this._WriteInt32(component);
          break;
        case T.DT_FLOAT32: this._WriteFloat(component); break;
        case T.DT_FLOAT16: this._WriteFloat(BlueStructureList.blueFloat16To32(component)); break;
        case T.DT_SHAREDSTRING: this._WriteChar(component); break;
        case T.DT_FLOAT32x4: this._WriteFloatSequence(component, 4); break;
        case T.DT_BOOL8: this._WriteInt8(component ? 1 : 0); break;
      }
    }
    if (count > 1) this._WriteVectorEnd(count);
  }

  /**
   * Releases AST and reference state.
   *
   * @adapted Garbage collection replaces native event deletion; the class-event map keeps no old objects.
   * @carbon
   */

  _Cleanup()
  {
    this._dataStream = null;
    this._document = null;
    this._anchorNumber = 0;
    this._events.length = 0;
    this._classEventMap.clear();
  }

  /**
   * Appends a node; AST parent/key state replaces libyaml's event stream.
   *
   * @adapted
   * @carbon
   */

  _AddEvent(node)
  {
    const parent = this._events.at(-1);
    if (!parent) this._document.contents = node;
    else if (isSeq(parent.node)) parent.node.items.push(node);
    else if (parent.key === null) parent.key = node;
    else
    {
      parent.node.items.push(new Pair(parent.key, node));
      parent.key = null;
    }
    return node;
  }

  /**
   * Scalar AST node; custom formats preserve printf lexemes and forced quoting.
   *
   * @adapted
   * @carbon
   */

  _AddScalarEvent(value, style = "plain", source = null)
  {
    const node = new Scalar(value);
    if (style === "quoted") node.format = "CARBON_QUOTED";
    if (style === "raw") node.format = "CARBON_PLAIN";
    if (style === "number")
    {
      node.format = "CARBON";
      node.source = source;
    }
    return this._AddEvent(node);
  }

  /**
   * Begins a block mapping; AST node replaces the native event pointer.
   *
   * @adapted
   * @carbon
   */

  _AddMappingStartEvent()
  {
    const node = this._AddEvent(new YAMLMap(this._document.schema));
    this._events.push({ node, key: null });
    return node;
  }

  /**
   * Ends a mapping; AST ownership replaces the native event.
   *
   * @adapted
   * @carbon
   */

  _AddMappingEndEvent() { this._events.pop(); }

  /**
   * Emits an alias AST node in place of a native alias event.
   *
   * @adapted
   * @carbon
   */

  _AddAliasEvent(anchor) { this._AddEvent(new Alias(anchor)); }

  /**
   * Routes the native callback shape to the member using a JS receiver.
   *
   * @adapted
   * @carbon
   */

  static _writeToStreamStatic(data, buffer, size) { return data._WriteToStream(buffer, size); }

  /**
   * The host supplies IBlueStream.Write; no filesystem policy is introduced.
   *
   * @adapted
   * @carbon
   */

  _WriteToStream(buffer, size) { return Number(this._dataStream.Write(buffer, size) === size); }

  /**
   * Logs through the runtime's Carbon logging port; filenames are not held by this base yet.
   *
   * @adapted
   * @carbon
   */

  _ReportError(message) { CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "%s", message); }

  /**
   * Formats fixed-point scalar text with one fractional digit retained, including signed zero and nonfinite values.
   *
   * @adapted RangeError replaces the native invalid-parameter abort when YamlWriter.cpp:185-193 exceeds its 64-byte buffer.
   * @param {number} value Scalar to format.
   * @param {number} digits Fractional precision.
   * @returns {string} Scalar text.
   */
  static _Fixed(value, digits)
  {
    if (!Number.isFinite(value)) return Number.isNaN(value) ? "nan" : value < 0 ? "-inf" : "inf";
    const negative = value < 0 || Object.is(value, -0);
    const rounded = YamlWriter._RoundScaled(value, digits);
    const text = rounded.toString().padStart(digits + 1, "0");
    const result = text.slice(0, -digits) + "." + text.slice(-digits).replace(/0+$/, "").padEnd(1, "0");
    // YamlWriter.cpp:191 uses a 64-byte printf buffer. JS cannot reproduce a
    // native invalid-parameter abort; do not quietly emit an oversized number.
    if (result.length + Number(negative) >= 64) throw new RangeError("YamlWriter: native printf buffer exceeded.");
    return (negative ? "-" : "") + result;
  }

  /** Rounds abs(value) * 10^digits exactly, including negative decimal scales. */
  static _RoundScaled(value, digits)
  {
    FLOAT_BITS.setFloat64(0, Math.abs(value), false);
    const bits = FLOAT_BITS.getBigUint64(0, false);
    const exponent = Number((bits >> 52n) & 2047n);
    const mantissa = (bits & ((1n << 52n) - 1n)) | (exponent ? 1n << 52n : 0n);
    const power = (exponent ? exponent - 1023 : -1022) - 52;
    let numerator = mantissa;
    let denominator = 1n;
    if (digits >= 0) numerator *= 10n ** BigInt(digits);
    else denominator *= 10n ** BigInt(-digits);
    if (power >= 0) numerator <<= BigInt(power);
    else denominator <<= BigInt(-power);
    let rounded = numerator / denominator;
    const remainder = numerator % denominator;
    if (remainder * 2n > denominator || (remainder * 2n === denominator && (rounded & 1n))) ++rounded;
    return rounded;
  }

  /** %g is used only by Carbon's packed float4 structure members. */
  static _General(value)
  {
    if (!Number.isFinite(value)) return Number.isNaN(value) ? "nan" : value < 0 ? "-inf" : "inf";
    if (value === 0) return Object.is(value, -0) ? "-0" : "0";
    let power = Math.floor(Math.log10(Math.abs(value)));
    let rounded = YamlWriter._RoundScaled(value, 5 - power);
    if (rounded >= 1000000n) { ++power; rounded /= 10n; }
    const digits = rounded.toString().padStart(6, "0");
    const sign = value < 0 ? "-" : "";
    if (power < -4 || power >= 6)
    {
      const fraction = digits.slice(1).replace(/0+$/, "");
      return sign + digits[0] + (fraction ? "." + fraction : "") +
        "e" + (power < 0 ? "-" : "+") + String(Math.abs(power)).padStart(2, "0");
    }
    const point = power + 1;
    let text = point <= 0 ? "0." + "0".repeat(-point) + digits
      : point >= digits.length ? digits + "0".repeat(point - digits.length)
      : digits.slice(0, point) + "." + digits.slice(point);
    if (text.includes(".")) text = text.replace(/0+$/, "").replace(/\.$/, "");
    return sign + text;
  }

  /**
   * A double-quoted scalar as libyaml's yaml_emitter_write_double_quoted writes it with unicode=false: a code point
   * that is not printable ASCII, a quote or a backslash is escaped, by its short form where libyaml has one, else as
   * `\x`, `\u` or `\U` with uppercase hex.
   *
   * @adapted libyaml (the emitter Carbon's YamlWriter drives) is not linked; its escape table is reproduced here.
   * @param {string} value The text.
   * @returns {string} The quoted scalar.
   */
  static _Quote(value)
  {
    let text = "\"";
    for (const character of value)
    {
      const code = character.codePointAt(0);
      if (code >= 0x20 && code <= 0x7e && code !== 0x22 && code !== 0x5c)
      {
        text += character;
        continue;
      }
      const short = YAML_SHORT_ESCAPES.get(code);
      text += short !== undefined ? "\\" + short
        : code <= 0xff ? "\\x" + code.toString(16).toUpperCase().padStart(2, "0")
        : code <= 0xffff ? "\\u" + code.toString(16).toUpperCase().padStart(4, "0")
        : "\\U" + code.toString(16).toUpperCase().padStart(8, "0");
    }
    return text + "\"";
  }

  /**
   * Writes an authored values map using its existing item row, rather than a schema descriptor.
   * @param {Map|object} value The entries.
   * @param {object} item Their compiled value row.
   * @returns {void}
   */
  _WriteValuesMap(value, item)
  {
    const entries = value instanceof Map ? value : Object.entries(value);
    const size = value instanceof Map ? value.size : entries.length;
    this._WriteVectorBegin(size * 2);
    for (const [key, child] of entries)
    {
      this._WriteChar(key);
      if (!this._WriteMember(item, child, null)) this._WriteChar("Error");
    }
    this._WriteVectorEnd(size * 2);
  }

  /**
   * Emits the existing opaque JavaScript record representation; registered objects retain YAML identity.
   * @param {*} value The raw value.
   * @returns {void}
   */
  _WriteRawValue(value)
  {
    if (value === null || value === undefined) return this._AddScalarEvent(null);
    if (typeof value === "string") return this._WriteChar(value);
    if (typeof value === "boolean") return this._WriteInt8(value ? 1 : 0);
    if (typeof value === "bigint") return this._WriteInt64(value);
    if (typeof value === "number") return this._WriteDouble(value);
    if (Array.isArray(value) || ArrayBuffer.isView(value) || value instanceof Set)
    {
      const size = value.length ?? value.size;
      this._WriteVectorBegin(size);
      for (const child of value) this._WriteRawValue(child);
      this._WriteVectorEnd(size);
      return;
    }
    for (let ctor = value.constructor; typeof ctor === "function"; ctor = Object.getPrototypeOf(ctor))
      if (ClassInfo.getData(ctor) !== null) return this._WriteIRoot__Pointer(value);
    if (value instanceof Map)
    {
      this._WriteVectorBegin(value.size * 2);
      for (const [key, child] of value) { this._WriteChar(key); this._WriteRawValue(child); }
      this._WriteVectorEnd(value.size * 2);
      return;
    }
    this._AddMappingStartEvent();
    for (const key of Object.keys(value))
    {
      if (key.startsWith("_")) continue;
      this._WriteMemberName(key);
      this._WriteRawValue(value[key]);
    }
    this._AddMappingEndEvent();
  }

  /**
   * Writes a wrapped member's record as an embedded object's mapping: its `type`, then its members, as
   * _WriteIRoot__Reference writes an object.
   *
   * Ours: see IRootWriter#_WriteEmbeddedRecord.
   * @param {string} className The wrapper class's registered name.
   * @param {object} record Member name to value, in write order.
   * @param {object} definition The wrapper class's compiled class.
   * @returns {void}
   */
  _WriteEmbeddedRecord(className, record, definition)
  {
    this._AddMappingStartEvent();
    this._WriteMemberName("type");
    this._AddScalarEvent(className);
    this._WriteRecordMembers(record, definition);
    this._AddMappingEndEvent();
  }

}

// Explicit registration keeps the public Blue source importable without a decorator transform.
be.define({
  name: "YamlWriter",
  // YamlWriter.h:16-17: the C++ base list, in Carbon's order.
  inherit: [ IRootWriter ],
  members: [
    [ be.METHOD, "WriteObjectToStream", be.WRAP ],
    [ be.METHOD, "WriteObjectToString", be.WRAP ]
  ]
})(YamlWriter);

/**
 * Exact binary64 -> fixed decimal, rounding ties to even as modern printf.
 * This typed scratch holds bit representation only; no numeric plain arrays.
 */
const FLOAT_BITS = new DataView(new ArrayBuffer(8));

/** libyaml's short escapes in a double-quoted scalar (yaml_emitter_write_double_quoted), by code point. */
const YAML_SHORT_ESCAPES = new Map([
  [ 0x00, "0" ], [ 0x07, "a" ], [ 0x08, "b" ], [ 0x09, "t" ], [ 0x0a, "n" ], [ 0x0b, "v" ], [ 0x0c, "f" ],
  [ 0x0d, "r" ], [ 0x1b, "e" ], [ 0x22, "\"" ], [ 0x5c, "\\" ], [ 0x85, "N" ], [ 0xa0, "_" ], [ 0x2028, "L" ],
  [ 0x2029, "P" ]
]);

