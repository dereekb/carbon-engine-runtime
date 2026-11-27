// Source: blue/src/YamlWriter.h
// Source: blue/src/YamlWriter.cpp:322-382,442-635
import { IRootWriter } from "../../format/IRootWriter.js";
import { ClassInfo } from "../../../global/blueexposure/ClassInfo.js";
import { meta } from "../../../global/blueexposure/meta.js";
import { getGraphObjectInfo } from "../../../global/graph/graphClassInfo.js";
import { BeObjectMetadata } from "../../services/BlueObjectMetadata.js";
import { BLUE_OBJECT_METADATA_KEY } from "../../interfaces/IBlueObjectMetadata.js";
import { VARTYPE, BlueStructureDataType, BLUE_FORMAT } from "../../../global/consts/blue.js";
import { BlueVariable } from "../../../global/blueexposure/BlueVariable.js";
import { BlueStructureList } from "../../exposure/BlueStructureList.js";

/** The native YAML port's public-safe metadata keys, retained by its values adaptation. */
const METADATA_KEYS = new Set(["nodePosition", "typeID", "SofDna", "SofParentHullName", "sof_source_id"]);

/**
 * Writes declared members to values bags, with definitions at first encounter and aliases thereafter.
 * Modelled on: YamlWriter (blue/src/YamlWriter.h:16-100).
 * @adapted Plain records replace YAML events; strings, numbers and booleans retain their JavaScript values.
 */
export class GraphWriter extends IRootWriter
{
  /**
   * IRootWriter's: the primitives take values-form values (JSON-safe), which the member's variable gives.
   *
   * @type {number}
   */
  _format = BLUE_FORMAT.VALUES;

  /** Source identities to their first output mappings, as YamlWriter's m_classEventMap. */
  _classEventMap = new Map();

  /** Next operation-local anchor. */
  _anchorNumber = 0;

  /** Mapping/sequence frames replacing the YAML event stack. */
  _events = [];

  /** Root output of the current write. */
  _output = null;
  /** Current document root; a later reference to it is unsupported. */
  _root = null;
  /** Writer options for this operation. */
  _options = null;
  /** Declared targets of the member currently being written. */
  _types = [];
  /** Source objects on the current recursion path when aliases are disabled. */
  _active = new Set();

  /** Values include the explicitly authored rows. */
  allowedOrigins = ClassInfo.valuesOrigins;

  /**
   * Writes one operation's values, releasing its identity map even on failure.
   * @adapted YamlWriter::WriteObjectToString returns a values bag instead of YAML text.
   * @param {object} root Object to write.
   * @param {object} [options={}] skipDefaults defaults to true; allowedOrigins selects declared rows.
   * @returns {object|null} The independent values graph.
   */
  WriteObject(root, options = {})
  {
    if (options.allowedOrigins !== undefined && !Array.isArray(options.allowedOrigins)) throw new TypeError("allowedOrigins must be an array");
    if (options.persistOnly === false || options.roundTrip === true) throw new TypeError("GraphWriter writes native persisted members; legacy selection options require caller migration");
    this._skipDefaults = options.full !== true && options.skipDefaults !== false;
    this.allowedOrigins = options.allowedOrigins ?? ClassInfo.valuesOrigins;
    this._root = root;
    this._options = options;
    try
    {
      this._WriteIRoot__Reference(root, null);
      return this._output;
    }
    finally { this._Cleanup(); }
  }

  /**
   * Serializes at the format boundary; BigInt values use decimal text, read by their declared integer row.
   * @adapted JSON text replaces YamlWriter's libyaml output.
   * @param {object} root Object to write.
   * @param {object} [options={}] Writer options.
   * @returns {string} JSON text.
   */
  WriteObjectToString(root, options = {})
  {
    return JSON.stringify(this.WriteObject(root, options), (_key, value) => typeof value === "bigint" ? value.toString() : value);
  }

  /**
   * Writes UTF-8 through the existing stream contract.
   * @adapted One JSON buffer replaces libyaml's output callback.
   * @param {object} root Object to write.
   * @param {object} stream Sink with Write(bytes, size).
   * @returns {void}
   */
  WriteObjectToStream(root, stream)
  {
    const bytes = new TextEncoder().encode(this.WriteObjectToString(root));
    if (stream.Write(bytes, bytes.length) !== bytes.length) throw new Error("GraphWriter: short write");
  }

  /**
   * Appends an output value to the current mapping or sequence.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _AddEvent(value)
  {
    const frame = this._events.at(-1);
    if (!frame) this._output = value;
    else if (Array.isArray(frame.value)) frame.value.push(value);
    else
    {
      Object.defineProperty(frame.value, frame.key, { value, enumerable: true, writable: true, configurable: true });
      frame.key = null;
    }
    return value;
  }

  /**
   * Selects the next declared mapping key.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteMemberName(key) { this._events.at(-1).key = key; }

  /**
   * Writes the typed numeric value without YAML formatting.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteInt8(value) { this._AddEvent(value); }
  /**
   * Writes the typed numeric value without YAML formatting.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteInt16(value) { this._AddEvent(value); }
  /**
   * Writes the typed numeric value without YAML formatting.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteInt32(value) { this._AddEvent(value); }
  /**
   * Writes the typed numeric value without YAML formatting.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteUInt32(value) { this._AddEvent(value); }
  /**
   * Retains the exact integer; text serialization handles BigInt at its boundary.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteInt64(value) { this._AddEvent(value); }
  /**
   * Retains the exact integer; text serialization handles BigInt at its boundary.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteUInt64(value) { this._AddEvent(value); }
  /**
   * Retains the values-form float without decimal rounding: a number, or the text of a non-finite one.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteFloat(value) { this._AddEvent(value); }
  /**
   * Retains the values-form double without decimal rounding: a number, or the text of a non-finite one.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteDouble(value) { this._AddEvent(value); }
  /**
   * Retains a values string, including embedded NUL characters.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteChar(value) { this._AddEvent(value); }
  /**
   * Retains a values wide string or null.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteWChar(value) { this._AddEvent(value); }

  /**
   * Starts a values sequence in place of a YAML sequence event.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteVectorBegin(_size)
  {
    const value = this._AddEvent([]);
    this._events.push({ value, key: null });
  }

  /**
   * Ends the current values sequence.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteVectorEnd(_size) { this._events.pop(); }

  /**
   * Adds the values-form sequence the variable gave, which is already the caller's own array.
   * @adapted Values mappings and sequences replace YAML output events; the sequence carries its own length.
   * @param {Array<number|string>} values The elements, a non-finite one as its text.
   * @param {number} _numValues Carbon's count, which the sequence already has.
   * @returns {void}
   */
  _WriteFloatArray(values, _numValues) { this._AddEvent(values); }

  /**
   * Records a definition before its members, as YamlWriter::WriteIRoot (YamlWriter.cpp:322-345).
   * @adapted _type and ordinary mapping keys replace YAML type/scalar events.
   * @param {object} instance Source object.
   * @param {object|null} defaultInstance Embedded comparison defaults.
   * @returns {void}
   */
  _WriteIRoot__Reference(instance, defaultInstance)
  {
    if (instance === null) { this._AddEvent(null); return; }
    const info = getGraphObjectInfo(instance, this._types);
    const value = this._AddEvent({});
    if (this._options.forceTypeTags === true || this._options.typeTags === undefined ||
      (this._options.typeTags === true && (this._types.length === 0 || ClassInfo.getData(info.ctor).classId !== (typeof this._types[0] === "string" ? this._types[0] : ClassInfo.getData(this._types[0]).classId)))) value._type = info.classId;
    if (this._options.refs !== false) this._classEventMap.set(instance, value);
    if (this._active.has(instance)) throw new TypeError("GraphWriter: cycle requires references");
    this._active.add(instance);
    this._events.push({ value, key: null });
    const metadata = BeObjectMetadata.GetMetadata(instance);
    if (metadata !== null && this._options.metadata !== false)
    {
      const output = {};
      for (const key of Object.keys(metadata)) if (METADATA_KEYS.has(key)) output[key] = metadata[key];
      if (Object.keys(output).length)
      {
        this._WriteMemberName(BLUE_OBJECT_METADATA_KEY);
        this._AddEvent(output);
      }
    }
    this._WriteMembers(instance, defaultInstance);
    if (info.ctor.ownValues === true) Object.assign(value, instance.GetOwnValues());
    this._events.pop();
    this._active.delete(instance);
  }

  /**
   * Anchors the first definition when an alias is needed, including a cycle.
   * @adapted _id/_ref replace YamlWriter's mapping anchor and alias event (YamlWriter.cpp:349-382).
   * @param {object|null} instance Source object.
   * @returns {void}
   */
  _WriteIRoot__Pointer(instance)
  {
    if (instance === null) { this._AddEvent(null); return; }
    this._Lock(instance);
    try
    {
      if (this._options.copyOverride)
      {
        const value = this._options.copyOverride(instance);
        if (value !== undefined) { this._AddEvent(value); return; }
      }
      const written = this._classEventMap.get(instance);
      if (written)
      {
        if (instance === this._root) throw new TypeError("Reference to document root is unsupported");
        written._id ??= this._anchorNumber++;
        this._AddEvent({ _ref: written._id });
      }
      else this._WriteIRoot__Reference(instance, null);
    }
    finally { this._Unlock(instance); }
  }

  /**
   * Writes named structure fields using the owner's existing packed layout.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteStructureList(list, entry)
  {
    if (!Array.isArray(list))
    {
      const definition = list.GetStructureDefinition();
      const output = this._AddEvent({ structure: definition.map(member => [member.name, member.dataType, member.offset]), items: [] });
      for (let i = 0; i < list.GetSize(); i++)
      {
        const item = list.GetAt(i), record = {};
        output.items.push(record);
        this._events.push({ value: record, key: null });
        for (const member of definition)
        {
          this._WriteMemberName(member.name);
          this._WriteStructureMember(item[member.name], member.dataType);
        }
        this._events.pop();
      }
      return;
    }
    const fields = entry.structure.fields;
    const values = [];
    for (const item of list)
    {
      const record = {};
      for (const field of fields)
      {
        const stored = item[field.key];
        const value = field.index < 0 ? stored : stored[field.index];
        record[field.name] = field.variable.ConvertTo(this._format, field, value);
      }
      values.push(record);
    }
    this._AddEvent(values);
  }

  /**
   * Writes the layout's scalar widths and component counts (YamlWriter.cpp:442-635).
   * @adapted Named values records replace positional YAML items; existing format primitives emit each component.
   * @param {*} value Stored member, including half bits and arrays of Vector4 values.
   * @param {number} dataType BlueStructureDataType bits from the list's definition.
   * @returns {void}
   */
  _WriteStructureMember(value, dataType)
  {
    const T = BlueStructureDataType;
    const kind = dataType & T.DT_TYPE_MASK;
    const count = ((dataType & T.DT_SIZE_MASK) >> T.DT_SIZE_OFFSET) + 1;
    const unsigned = (dataType & T.DT_UNSIGNED_BIT) !== 0;
    // A float field is fetched in values form through its type's variable, as a member is.
    const float = BlueVariable.getBlueVariableFromVarType(VARTYPE.FLOAT), floats = BlueVariable.getBlueVariableFromVarType(VARTYPE.FLOATARRAY);
    if (count > 1) this._WriteVectorBegin(count);
    for (let i = 0; i < count; i++)
    {
      const component = count === 1 ? value : value[i];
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
        case T.DT_FLOAT32: this._WriteFloat(float.ConvertTo(this._format, null, component)); break;
        case T.DT_FLOAT16: this._WriteFloat(float.ConvertTo(this._format, null, BlueStructureList.blueFloat16To32(component))); break;
        case T.DT_SHAREDSTRING: this._WriteChar(component); break;
        case T.DT_FLOAT32x4: this._WriteFloatArray(floats.ConvertTo(this._format, null, component), 4); break;
        case T.DT_BOOL8: this._WriteInt8(component ? 1 : 0); break;
      }
    }
    if (count > 1) this._WriteVectorEnd(count);
  }

  /**
   * Writes custom persistence as elements of the owner's declared typed-array storage.
   * @adapted YamlWriter::WriteBinaryBlock uses base64; existing typed declarations define values element widths.
   * @param {object} persist ICustomPersist owner.
   * @param {string} propertyName Persisted member name.
   * @returns {void}
   */
  _WriteBinaryBlock(persist, propertyName)
  {
    const result = persist.GetWriteBufferAndSize(propertyName);
    const buffer = ArrayBuffer.isView(result) ? result : result?.buffer;
    const size = ArrayBuffer.isView(result) ? result.byteLength : result?.byteSize ?? 0;
    // Quirk (YamlWriter.cpp:159-162; Carbon known defect CE-200): empty buffers are omitted without release.
    if (!size) return;
    const entry = ClassInfo.exposeToBlue(persist.constructor).compiled.members.find(row => row.name === propertyName);
    const Type = entry.ctor;
    try
    {
      if (![Uint8Array, Uint16Array, Uint32Array].includes(Type)) throw new TypeError(`GraphWriter: declared binary element representation required for ${propertyName}`);
      if (size % Type.BYTES_PER_ELEMENT !== 0) throw new TypeError(`Incomplete binary element for ${propertyName}`);
      const elements = new Type(buffer.buffer, buffer.byteOffset, size / Type.BYTES_PER_ELEMENT); // alloc: data-sized view of owner storage.
      this._WriteMemberName(propertyName);
      this._AddEvent(Array.from(elements));
    }
    finally { persist.ReleaseWriteBuffer(buffer); }
  }

  /**
   * Writes null as null, then the native writer's dispatch, which fetches each plain value in values form.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   * @param {import("../../../global/blueexposure/VarEntry.js").VarEntry} entry The row.
   * @param {*} value Stored value.
   * @param {*} defaults Comparison storage for an embedded object.
   * @returns {boolean} False for a native unsupported type.
   */
  _WriteMember(entry, value, defaults)
  {
    if (value === null) { this._AddEvent(null); return true; }
    const types = this._types;
    this._types = entry.edgeType ?? [];
    try
    {
      if (value instanceof Set)
      {
        this._WriteVectorBegin(value.size);
        for (const item of value) this._WriteIRoot__Pointer(item);
        this._WriteVectorEnd(value.size);
        return true;
      }
      if (entry.type === VARTYPE.RAWSTRUCT) { this._WriteIRoot__Reference(value, defaults); return true; }
      return super._WriteMember(entry, value, defaults);
    }
    finally { this._types = types; }
  }

  /**
   * Writes a wrapped member as the value its storage holds, a flat sequence, as GraphReader reads it; any other
   * embedded member as the native writer does.
   * @adapted Values hold a wrapped member's storage form, never the wrapper's record (graph-plan, values rulings).
   * @param {object} value The embedded storage.
   * @param {?object} defaults Its comparison instance.
   * @param {import("../../../global/blueexposure/VarEntry.js").VarEntry} entry The row.
   * @returns {void}
   */
  _WriteEmbedded(value, defaults, entry)
  {
    if (entry.wrappedClass !== null) return this._WriteFloatArray(entry.variable.ConvertTo(this._format, entry, value), entry.length);
    super._WriteEmbedded(value, defaults, entry);
  }

  /**
   * Writes a values map as named entries rather than alternating YAML sequence items.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteValuesMap(value, item)
  {
    const output = this._AddEvent({});
    this._events.push({ value: output, key: null });
    for (const [key, child] of value instanceof Map ? value : Object.entries(value))
    {
      this._WriteMemberName(key);
      if (!this._WriteMember(item, child, null)) throw new TypeError(`GraphWriter: unsupported map value ${key}`);
    }
    this._events.pop();
  }

  /**
   * Writes dictionary names and references using the values mapping representation.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteDict(dict)
  {
    const value = this._AddEvent({});
    this._events.push({ value, key: null });
    if (dict instanceof Map)
    {
      for (const [key, child] of dict) { this._WriteMemberName(key); this._WriteIRoot__Pointer(child); }
    }
    else for (let i = 0; i < dict.GetLength(); i++)
    {
      const key = dict.GetKey(i);
      this._WriteMemberName(key);
      this._WriteIRoot__Pointer(dict.Subscript(key));
    }
    this._events.pop();
  }

  /**
   * Releases this operation's output and source identity bookkeeping.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _Cleanup()
  {
    this._events.length = 0;
    this._classEventMap.clear();
    this._active.clear();
    this._types = [];
    this._options = null;
    this._anchorNumber = 0;
    this._output = null;
    this._root = null;
  }
}

meta.define({ name: "GraphWriter", inherit: [ IRootWriter ] })(GraphWriter);
