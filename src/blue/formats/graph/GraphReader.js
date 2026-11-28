// Source: blue/src/YamlReader.h
// Source: blue/src/YamlReader.cpp:951-1120,1342-1425,1459-1680
import { IRootReaderBase } from "../../format/IRootReaderBase.js";
import { IRootReaderException } from "../../format/IRootReaderException.js";
import { InvalidAttributeException } from "../../format/InvalidAttributeException.js";
import { ClassInfo } from "../../../global/blueexposure/ClassInfo.js";
import { getClassRegistration } from "../../../global/blueexposure/registry.js";
import { getGraphClassInfo, readGraphMember } from "../../../global/graph/graphClassInfo.js";
import { isPlainObject, memberFacts } from "../../../global/blueexposure/type.js";
import { meta } from "../../../global/blueexposure/meta.js";
import { VARTYPE, BLUELISTEVENT, EDITFLAGS, BlueStructureDataType, BLUE_FORMAT } from "../../../global/consts/blue.js";
import { GRAPH_RESERVED_KEYS, GraphMemberFlags } from "../../../global/blueexposure/graphTraits.js";
import { BeObjectMetadata } from "../../services/BlueObjectMetadata.js";
import { BLUE_OBJECT_METADATA_KEY } from "../../interfaces/IBlueObjectMetadata.js";
import { BlueStructureDefinition } from "../../../global/blueexposure/BlueStructureDefinition.js";
import { BlueStructureList } from "../../exposure/BlueStructureList.js";
import * as CcpLog from "../../../global/logging/ccpLog.js";

/** The table of a values reader: the shared one, with the embedded-object handler replaced. */
const HANDLERS = IRootReaderBase.propertyHandlers.slice();

/**
 * Creates objects from declared values, retaining Red's recursive member dispatch.
 * Modelled on: YamlReader (blue/src/YamlReader.h:32-182).
 * @adapted Values replace parser events; input forward definitions are read recursively at their first reference; active recursive aliases are refused.
 */
export class GraphReader extends IRootReaderBase
{
  /** Values explicitly include authored rows. */
  allowedOrigins = ClassInfo.valuesOrigins;
  /** @override */
  _propertyHandlers = HANDLERS;
  /**
   * IRootReaderBase's: the Read functions return the values-form source, which the member's variable converts and
   * stores.
   *
   * @type {number}
   */
  _format = BLUE_FORMAT.VALUES;
  /** Current member's input, replacing the current YAML event. */
  _currentSource = null;
  /** Operation-local IDs, including caller-supplied external references. */
  _anchorClassMap = new Map();
  /** Indexed definitions, keyed only by their authored IDs. */
  _definitions = new Map();
  /** Input mappings and their allocation/read state; never a live-object dependency graph. */
  _records = new WeakMap();
  /** Initialize switch, independent of individual notification interfaces. */
  _doInitialize = true;
  /** Explicitly suppresses callbacks when requested by the caller. */
  _skipEvents = false;
  /** Per-read declared member tables; discarded when options or declarations may change. */
  _tables = new Map();
  /** Optional allocation observer, called before any supplied member is written. */
  _onCreated = null;
  /** Document root ID; aliases back to the document root are unsupported. */
  _rootId = undefined;

  /**
   * Creates a values graph and resolves its operation-local identities.
   * @adapted YamlReader::ReadFromStream receives an already decoded bag; no live-object discovery pass follows.
   * @param {object} source Values bag.
   * @param {Function|string|null} [Declared=null] Root type when _type is omitted.
   * @param {object} [options={}] initialize, skipEvents, allowedOrigins and idMap.
   * @returns {object|null} Constructed root.
   */
  CreateObject(source, Declared = null, options = {})
  {
    if (options.valuesMode === true || options.importContext !== undefined) throw new TypeError("GraphReader constructs objects; legacy import/values-only options require caller migration");
    if (options.allowedOrigins !== undefined && !Array.isArray(options.allowedOrigins)) throw new TypeError("allowedOrigins must be an array");
    this.allowedOrigins = options.allowedOrigins ?? ClassInfo.valuesOrigins;
    this._doInitialize = options.initialize !== false && options.skipInitialize !== true;
    this._skipEvents = options.skipEvents === true;
    this._onCreated = options.onCreated ?? null;
    this._rootId = source?._id;
    this._tables.clear();
    this._loggedNonFinite = false;
    this._anchorClassMap = options.idMap ?? new Map();
    try
    {
      this._IndexInput(source, Declared);
      this._currentSource = source;
      return this._ReadIRootClassInternal(Declared);
    }
    finally
    {
      this._currentSource = null;
      this._rootId = undefined;
      this._anchorClassMap = new Map();
      this._definitions.clear();
      this._records = new WeakMap();
      this._tables.clear();
      this._onCreated = null;
    }
  }

  /**
   * Parses JSON only at the format boundary.
   * @adapted JSON parsing replaces YAML event parsing.
   * @param {string} text JSON text.
   * @param {Function|string|null} [Declared=null] Optional root type.
   * @param {object} [options={}] Creation options.
   * @returns {object|null} Constructed root.
   */
  CreateObjectFromString(text, Declared = null, options = {})
  {
    return this.CreateObject(JSON.parse(text), Declared, options);
  }

  /**
   * Indexes only declared input object paths, so a forward alias can read its definition recursively.
   * @adapted A bag's key order need not match declaration order. No live object is traversed here.
   * @param {object|null} source Input mapping.
   * @param {Function|string|null} Declared Declared class when _type is absent.
   * @param {object|null} [owner=null] Input record owning embedded storage.
   * @param {object|null} [entry=null] Its embedded member row.
   * @returns {object|null} Input record, or null for null/borrowed/alias data.
   */
  _IndexInput(source, Declared, owner = null, entry = null)
  {
    if (!isPlainObject(source) || source._ref !== undefined) return null;
    const indexed = this._records.get(source);
    if (indexed !== undefined) return indexed;
    const name = source._type ?? (Declared === null ? null : getGraphClassInfo(Declared).classId);
    const registration = getClassRegistration(name);
    if (registration === null) throw new IRootReaderException(`Unknown values class: ${name}`);
    const record = { source, registration, owner, entry, instance: null, state: 0 };
    this._records.set(source, record);
    if (source._id !== undefined)
    {
      if (this._definitions.has(source._id) || this._anchorClassMap.has(source._id)) throw new IRootReaderException(`Duplicate _id: ${source._id}`);
      this._definitions.set(source._id, record);
    }
    const info = getGraphClassInfo(name);
    for (const member of this._GetMembers(info).members)
      if (Object.hasOwn(source, member.name)) this._IndexMember(source[member.name], member, record);
    return record;
  }

  /**
   * Indexes typed object/container inputs; raw values and packed scalar fields are not object definitions.
   * @adapted Values bags replace YAML input events while native storage dispatch remains inherited.
   */
  _IndexMember(source, entry, owner)
  {
    if (source === null) return;
    if (entry.type === VARTYPE.VALUES || entry.type === VARTYPE.STD_VECTOR)
    {
      if (Array.isArray(source)) for (const child of source) this._IndexMember(child, entry.item, null);
      return;
    }
    if (entry.type === VARTYPE.VALUESMAP)
    {
      if (isPlainObject(source)) for (const name of Object.keys(source)) this._IndexMember(source[name], entry.item, null);
      return;
    }
    if (entry.edgeKind === null || entry.structClass !== null || entry.iid === "IBlueStructureList") return;
    const Declared = entry.edgeType.length ? entry.edgeType[0] : null;
    if (entry.type === VARTYPE.IROOT && entry.collection === null && Declared !== null
      && getGraphClassInfo(Declared).compiled.interfaces.has("IBlueStructureList")) return;
    if (entry.collection !== null)
    {
      if (entry.collection === "map")
      {
        if (isPlainObject(source)) for (const name of Object.keys(source)) this._IndexInput(source[name], Declared);
      }
      else if (Array.isArray(source)) for (const child of source) this._IndexInput(child, Declared);
      return;
    }
    this._IndexInput(source, Declared, entry.edgeKind === "embed" ? owner : null, entry);
  }

  /**
   * Allocates a definition, retaining its constructor-owned embedded identity even for a forward alias.
   * @adapted Values bags replace YAML input events while native storage dispatch remains inherited.
   */
  _Allocate(record)
  {
    if (record.instance !== null) return record.instance;
    if (record.owner !== null)
    {
      record.instance = readGraphMember(this._Allocate(record.owner), record.entry);
      if (record.instance === null) throw new IRootReaderException(`Embedded ${record.entry.name} has no existing storage`);
      if (ClassInfo.exposeToBlue(record.instance.constructor).classId !== getGraphClassInfo(record.source._type ?? record.entry.edgeType[0]).classId)
        throw new IRootReaderException(`Incorrect embedded type: ${record.entry.name}`);
    }
    else
    {
      record.instance = record.registration.createFn();
      if (record.instance === null) throw new IRootReaderException("Factory refused values class");
      if (this._onCreated !== null) this._onCreated(record.instance);
    }
    return record.instance;
  }

  /**
   * Reads an input definition recursively once, as YamlReader::ReadIRootClassInternal.
   * @adapted First-reference lookup may reach a later input definition; active recursive aliases remain unsupported.
   * @param {Function|string|null} Declared Root type when _type is absent.
   * @returns {object|null} Completed instance.
   */
  _ReadIRootClassInternal(Declared)
  {
    const source = this._currentSource;
    if (source === null) return null;
    if (!isPlainObject(source)) throw new IRootReaderException("Expected a values object");
    if (source._ref !== undefined) throw new IRootReaderException("Cannot construct a definition from _ref");
    const record = this._records.get(source) ?? this._IndexInput(source, Declared);
    return this._ReadRecord(record);
  }

  /**
   * Finishes native members and Initialize before publishing an anchor or returning an alias target.
   * @adapted Values bags replace YAML input events while native storage dispatch remains inherited.
   */
  _ReadRecord(record)
  {
    if (record.state === 2) return record.instance;
    if (record.state === 1) throw new IRootReaderException("Reference to an active definition is unsupported");
    const instance = this._Allocate(record), previous = this._currentSource;
    record.state = 1;
    try
    {
      this._currentSource = record.source;
      this._ReadMembers(instance, record.source);
      const info = ClassInfo.exposeToBlue(instance.constructor);
      if (this._doInitialize && info.compiled.interfaces.has("IInitialize")) instance.Initialize();
      if (record.source._id !== undefined) this._anchorClassMap.set(record.source._id, instance);
      record.state = 2;
      return instance;
    }
    finally { this._currentSource = previous; }
  }

  /**
   * Reads supplied keys in declaration order, never comparing old/default values. A key that names no member is
   * skipped with Red's warning (YamlReader.cpp:1365-1377): HandleAttribute throws InvalidAttributeException for it.
   * @adapted Declared-order values replace YamlReader's serialized event order; each callback follows its supplied write.
   * @param {object} instance Destination.
   * @param {object} source Supplied values.
   * @returns {void}
   */
  _ReadMembers(instance, source)
  {
    const info = ClassInfo.exposeToBlue(instance.constructor);
    const table = this._GetMembers(info);
    const entries = table.byName;
    const ownValues = instance.constructor.ownValues === true;
    for (const name of Object.keys(source))
    {
      if (GRAPH_RESERVED_KEYS.has(name) || name === BLUE_OBJECT_METADATA_KEY || entries.has(name) || ownValues) continue;
      try { this.HandleAttribute(name, instance, info, null); }
      catch (error)
      {
        if (!(error instanceof InvalidAttributeException)) throw error;
        CcpLog.CCP_LOGWARN("%s", `Error handling attribute '${name}' - skipping it`);
      }
    }
    const metadata = source[BLUE_OBJECT_METADATA_KEY];
    if (metadata !== undefined)
    {
      if (!isPlainObject(metadata)) throw new IRootReaderException("Expected a metadata dictionary");
      for (const name of Object.keys(metadata))
      {
        if (typeof metadata[name] !== "string") throw new IRootReaderException("Expected strings in metadata");
        BeObjectMetadata.Set(instance, name, metadata[name]);
      }
    }
    const notify = !info.compiled.interfaces.has("IInitialize") && info.compiled.interfaces.has("INotify");
    for (const entry of table.members)
    {
      if (entries.get(entry.name) !== entry || !Object.hasOwn(source, entry.name)) continue;
      this._currentSource = source[entry.name];
      this.HandleAttribute(entry.name, instance, info, !this._skipEvents && notify ? instance : null);
    }
    if (ownValues) instance.SetOwnValues(source);
    this._currentSource = source;
  }

  /**
   * Resolves declaration order, selected origins and persisted rows once per class per read.
   * @adapted Values bags replace YAML input events while native storage dispatch remains inherited.
   */
  _GetMembers(info)
  {
    let table = this._tables.get(info);
    if (table) return table;
    table = { members: [], byName: new Map() };
    for (const entry of info.compiled.members)
    {
      if (!this.allowedOrigins.includes(entry.origin ?? ClassInfo.Origin.CJS)) continue;
      if (table.byName.has(entry.name) || (entry.flags & GraphMemberFlags.RUNTIMEONLY) !== 0) continue;
      if ((entry.flags & EDITFLAGS.PERSIST) === 0) continue;
      table.members.push(entry);
      table.byName.set(entry.name, entry);
    }
    this._tables.set(info, table);
    return table;
  }

  /**
   * Uses the shared variable conversion for leaves and native handlers for object storage.
   * @adapted Values bags replace YAML input events while native storage dispatch remains inherited.
   */
  _ReadEntry(holder, key, entry)
  {
    if (entry.type === VARTYPE.BINARYBLOCK)
    {
      this.ReadBinaryBlock(holder, entry.name);
      return;
    }
    if (entry.type === VARTYPE.VALUES || entry.type === VARTYPE.VALUESMAP || entry.type === VARTYPE.STD_VECTOR)
    {
      this.ReadVariable(holder, key, entry);
      return;
    }
    if (entry.type === VARTYPE.RAWSTRUCT)
    {
      this.ReadIRoot(holder[key]);
      return;
    }
    if (entry.edgeKind === "embed" && entry.collection === null && holder[key] == null && entry.edgeType.length !== 0)
    {
      // Values vector items have no constructor-owned slot until the reader allocates it, of the declared class; an
      // embedded member has no QueryInterface in Carbon (HandlePropertyIRoot, IRootReader.cpp:160-187).
      holder[key] = this._ReadIRootClassInternal(entry.edgeType[0]);
      return;
    }
    this._propertyHandlers[entry.type].call(this, holder, key, entry);
  }

  /**
   * Selects the same declared row used to order this values document.
   * @adapted Values bags replace YAML input events while native storage dispatch remains inherited.
   */
  FindEntry(name, info) { return this._GetMembers(info).byName.get(name) ?? null; }

  /**
   * @adapted Values bags replace YAML scalar parsing; the variable converts (`_Assign`).
   * @param {object} entry Declared row.
   * @returns {*} The values-form source.
   */
  ReadValue__Int64(entry) { return this._currentSource; }
  /**
   * @adapted Values bags replace YAML scalar parsing; the variable converts (`_Assign`).
   * @param {object} entry Declared row.
   * @returns {*} The values-form source.
   */
  ReadValue__UInt64(entry) { return this._currentSource; }
  /**
   * @adapted Values bags replace YAML scalar parsing; the variable converts (`_Assign`).
   * @param {object} entry Declared row.
   * @returns {*} The values-form source.
   */
  ReadValue__Int32(entry) { return this._currentSource; }
  /**
   * @adapted Values bags replace YAML scalar parsing; the variable converts (`_Assign`).
   * @param {object} entry Declared row.
   * @returns {*} The values-form source.
   */
  ReadValue__UInt32(entry) { return this._currentSource; }
  /**
   * @adapted Values bags replace YAML scalar parsing; the variable converts (`_Assign`).
   * @param {object} entry Declared row.
   * @returns {*} The values-form source.
   */
  ReadValue__Int16(entry) { return this._currentSource; }
  /**
   * @adapted Values bags replace YAML scalar parsing; the variable converts (`_Assign`).
   * @param {object} entry Declared row.
   * @returns {*} The values-form source.
   */
  ReadValue__UInt16(entry) { return this._currentSource; }
  /**
   * @adapted Values bags replace YAML scalar parsing; the variable converts (`_Assign`).
   * @param {object} entry Declared row.
   * @returns {*} The values-form source.
   */
  ReadValue__Int8(entry) { return this._currentSource; }
  /**
   * @adapted Values bags replace YAML scalar parsing; the variable converts (`_Assign`).
   * @param {object} entry Declared row.
   * @returns {*} The values-form source.
   */
  ReadValue__UInt8(entry) { return this._currentSource; }
  /**
   * @adapted Values bags replace YAML scalar parsing; the variable converts (`_Assign`).
   * @param {object} entry Declared row.
   * @returns {*} The values-form source.
   */
  ReadValue__Float(entry) { return this._currentSource; }
  /**
   * @adapted Values bags replace YAML scalar parsing; the variable converts (`_Assign`).
   * @param {object} entry Declared row.
   * @returns {*} The values-form source.
   */
  ReadValue__Double(entry) { return this._currentSource; }
  /**
   * @adapted Values bags replace YAML scalar parsing; the variable converts (`_Assign`).
   * @param {object} entry Declared row.
   * @returns {*} The values-form source.
   */
  ReadValue__Bool(entry) { return this._currentSource; }

  /**
   * @adapted Values strings replace YAML scalar events; the variable converts (`_Assign`).
   * @param {object} entry Declared row.
   * @returns {*} The values-form source.
   */
  ReadString(entry) { return this._currentSource; }
  /**
   * @adapted JavaScript represents wide strings as ordinary strings; the variable converts (`_Assign`).
   * @param {object} entry Declared row.
   * @returns {*} The values-form source.
   */
  ReadWString(entry) { return this._currentSource; }

  /**
   * The current member's float sequence, checked against its count; the member's variable converts it and fills
   * the member's storage in place (`_Assign`).
   * @adapted Values bags replace YAML input events while native storage dispatch remains inherited.
   * @param {ArrayLike<number>} values The member's current storage.
   * @param {number} count The member's count.
   * @param {object} entry Declared row.
   * @returns {ArrayLike<number|string>} The values-form source.
   */
  ReadFloatArray(values, count, entry)
  {
    const source = this._currentSource;
    if ((!Array.isArray(source) && !ArrayBuffer.isView(source)) || source.length !== count) throw new IRootReaderException(`Expected ${count} float elements`);
    return source;
  }

  /**
   * Reads a member stored inside its owner, as Red does, except a wrapped member: its Values form is its storage's
   * flat float array, which fills the storage in place.
   * @adapted Values hold a wrapped member as its storage, not as the wrapper's embedded record.
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @returns {void}
   */
  HandlePropertyIRoot(holder, key, entry)
  {
    if (entry.wrappedClass !== null) this.HandlePropertyFloatArray(holder, key, entry);
    else super.HandlePropertyIRoot(holder, key, entry);
  }

  /**
   * Reads custom persistence from elements of the owner's declared typed-array storage.
   * @adapted YamlReader::ReadBinaryBlock uses base64 bytes; values use the existing declaration's element type.
   * @param {object} owner ICustomPersist owner.
   * @param {string} propertyName Binary member name.
   * @returns {void}
   */
  ReadBinaryBlock(owner, propertyName)
  {
    const entry = this.FindEntry(propertyName, ClassInfo.exposeToBlue(owner.constructor));
    const source = this._currentSource, Type = entry.ctor;
    if (![Uint8Array, Uint16Array, Uint32Array].includes(Type) || (!Array.isArray(source) && !ArrayBuffer.isView(source)))
      throw new IRootReaderException(`GraphReader: declared binary element representation required for ${entry.name}`);
    const max = 2 ** (Type.BYTES_PER_ELEMENT * 8) - 1;
    for (let i = 0; i < source.length; i++)
      if (!Number.isInteger(source[i]) || source[i] < 0 || source[i] > max)
        throw new IRootReaderException(`Invalid binary element for ${entry.name}`);
    const size = source.length * Type.BYTES_PER_ELEMENT;
    const buffer = owner.AllocateReadBuffer(entry.name, size);
    const target = new Type(buffer.buffer, buffer.byteOffset, source.length); // alloc: view over owner-allocated, data-sized storage.
    target.set(source);
    owner.SetBufferAndSize(entry.name, buffer, size);
  }

  /**
   * Reads null, a definition, a borrowed object or an operation-local alias. A member's handler checks it
   * (IRootReaderBase.IsAccepted, IRootReader.cpp:190-238); a list, dict or set item is checked where it is added, and
   * dropped and logged when refused, as BlueList_Impl::Append drops it (BlueListUtil.h:592-602).
   * @adapted A forward input alias recursively reads its definition before returning, instead of waiting for a final fixup pass.
   * @param {object} holder Destination holder.
   * @param {string|number} key Destination slot.
   * @param {object} entry Declared member/item row.
   * @returns {object|null} Read object or null.
   */
  ReadIRootClass(holder, key, entry)
  {
    const source = this._currentSource;
    if (source === null) return null;
    let object;
    if (!isPlainObject(source))
    {
      if (typeof source !== "object" || Array.isArray(source) || ArrayBuffer.isView(source))
        throw new IRootReaderException("Expected a values object");
      object = source;
    }
    else if (source._ref !== undefined)
    {
      if (source._ref === this._rootId) throw new IRootReaderException("Reference to document root is unsupported");
      const record = this._definitions.get(source._ref);
      if (!this._anchorClassMap.has(source._ref) && record === undefined) throw new IRootReaderException(`Unresolved _ref: ${source._ref}`);
      object = this._anchorClassMap.has(source._ref) ? this._anchorClassMap.get(source._ref) : this._ReadRecord(record);
    }
    else
    {
      const types = entry.edgeType;
      object = this._ReadIRootClassInternal(types?.length ? types[0] : null);
    }
    return object;
  }

  /**
   * Fills constructor-owned storage, including an actual structure-list interface, without replacing its identity.
   * @adapted Values bags replace YAML input events while native storage dispatch remains inherited.
   */
  ReadIRoot(instance)
  {
    const source = this._currentSource;
    if (!isPlainObject(source) || source._ref !== undefined) throw new IRootReaderException("Expected embedded definition, not an alias");
    const info = ClassInfo.exposeToBlue(instance.constructor);
    if (info.compiled.interfaces.has("IBlueStructureList"))
    {
      this._ReadStructureList(instance);
      return;
    }
    if (source._type !== undefined && source._type !== info.classId)
      throw new IRootReaderException(`Expected embedded ${info.classId}, got ${source._type}`);
    const record = this._records.get(source) ?? this._IndexInput(source, info.classId);
    if (record.instance !== null && record.instance !== instance) throw new IRootReaderException("Embedded definition identity mismatch");
    record.instance = instance;
    this._ReadRecord(record);
  }

  /**
   * Populates an IList with its notifications suspended, as YamlReader::ReadList.
   * @adapted Values bags replace YAML input events while native storage dispatch remains inherited.
   */
  ReadList(list, entry)
  {
    const source = this._currentSource;
    list.Remove(-1);
    if (!Array.isArray(source)) throw new IRootReaderException("Expected a list");
    const info = {};
    list.GetInfo(info);
    list.SetNotify(null);
    try
    {
      for (const value of source)
      {
        this._currentSource = value;
        const object = this.ReadIRootClass(null, null, entry.item ?? entry);
        if (object !== null) list.Insert(-1, object);
      }
    }
    finally { this._currentSource = source; }
    list.SetNotify(info.notify);
    if (!this._skipEvents && info.notify !== null) info.notify.OnListModified(BLUELISTEVENT.BELIST_LOADFINISHED, 0, 0, null, list);
  }

  /**
   * Plain-array adaptation of Red's ordered list population.
   * @adapted Values bags replace YAML input events while native storage dispatch remains inherited. An item is checked
   *   as BlueList_Impl::Append checks it (IsAccepted; BlueListUtil.h:592-602): a refused item is dropped and logged.
   */
  ReadArray(holder, key, entry)
  {
    const source = this._currentSource;
    if (!Array.isArray(source)) throw new IRootReaderException("Expected a list");
    const list = holder[key] ?? [];
    list.length = 0;
    const item = entry.item ?? entry;
    for (let i = 0; i < source.length; i++)
    {
      this._currentSource = source[i];
      const value = this.ReadIRootClass(list, list.length, item);
      if (value !== null && !this.IsAccepted(value, item)) CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "Incorrect type: %s item dropped", entry.name);
      else if (value !== null || entry.keepsNulls) list.push(value);
    }
    holder[key] = list;
    this._currentSource = source;
  }

  /**
   * Values dictionaries use named entries while retaining the declared object type.
   * @adapted Values bags replace YAML input events while native storage dispatch remains inherited. An item is checked
   *   as BlueList_Impl::Append checks a list's (IsAccepted; BlueListUtil.h:592-602): a refused item is dropped and logged.
   */
  ReadDict(holder, key, entry)
  {
    const source = this._currentSource;
    if (!isPlainObject(source)) throw new IRootReaderException("Expected a dictionary");
    const dict = holder[key];
    for (const name of Object.keys(source))
    {
      this._currentSource = source[name];
      const item = entry.item ?? entry;
      const value = this.ReadIRootClass(dict, name, item);
      if (value === null) continue;
      if (this.IsAccepted(value, item)) dict.set(name, value);
      else CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "Incorrect type: %s item '%s' dropped", entry.name, name);
    }
    this._currentSource = source;
    if (entry.isProperty) holder[key] = dict;
  }

  /**
   * Reads named packed-record fields in their existing layout order.
   * @adapted Values bags replace YAML input events while native storage dispatch remains inherited.
   */
  ReadStructureList(holder, key, entry)
  {
    const source = this._currentSource;
    if (entry.structure === null)
    {
      const list = holder[key];
      this._ReadStructureList(list);
      if (entry.isProperty) holder[key] = list;
      return;
    }
    if (!Array.isArray(source)) throw new IRootReaderException("Expected structure records");
    const layout = entry.structure;
    const list = holder[key] ?? [];
    for (const values of source)
    {
      if (!isPlainObject(values)) throw new IRootReaderException("Expected a structure record");
      for (const name of Object.keys(values))
        if (name !== "_type" && !layout.fields.some(field => field.name === name))
          throw new IRootReaderException(`Unknown structure member: ${name}`);
      const item = new layout.Item();
      for (const field of layout.fields)
      {
        if (!Object.hasOwn(values, field.name)) continue;
        this._currentSource = values[field.name];
        const holder = field.index < 0 ? item : item[field.key], key = field.index < 0 ? field.key : field.index;
        this._propertyHandlers[field.type].call(this, holder, key, field);
      }
      list.push(item);
    }
    holder[key] = list;
    this._currentSource = source;
  }

  /**
   * Appends to the actual list, preserving Red's definition check and observer scope (YamlReader.cpp:1459-1617).
   * @adapted The structure/items mapping contains named records instead of YAML positional rows.
   * @param {IBlueStructureList} list Constructor-owned list supplying its runtime layout.
   * @returns {void}
   */
  _ReadStructureList(list)
  {
    const source = this._currentSource;
    if (!isPlainObject(source) || !Array.isArray(source.structure) || !Array.isArray(source.items))
      throw new IRootReaderException("Expected structure and items");
    const wire = source.structure.map(member =>
    {
      if (!Array.isArray(member) || member.length !== 3 || typeof member[0] !== "string"
        || !Number.isInteger(member[1]) || !Number.isInteger(member[2]))
        throw new IRootReaderException("Invalid structure definition");
      return BlueStructureDefinition.create__AllFields(member[0], member[1], member[2]);
    });
    const definition = list.GetStructureDefinition();
    const matches = wire.length === definition.length && wire.every((member, index) =>
    {
      const native = definition[index];
      return member.name === native.name && member.dataType === native.dataType && member.offset === native.offset;
    });
    if (!matches) CcpLog.CCP_LOGWARN("Structure list definition in values does not match run-time definition. Skipping structure list.");
    const notify = matches ? list.SetNotify(null) : null;
    try
    {
      for (const values of source.items)
      {
        const item = this._ReadStructureListItem(wire, values);
        if (matches) list.Append(item);
      }
    }
    finally
    {
      if (matches) list.SetNotify(notify);
      this._currentSource = source;
    }
  }

  /**
   * Reads a layout-owned record (YamlReader.cpp:1619-1680; YamlReader.h:153-176).
   * @adapted Named values replace YAML events; type codes select existing variable/member handlers.
   * BlueStructureList keeps scalar groups as arrays and half values as native half bits.
   * @param {BlueStructureDefinition[]} definition Input layout, also used when skipping a mismatched list.
   * @param {object} values Named input record.
   * @returns {object} Stored record, ready for the native Append operation.
   */
  _ReadStructureListItem(definition, values)
  {
    if (!isPlainObject(values)) throw new IRootReaderException("Expected a structure record");
    for (const name of Object.keys(values))
      if (!definition.some(member => member.name === name)) throw new IRootReaderException(`Unknown structure member: ${name}`);
    const item = {}, T = BlueStructureDataType;
    for (const member of definition)
    {
      const kind = member.dataType & T.DT_TYPE_MASK;
      const count = ((member.dataType & T.DT_SIZE_MASK) >> T.DT_SIZE_OFFSET) + 1;
      const unsigned = (member.dataType & T.DT_UNSIGNED_BIT) !== 0;
      let type;
      switch (kind)
      {
        case T.DT_INT8: type = unsigned ? "uint8" : "int8"; break;
        case T.DT_INT16: type = unsigned ? "uint16" : "int16"; break;
        case T.DT_INT32: type = unsigned ? "uint32" : "int32"; break;
        case T.DT_FLOAT16:
        case T.DT_FLOAT32:
        case T.DT_FLOAT32x4: type = "float32"; break;
        case T.DT_SHAREDSTRING: type = "string"; break;
        case T.DT_BOOL8: type = "boolean"; break;
      }
      const field = memberFacts(type, member.name);
      field.name = member.name;
      const source = values[member.name];
      if (count > 1 && (!Array.isArray(source) || source.length !== count))
        throw new IRootReaderException(`Expected ${count} structure components: ${member.name}`);
      const components = new Array(count);
      for (let i = 0; i < count; i++)
      {
        this._currentSource = count === 1 ? source : source[i];
        if (kind === T.DT_FLOAT16)
        {
          // The variable stores the float; the list holds its half bits.
          this._Assign(field, components, i, this.ReadValue__Float(field));
          components[i] = BlueStructureList.blueFloat32To16(components[i]);
        }
        else if (kind === T.DT_FLOAT32x4)
        {
          const vector = this._currentSource;
          if (!Array.isArray(vector) || vector.length !== 4) throw new IRootReaderException(`Expected 4 structure vector components: ${member.name}`);
          components[i] = new Array(4);
          for (let j = 0; j < 4; j++)
          {
            this._currentSource = vector[j];
            this._propertyHandlers[field.type].call(this, components[i], j, field);
          }
        }
        else this._propertyHandlers[field.type].call(this, components, i, field);
      }
      item[member.name] = count === 1 ? components[0] : components;
    }
    return item;
  }

  /**
   * Writes the existing variable representation without comparisons or change records.
   * @adapted Values bags replace YAML input events while native storage dispatch remains inherited.
   */
  ReadVariable(holder, key, entry)
  {
    if (entry.type === VARTYPE.VALUESMAP)
    {
      const source = this._currentSource;
      if (!isPlainObject(source)) throw new IRootReaderException(`Expected a values map: ${entry.name}`);
      const map = holder[key] ?? new Map(), names = Object.keys(source);
      const values = new Array(names.length); // alloc: owned result staging, as the values list's.
      map.clear();
      for (let i = 0; i < names.length; i++)
      {
        this._currentSource = source[names[i]];
        this._ReadEntry(values, i, entry.item);
        map.set(names[i], values[i]);
      }
      holder[key] = map;
      this._currentSource = source;
      return;
    }
    if (entry.type === VARTYPE.VALUES || entry.type === VARTYPE.STD_VECTOR)
    {
      const source = this._currentSource;
      if (source === null) { holder[key] = null; return; }
      if (!Array.isArray(source)) throw new IRootReaderException(`Expected values array: ${entry.name}`);
      const list = new Array(source.length); // alloc: owned result staging, including forward references.
      for (let i = 0; i < source.length; i++)
      {
        this._currentSource = source[i];
        this._ReadEntry(list, i, entry.item);
      }
      holder[key] = list;
      this._currentSource = source;
      return;
    }
    this._Assign(entry, holder, key, this._currentSource);
  }

  /**
   * Reads the existing authored set representation through the same declared item path.
   * @adapted Values bags replace YAML input events while native storage dispatch remains inherited. An item is checked
   *   as BlueList_Impl::Append checks a list's (IsAccepted; BlueListUtil.h:592-602): a refused item is dropped and logged.
   */
  ReadSet(holder, key, entry)
  {
    const source = this._currentSource;
    if (!Array.isArray(source)) throw new IRootReaderException(`Expected set values: ${entry.name}`);
    const items = [], set = holder[key] ?? new Set();
    const item = entry.item ?? entry;
    for (let i = 0; i < source.length; i++)
    {
      this._currentSource = source[i];
      const value = this.ReadIRootClass(items, items.length, item);
      if (value !== null && !this.IsAccepted(value, item)) CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "Incorrect type: %s item dropped", entry.name);
      else items.push(value);
    }
    holder[key] = set;
    set.clear();
    for (const item of items) set.add(item);
    this._currentSource = source;
  }

}

HANDLERS[VARTYPE.IROOT] = GraphReader.prototype.HandlePropertyIRoot;

meta.define({ name: "GraphReader" })(GraphReader);
