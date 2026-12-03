// Source: blue/src/YamlWriter.h
// Source: blue/src/YamlWriter.cpp:322-382,442-635
import { IRootWriter } from "../../format/IRootWriter.js";
import { Base64 } from "../../format/Base64.js";
import { ClassInfo } from "../../../global/blueexposure/ClassInfo.js";
import { meta } from "../../../global/blueexposure/meta.js";
import { getGraphObjectInfo } from "../../../global/graph/graphClassInfo.js";
import { BeObjectMetadata } from "../../services/BlueObjectMetadata.js";
import { BLUE_OBJECT_METADATA_KEY } from "../../interfaces/IBlueObjectMetadata.js";
import { VARTYPE } from "../../../global/consts/blue.js";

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
   * IRootWriter's: the name of the variable's method that gives the values the primitives take. Each public door sets
   * it: `ConvertToValues` for a bag (`WriteObject`), `ConvertToJSON` for a Graph file (`WriteObjectToString`).
   *
   * @type {string}
   */
  _convertToName = "ConvertToValues";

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
   * Writes one operation's values, its members by `ConvertToValues`.
   * @adapted YamlWriter::WriteObjectToString returns a values bag instead of YAML text.
   * @param {object} root Object to write.
   * @param {object} [options={}] skipDefaults defaults to true; allowedOrigins selects declared rows.
   * @returns {object|null} The independent values graph.
   */
  WriteObject(root, options = {})
  {
    this._convertToName = "ConvertToValues";
    return this._WriteObject(root, options);
  }

  /**
   * Serializes at the format boundary, its members written by `ConvertToJSON`.
   * @adapted JSON text replaces YamlWriter's libyaml output.
   * @param {object} root Object to write.
   * @param {object} [options={}] Writer options.
   * @returns {string} JSON text.
   */
  WriteObjectToString(root, options = {})
  {
    this._convertToName = "ConvertToJSON";
    return GraphWriter.stringifyJSON(this._WriteObject(root, options));
  }

  /**
   * Writes one operation in the form `_convertToName` names, which each public door sets, releasing its identity map
   * even on failure.
   * @adapted YamlWriter::WriteObjectToString returns a decoded bag instead of YAML text.
   * @param {object} root Object to write.
   * @param {object} options skipDefaults defaults to true; allowedOrigins selects declared rows.
   * @returns {object|null} The independent graph.
   */
  _WriteObject(root, options)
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
   * The one `JSON.stringify` of Graph files: a bigint is written as its decimal text, which its declared integer row
   * reads back.
   *
   * Ours: Carbon's YamlWriter writes YAML (YamlWriter.cpp).
   *
   * @param {*} value The JSON-form value.
   * @returns {string} JSON text.
   */
  static stringifyJSON(value)
  {
    return JSON.stringify(value, (_key, item) => typeof item === "bigint" ? item.toString() : item);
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
   * Retains the float without decimal rounding: a number, or in JSON the text of a non-finite one.
   * @adapted Values mappings and sequences replace YAML output events; native member selection remains inherited.
   */
  _WriteFloat(value) { this._AddEvent(value); }
  /**
   * Retains the double without decimal rounding: a number, or in JSON the text of a non-finite one.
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
   * Adds the sequence the variable gave, which is already the caller's own array.
   * @adapted Values mappings and sequences replace YAML output events; the sequence carries its own length.
   * @param {Array<number|string>} values The elements, in JSON a non-finite one as its text.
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
   * Writes each record as a bag of every layout field by name, each value in its row's values form.
   * @adapted Values hold the records as an array of bags by field name, where Red writes the structure definition and
   *   positional items (YamlWriter.cpp:440-639); every field of the layout goes with each record.
   * @param {import("../../exposure/BlueStructureList.js").BlueStructureList} list The structure list.
   * @returns {void}
   */
  _WriteStructureList(list)
  {
    const { fields } = list.GetItemLayout();
    const values = [];
    for (let i = 0; i < list.GetSize(); i++)
    {
      const item = list.GetAt(i), record = {};
      for (const field of fields)
      {
        const stored = item[field.key];
        const value = field.index < 0 ? stored : stored[field.index];
        record[field.name] = field.variable[this._convertToName](field, value);
      }
      values.push(record);
    }
    this._AddEvent(values);
  }

  /**
   * Writes custom persistence as the base64 string Red writes (YamlWriter.cpp:154-183).
   * @adapted Takes the owner's returned Uint8Array in place of C++ output pointers.
   * @param {object} persist ICustomPersist owner.
   * @param {string} propertyName Persisted member name.
   * @returns {void}
   */
  _WriteBinaryBlock(persist, propertyName)
  {
    const buffer = persist.GetWriteBufferAndSize(propertyName);
    const size = buffer.byteLength;
    // Bug (YamlWriter.cpp:157-162; Carbon known defect CE-200): an empty buffer is skipped and never released.
    if (size === 0) return;
    this._WriteMemberName(propertyName);

    // Fixes CE-199: Carbon's YamlWriter.cpp:167 / Base64.cpp:39 bug emits a key without a value for a one-byte block.
    if (size === 1)
    {
      persist.ReleaseWriteBuffer(buffer);
      throw new Error("GraphWriter: Carbon's one-byte binary block produces a member without a value.");
    }
    this._AddEvent(Base64.ToBase64(buffer));

    persist.ReleaseWriteBuffer(buffer);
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
   * @adapted The writer emits a wrapped member's flat storage sequence so the reader can refill its existing storage.
   * @param {object} value The embedded storage.
   * @param {?object} defaults Its comparison instance.
   * @param {import("../../../global/blueexposure/VarEntry.js").VarEntry} entry The row.
   * @returns {void}
   */
  _WriteEmbedded(value, defaults, entry)
  {
    if (entry.wrappedClass !== null) return this._WriteFloatArray(entry.variable[this._convertToName](entry, value), entry.length);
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
