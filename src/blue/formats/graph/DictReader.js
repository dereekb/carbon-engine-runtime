// Source: blue/src/DictReader.h
// Source: blue/src/DictReader.cpp
// Source: blue/src/DictReader_Blue.cpp
//
// Carbon's DictReader on Carbon's reader base (IRootReaderBase, blue/format): it reads a values bag as Carbon's reads
// a Python dict. The base finds each member and calls the handler for its VARTYPE; the reader converts nothing itself:
// each value goes to the row's variable in values form (`_Assign`, `BLUE_FORMAT.VALUES`) with `{ extractArgument: true }`,
// the option that gives Carbon's dict path where it differs from setattr (BlueExtractArgument). `CjsGraph.from` is to
// become CreateObject (graph plan step 6b).
//
// OURS, each registered in non-carbon-extensions.md and marked where it is done:
// - the bag spells Carbon's `type` as `_type`, and an object's identity as `_id` and `{ _ref }` (§ "The values doors");
// - a `_ref` may come before its `_id`, and a read may hold a cycle; Initialize, OnModified and a list's LOADFINISHED
//   run once every reference is bound, in the order Carbon calls them (§ "Forward references, cycles and deferred
//   Initialize");
// - `_type` may be left out where the class is known: the caller's, the member's declared one, or the object read
//   into (§ "The class fromValues and an optional root _type");
// - the values forms Carbon's dict has no form for: a dict member as an object of name to value, a structure list as
//   an array of record bags, a live object where a bag would describe one, and our VARTYPEs.
import { exposure as be } from "../../../global/blueexposure/be.js";
import { meta } from "../../../global/blueexposure/meta.js";
import { type, isPlainObject } from "../../../global/blueexposure/type.js";
import { ClassInfo } from "../../../global/blueexposure/ClassInfo.js";
import { EDITFLAGS, BLUELISTEVENT, VARTYPE, BLUE_FORMAT } from "../../../global/consts/blue.js";
import { IRoot } from "../../exposure/IRoot.js";
import { IInitialize } from "../../exposure/IInitialize.js";
import { INotify } from "../../exposure/INotify.js";
import { BeClasses } from "../../exposure/classes/registry.js";
import { BeObjectMetadata } from "../../services/BlueObjectMetadata.js";
import { BLUE_OBJECT_METADATA_KEY } from "../../interfaces/IBlueObjectMetadata.js";
import { IRootReaderException } from "../../format/IRootReaderException.js";
import { InvalidAttributeException } from "../../format/InvalidAttributeException.js";
import { IRootReaderBase } from "../../format/IRootReaderBase.js";
import * as CcpLog from "../../../global/logging/ccpLog.js";

/** A queued Initialize. */
const INITIALIZE = 0;

/** A queued OnModified. */
const ON_MODIFIED = 1;

/** A queued LOADFINISHED. */
const LOAD_FINISHED = 2;

/** The table of a values reader: the shared one, with the embedded-object handler replaced. */
const HANDLERS = IRootReaderBase.propertyHandlers.slice();

/**
 * Builds Blue objects from values bags, and reads a bag into an object.
 *
 * Carbon: DictReader (blue/src/DictReader.h:20-116)
 */
export class DictReader extends IRoot
{
  /** Registered name; `constructor.name` does not survive minification. */
  static className = "DictReader";

  /**
   * `m_doInitialize`: whether objects read are initialized (DictReader.cpp:15).
   *
   * @type {boolean}
   */
  _doInitialize = true;

  /**
   * `m_persistedAttributesOnly`: whether a key finds only PERSIST members (DictReader.cpp:16).
   *
   * @type {boolean}
   */
  _persistedAttributesOnly = true;

  /**
   * `m_contextStack`: the names read from the root down, for error messages. Carbon pushes to its front; ours pushes
   * to the end.
   *
   * @type {string[]}
   * @carbon
   */
  _contextStack = [];

  /**
   * `m_currentSource`: the value being read.
   *
   * @carbon
   */
  _currentSource = null;

  /**
   * `m_anchorClassMap`: the objects read, by their `_id`. Carbon keys it by the Python source object; ours by the
   * bag's `_id`, the identity values carry (graph plan § 2.7). A caller may pass its own (`idMap`).
   *
   * @type {Map<*, object>}
   * @carbon
   */
  _anchorClassMap = new Map();

  /**
   * IRootReaderBase's: the rows a key finds; Carbon's and ours, as values carry both (ClassInfo.valuesOrigins).
   *
   * @type {string[]}
   */
  allowedOrigins = ClassInfo.valuesOrigins;

  /**
   * IRootReaderBase's: the handler table, `s_propertyHandlers` (IRootReader.cpp:14-45), with HandlePropertyIRoot
   * replaced by this class's.
   *
   * @type {Array<Function|null>}
   */
  _propertyHandlers = HANDLERS;

  /** IRootReaderBase's: the file named in messages; a dict has none. */
  _filename = "";

  /** IRootReaderBase's: whether this read has logged a non-finite number. */
  _loggedNonFinite = false;

  /**
   * IRootReaderBase's: the Read functions return the values-form source, which the member's variable converts and
   * stores (`_Assign`).
   *
   * @type {number}
   */
  _format = BLUE_FORMAT.VALUES;

  /**
   * IRootReaderBase's: a stream reader's reusable float arrays; a values reader returns its source instead.
   *
   * @type {Float32Array[]}
   */
  _floatArrays = [];

  /**
   * Ours: the references waiting for an `_id` not read yet, four slots each: holder, key, the member's row to check
   * the object against (null for an item of a list or a dict) and the id.
   *
   * @type {Array<*>}
   */
  _pending = [];

  /**
   * Ours: the lists whose items wait on a reference, three slots each: the list, its items and its notify.
   *
   * @type {Array<*>}
   */
  _listFills = [];

  /**
   * Ours: the calls Carbon makes during its read, in its order, made once references are bound; three slots each:
   * the kind, the target and the argument.
   *
   * @type {Array<*>}
   */
  _completions = [];

  /** The option every conversion of this reader passes: Carbon's dict path, which extracts through BlueExtractArgument. */
  static _extractArgument = { extractArgument: true };

  /**
   * A reader set from an options bag, the readable form of Carbon's switches (graph plan § 2.7): `skipInitialize`
   * clears `doInitialize`, and `skipPersistedAttributesOnly` clears `persistedAttributesOnly`. Ours: `allowedOrigins`, and
   * `idMap`, a Map of id to object this read binds `_ref`s to and adds its `_id`s to.
   *
   * @param {{skipInitialize?: boolean, skipPersistedAttributesOnly?: boolean, allowedOrigins?: string[], idMap?: Map<*, object>}} options The bag.
   * @returns {DictReader} The reader.
   */
  static convertOptionsToCarbon(options)
  {
    const reader = new DictReader();
    reader._doInitialize = options.skipInitialize !== true;
    reader._persistedAttributesOnly = options.skipPersistedAttributesOnly !== true;
    if (options.allowedOrigins !== undefined) reader.allowedOrigins = options.allowedOrigins;
    if (options.idMap !== undefined) reader._anchorClassMap = options.idMap;
    return reader;
  }

  /**
   * Builds the object a bag describes.
   *
   * @adapted the class may come from the caller when the bag names none; Initialize and notification run once every
   *   reference is bound (`_Finish`)
   * @param {*} source The bag.
   * @param {Function|string|null} [Declared=null] The class to build when the bag has no `_type`.
   * @returns {object} The new object.
   * @throws {IRootReaderException} When the bag does not describe one.
   * @carbon
   */
  CreateObject(source, Declared = null)
  {
    try
    {
      this._contextStack.push("CreateObject");
      this._currentSource = source;

      const instance = this.CreateObjectInternal(Declared);
      this._Finish();

      return instance;
    }
    finally
    {
      this.CleanupAfterCreate();
    }
  }

  /**
   * Creates the object the current source describes and reads its members.
   *
   * @adapted the class is the bag's `_type`, else `Declared`; the bag's `_id` names the object before its members are
   *   read, so a member may refer back to it; Initialize is queued (`_Finish`)
   * @param {Function|string|null} Declared The class when the bag names none.
   * @returns {object} The object.
   * @carbon
   */
  CreateObjectInternal(Declared)
  {
    const source = this._currentSource;
    if (!isPlainObject(source))
    {
      this.ThrowError("Expected a dictionary");
    }

    const typeName = source._type ?? DictReader._ClassName(Declared);
    if (typeName === null)
    {
      this.ThrowError("Dictionary must have a 'type' item");
    }
    if (typeof typeName !== "string")
    {
      this.ThrowError("'type' must be a string");
    }

    const clsid = BeClasses.FindClsid(typeName);
    if (clsid === null)
    {
      // 'type' not found
      this.ThrowError(`Type '${typeName}' not found in the Blue class registry`);
    }

    // Add more detailed info for context, to help with error reporting
    this._contextStack[this._contextStack.length - 1] += `(${typeName})`;

    const instance = BeClasses.CreateInstance(clsid);
    // Carbon's CreateInstance cannot refuse a registered class; ours refuses an abstract one with null.
    if (instance === null)
    {
      this.ThrowError(`Failed to create an instance of ${typeName}`);
    }
    if (source._id !== undefined) this._anchorClassMap.set(source._id, instance);

    this.ReadMembers(instance);

    if (this._doInitialize)
    {
      // Call Initialize, if IInitialize is provided
      const init = IRootReaderBase._QueryInterface(instance, IInitialize);
      if (init !== null) this._completions.push(INITIALIZE, init, null);
    }

    return instance;
  }

  /**
   * Reads the current source into an embedded object. A caller holding an object reads a bag into it by passing the
   * bag: the read then runs as CreateObject's does, and ends when it returns.
   *
   * @adapted the bag's `_type` may be left out, as the object names its class; its `_id` names the object;
   *   Initialize is queued (`_Finish`). Carbon reaches ReadIRoot only from a member; ours also from a caller (graph plan
   *   step 6b: the character object builder, the SOF updater)
   * @param {object} instance The object.
   * @param {*} [source] The bag, from a caller outside the reader.
   * @carbon
   */
  ReadIRoot(instance, source)
  {
    if (source !== undefined)
    {
      try
      {
        this._contextStack.push("ReadIRoot");
        this._currentSource = source;
        this.ReadIRoot(instance);
        this._Finish();
      }
      finally
      {
        this.CleanupAfterCreate();
      }
      return;
    }

    const current = this._currentSource;
    if (!isPlainObject(current))
    {
      this.ThrowError("Expected a dictionary");
    }

    if (current._type !== undefined)
    {
      const typeName = current._type;
      if (typeof typeName !== "string")
      {
        this.ThrowError("'type' must be a string");
      }
      if (BeClasses.FindClsid(typeName) === null)
      {
        // 'type' not found
        this.ThrowError(`Type '${typeName}' not found in the Blue class registry`);
      }

      // Add more detailed info for context, to help with error reporting
      this._contextStack[this._contextStack.length - 1] += `(${typeName})`;

      // assert that the types match:
      const have = ClassInfo.exposeToBlue(instance.constructor).classId;
      if (typeName !== have)
      {
        this.ThrowError(`Expected type '${have}' but got object of type '${typeName}'`);
      }
    }
    if (current._id !== undefined) this._anchorClassMap.set(current._id, instance);

    this.ReadMembers(instance);

    if (this._doInitialize)
    {
      // Call Initialize, if IInitialize is provided
      const init = IRootReaderBase._QueryInterface(instance, IInitialize);
      if (init !== null) this._completions.push(INITIALIZE, init, null);
    }
  }

  /**
   * Reads each key of the current source into a member of the object, in the bag's order.
   *
   * @adapted `_id` is skipped with Carbon's `type`; OnModified is queued (`_Finish`); a class that holds values that
   *   are not members (`ownValues`, Tr2RuntimeInstanceData) takes the bag's other keys through SetOwnValues
   * @param {object} instance The object.
   * @carbon
   */
  ReadMembers(instance)
  {
    // instance->ClassType(), as BlackReader.CreateObject explains.
    const definition = ClassInfo.exposeToBlue(instance.constructor);

    const init = IRootReaderBase._QueryInterface(instance, IInitialize);
    // If IInitialize is provided, don't do individual notifications
    const notify = init === null ? IRootReaderBase._QueryInterface(instance, INotify) : null;
    const queued = notify === null ? null : { OnModified: name => this._completions.push(ON_MODIFIED, notify, name) }; // alloc: one per notified object.
    const ownValues = instance.constructor.ownValues === true;

    const sourceDict = this._currentSource;
    for (const name of Object.keys(sourceDict))
    {
      if (name === "_type" || name === "_id")
      {
        // Skip over the 'type' - that was used to construct the instance
        continue;
      }

      if (name === BLUE_OBJECT_METADATA_KEY)
      {
        this.ReadMetadata(instance, sourceDict[name]);
      }
      else if (!ownValues || this.FindEntry(name, definition) !== null)
      {
        this._currentSource = sourceDict[name];
        this._contextStack.push(name);

        this.HandleAttribute(name, instance, definition, queued);
        this._contextStack.pop();
      }
    }

    this._currentSource = sourceDict;
    if (ownValues) instance.SetOwnValues(sourceDict);
  }

  /**
   * Reads a bag's metadata, string keys to string values, into the metadata store.
   *
   * @adapted every JavaScript object can be weakly held, so no IWeakObject is asked for
   * @param {object} owner The object.
   * @param {*} metadata The metadata bag.
   * @carbon
   */
  ReadMetadata(owner, metadata)
  {
    if (!isPlainObject(metadata))
    {
      this.ThrowError("Expected a dictionary");
    }

    for (const key of Object.keys(metadata))
    {
      const value = metadata[key];
      if (typeof value !== "string")
      {
        this.ThrowError("Expected strings in metadata");
      }
      BeObjectMetadata.Set(owner, key, value);
    }
  }

  /**
   * IRootReaderBase's: stores a value read into a member through the member's variable, in values form, with Carbon's
   * dict path (`extractArgument`); a value the type refuses fails with the message Carbon's `ReadValue` for the
   * member's C++ type throws (`_expected`).
   *
   * @adapted Carbon's ReadValue checks and writes the member itself (DictReader.cpp:228-318); here the variable converts
   *   and stores, and this reader throws Carbon's message for the type
   * @param {object} entry The member's row.
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {*} value The values-form source.
   * @throws {IRootReaderException} When the member's type does not take the value.
   */
  _Assign(entry, holder, key, value)
  {
    if (!entry.variable.ConvertFrom(this._format, entry, holder, key, value, DictReader._extractArgument))
    {
      this.ThrowError(DictReader._expected.get(entry.type) ?? `Invalid value for ${entry.name}`);
    }
  }

  /**
   * The message Carbon's dict `ReadValue` throws for a value of the wrong Python type, by the member's VARTYPE
   * (DictReader.cpp:228-318, 370-393). A VARTYPE with none fails with `Invalid value for <name>`.
   *
   * Ours: a string has none in Carbon, whose ReadString returns nullptr (DictReader.cpp:346-368); ours fails the read
   * (graph plan § 2.7). IROOT is a wrapped member, whose values form is its storage's float array (ReadFloatArray).
   *
   * @type {Map<number, string>}
   */
  static _expected = new Map([
    [ VARTYPE.LONG, "Expected an int" ],
    [ VARTYPE.ULONG, "Expected an int" ],
    [ VARTYPE.BYTE, "Expected an int" ],
    [ VARTYPE.SHORT, "Expected an int" ],
    [ VARTYPE.INT64, "Expected an int" ],
    [ VARTYPE.UINT64, "Expected an int" ],
    [ VARTYPE.FLOAT, "Expected a float" ],
    [ VARTYPE.FLOATARRAY, "Expected a float" ],
    [ VARTYPE.IROOT, "Expected a float" ],
    [ VARTYPE.DOUBLE, "Expected a double" ],
    [ VARTYPE.BOOL, "Expected a bool" ],
    [ VARTYPE.CSTRING, "Expected a string" ],
    [ VARTYPE.REFERENCE, "Expected a string" ],
    [ VARTYPE.WCSTRING, "Expected a string" ],
    [ VARTYPE.WREFERENCE, "Expected a string" ],
    [ VARTYPE.STDSTRING, "Expected a string" ],
    [ VARTYPE.STDWSTRING, "Expected a string" ],
    [ VARTYPE.SHAREDSTRING, "Expected a string" ],
    [ VARTYPE.SHAREDSTRINGW, "Expected a string" ]
  ]);

  /**
   * @adapted the source as it is; the row's variable converts it (`_Assign`)
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  ReadValue__UInt64(entry) { return this._currentSource; }

  /**
   * @adapted the source as it is; the row's variable converts it (`_Assign`)
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  ReadValue__Int64(entry) { return this._currentSource; }

  /**
   * @adapted the source as it is; the row's variable converts it (`_Assign`)
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  ReadValue__Int32(entry) { return this._currentSource; }

  /**
   * @adapted the source as it is; the row's variable converts it (`_Assign`)
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  ReadValue__UInt32(entry) { return this._currentSource; }

  /**
   * Bug (BlueExtractArgument.cpp:382-400; Carbon known defect CE-257): Carbon's dict path keeps only a uint16's low
   * byte; the row's variable reproduces it under `extractArgument` (BlueVariable.convertFromValues__truncated).
   *
   * @adapted the source as it is; the row's variable converts it (`_Assign`)
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  ReadValue__UInt16(entry) { return this._currentSource; }

  /**
   * Carbon extracts an int and casts it (DictReader.cpp:300-308).
   *
   * @adapted the source as it is; the row's variable converts it (`_Assign`), casting to the row's width
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  ReadValue__Int16(entry) { return this._currentSource; }

  /**
   * @adapted the source as it is; the row's variable converts it (`_Assign`), and under `extractArgument` refuses a
   *   value above 255, as Carbon's dict path does (BlueExtractArgument.cpp:361-380)
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  ReadValue__UInt8(entry) { return this._currentSource; }

  /**
   * Carbon extracts an int and casts it (DictReader.cpp:310-318).
   *
   * @adapted the source as it is; the row's variable converts it (`_Assign`), casting to the row's width
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  ReadValue__Int8(entry) { return this._currentSource; }

  /**
   * @adapted the source as it is; the row's variable converts it (`_Assign`)
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  ReadValue__Float(entry) { return this._currentSource; }

  /**
   * @adapted the source as it is; the row's variable converts it (`_Assign`)
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  ReadValue__Double(entry) { return this._currentSource; }

  /**
   * @adapted the source as it is; the row's variable converts it (`_Assign`)
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  ReadValue__Bool(entry) { return this._currentSource; }

  /**
   * The current source, for a string member.
   *
   * @adapted the row's variable converts it (`_Assign`): a value that is not a string fails the read, as values fail
   *   on a mistyped attribute (graph plan § 2.7), where Carbon returns nullptr (DictReader.cpp:346-355); a string is
   *   cut at a NUL as `strdup` does and passes the row's own check
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  ReadString(entry)
  {
    return this._currentSource;
  }

  /**
   * The current source, for a wide string member, retaining the current JavaScript string behavior.
   * Not implemented: Carbon's PyUnicode_AsWideCharString(source, NULL) rejects embedded NUL in Python 3.12
   * (DictReader.cpp:357-368), unlike ReadString's UTF8 path. The STDWSTRING handler leaves its prior value
   * on that null result (IRootReader.cpp:260-268); this path currently keeps the input string instead.
   *
   * @adapted a value that is not a string fails the read in the row's variable, as in ReadString (graph plan § 2.7),
   *   where Carbon returns nullptr (DictReader.cpp:357-368) and its STDWSTRING handler then skips the member
   *   (IRootReader.cpp:260-268)
   * @param {object} entry The member's row.
   * @returns {*} The values-form source.
   * @carbon
   */
  ReadWString(entry)
  {
    return this.ReadString(entry);
  }

  /**
   * The current source, a sequence of exactly the member's count, for the member's variable to fill the member's
   * storage in place (`_Assign`).
   *
   * @adapted returns the sequence; the elements go through the row's variable, which writes the member's storage
   * @param {Float32Array} values The member's array.
   * @param {number} numValues The member's count.
   * @param {object} entry The member's row.
   * @returns {ArrayLike<*>} The values-form source.
   * @carbon
   */
  ReadFloatArray(values, numValues, entry)
  {
    const source = this._currentSource;
    if (!Array.isArray(source) && !ArrayBuffer.isView(source))
    {
      this.ThrowError("Expected a list or a tuple");
    }

    const numEntries = source.length;

    if (numEntries !== numValues)
    {
      this.ThrowError(`List/tuple does not match float array - expected ${numValues} floats, got ${numEntries}`);
    }

    return source;
  }

  /**
   * The object the current source names: one read before under its `_id`, or a new one.
   *
   * @adapted the anchor is the bag's `_ref`, and one not read yet waits in `_pending` for `_Finish`, where Carbon
   *   throws "Circular reference found" (:410); null is no object and a live object is held as it is, as
   *   ConvertFromPython<IROOTPTR> takes both (BlueVariable.cpp:352-401); a bag with no `_type` is of the row's declared
   *   class
   * @param {object} holder Where the object goes.
   * @param {string|number} key The object's place in the holder.
   * @param {object} entry The member's row.
   * @returns {object|null} The object, or null.
   * @carbon
   */
  ReadIRootClass(holder, key, entry)
  {
    const source = this._currentSource;
    if (source === null) return null;
    if (typeof source !== "object" || Array.isArray(source) || ArrayBuffer.isView(source))
    {
      this.ThrowError("Expected a dictionary");
    }
    if (!isPlainObject(source)) return source;

    if (source._ref !== undefined)
    {
      const obj = this._anchorClassMap.get(source._ref);
      if (obj !== undefined) return obj;

      // An item of a list or a dict is not checked against the row, as ReadList appends what it reads.
      this._pending.push(holder, key, Array.isArray(holder) || holder instanceof Map ? null : entry, source._ref);
      return null;
    }

    const declared = entry.edgeType;
    return this.CreateObjectInternal(declared === null || declared.length === 0 ? null : declared[0]);
  }

  /**
   * Reads a list of objects into an IList: emptied, filled with its notify off, then told LOADFINISHED.
   *
   * @adapted LOADFINISHED is queued (`_Finish`), and a list holding a reference not read yet is filled there
   * @param {object} list The member as IList.
   * @param {object} entry The member's row.
   * @carbon
   */
  ReadList(list, entry)
  {
    if (!Array.isArray(this._currentSource))
    {
      this.ThrowError("Expected a list");
    }

    const sourceList = this._currentSource;

    list.Remove(-1);

    const info = {};
    list.GetInfo(info);
    list.SetNotify(null);

    const waiting = this._pending.length;
    const items = this._ReadItems(sourceList, entry);

    this._currentSource = sourceList;

    if (this._pending.length !== waiting) this._listFills.push(list, items, info.notify);
    else this._FillList(list, items, info.notify);

    // At the end of ReadList, in Carbon's order (:473-476); a list that waits is filled before any queued call runs.
    if (info.notify)
    {
      this._completions.push(LOAD_FINISHED, info.notify, list);
    }
  }

  /**
   * Appends a list's items and gives it back its notify: the end of ReadList, before LOADFINISHED.
   *
   * Modelled on: DictReader::ReadList (blue/src/DictReader.cpp:460-473).
   *
   * @param {object} list The list.
   * @param {Array<object|null>} items The items read.
   * @param {object|null} notify Its notify.
   */
  _FillList(list, items, notify)
  {
    for (let i = 0; i < items.length; i++)
    {
      if (items[i] !== null) list.Append(items[i]);
    }

    list.SetNotify(notify);
  }

  /**
   * Reads each entry of a source list as an object, with its context. An entry waiting on a reference keeps its
   * place as null.
   *
   * Modelled on: DictReader::ReadList (blue/src/DictReader.cpp:445-467).
   *
   * @param {Array<*>} sourceList The source.
   * @param {object} entry The member's row.
   * @returns {Array<object|null>} The objects.
   */
  _ReadItems(sourceList, entry)
  {
    const ctx = this._contextStack.pop();
    const items = new Array(sourceList.length); // alloc: the items read.

    for (let i = 0; i < sourceList.length; i++)
    {
      this._contextStack.push(`${ctx} [${i}]`);

      this._currentSource = sourceList[i];
      items[i] = this.ReadIRootClass(items, i, entry);

      this._contextStack.pop();
    }

    this._contextStack.push(ctx);
    return items;
  }

  /**
   * Reads a list member that holds a plain array, or a ported std::vector of objects: replaced with the objects
   * read. A null item is dropped, as ReadList drops one, unless the row keeps nulls.
   *
   * Modelled on: DictReader::ReadList (blue/src/DictReader.cpp:428-477). Carbon's list members are all IList.
   *
   * @adapted an item is checked as BlueList_Impl::Append checks it, by QueryInterface against the item type
   *   (IsAccepted; BlueListUtil.h:592-602): a refused item is dropped and logged, where Carbon's Append returns false
   *   and sets a Python TypeError
   * @param {object} holder The object holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's row.
   */
  ReadArray(holder, key, entry)
  {
    const sourceList = this._currentSource;
    if (!Array.isArray(sourceList))
    {
      this.ThrowError("Expected a list");
    }

    const current = holder[key];
    const result = current === null || current === undefined ? [] : current; // alloc: a member holding no array gets one.
    result.length = 0;

    const ctx = this._contextStack.pop();
    for (let i = 0; i < sourceList.length; i++)
    {
      this._contextStack.push(`${ctx} [${i}]`);

      const waiting = this._pending.length;
      this._currentSource = sourceList[i];
      const p = this.ReadIRootClass(result, result.length, entry);
      if (p !== null && !this.IsAccepted(p, entry)) CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "Incorrect type: %s item dropped", entry.name);
      else if (p !== null || entry.keepsNulls || this._pending.length !== waiting) result.push(p);

      this._contextStack.pop();
    }
    this._contextStack.push(ctx);

    this._currentSource = sourceList;
    if (entry.isProperty || result !== current) holder[key] = result;
  }

  /**
   * Values carry no set: a member declared as one refuses them.
   *
   * @notImplemented Carbon has no set member
   * @param {object} holder The object holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's row.
   */
  ReadSet(holder, key, entry)
  {
    this.ThrowError(`Unsupported declared member type 'set' for ${entry.name}`);
  }

  /**
   * Reads a dict of objects into the member's Map. Old entries stay, as Carbon's do, and a null is skipped.
   *
   * @adapted values carry a dict as an object of name to value, or a Map, where Carbon's dict reader takes a list of
   *   alternating keys and values (:484-485); the member's dictionary is a JavaScript Map, made when it holds none,
   *   so an item is checked here by QueryInterface against the item type (IsAccepted), as BlueList_Impl::Append
   *   checks a list's (BlueListUtil.h:592-602): a refused item is dropped and logged
   * @param {object} holder The object holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's row.
   * @carbon
   */
  ReadDict(holder, key, entry)
  {
    const sourceList = this._currentSource;
    if (!isPlainObject(sourceList) && !(sourceList instanceof Map))
    {
      this.ThrowError("Expected a dict");
    }

    const current = holder[key];
    const dict = current === null || current === undefined ? new Map() : current; // alloc: a member holding no Map gets one.
    const entries = sourceList instanceof Map ? Array.from(sourceList) : Object.entries(sourceList); // alloc: the pairs.

    const ctx = this._contextStack.pop();
    for (let i = 0; i < entries.length; i++)
    {
      const name = entries[i][0];
      this._contextStack.push(`${ctx} ['${name}' - ${i * 2}]`);

      this._currentSource = entries[i][1];
      const p = this.ReadIRootClass(dict, name, entry);
      if (p !== null)
      {
        if (this.IsAccepted(p, entry)) dict.set(name, p);
        else CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "Incorrect type: %s item '%s' dropped", entry.name, name);
      }

      this._contextStack.pop();
    }
    this._contextStack.push(ctx);

    this._currentSource = sourceList;
    if (entry.isProperty || dict !== current) holder[key] = dict;
  }

  /**
   * Appends a record to the structure list for each record bag, its observer suspended (DictReader.cpp:533-654).
   * Quirk, reproduced (CE-240): Carbon's DictReader appends to what the list holds; its BlackReader replaces it.
   *
   * @adapted values carry the records as an array of bags by field name, where Carbon's dict holds `items`, each a
   *   list of member values (:548-582); each record is a new instance of the item class, each field of the list's
   *   structure definition read by its handler, as Carbon reads each `memberDef` (:559-652), then appended
   * @param {import("../../exposure/BlueStructureList.js").BlueStructureList} structureList The list the member holds.
   * @carbon
   */
  ReadStructureList(structureList)
  {
    const items = this._currentSource;
    if (!Array.isArray(items))
    {
      this.ThrowError("Expected a list");
    }

    const { fields, Item } = structureList.GetItemLayout();
    const handlers = this._propertyHandlers;

    const notify = structureList.SetNotify(null);
    try
    {
      for (let i = 0; i < items.length; i++)
      {
        const itemObj = items[i];
        if (!isPlainObject(itemObj))
        {
          this.ThrowError("Expected a dict");
        }

        const record = new Item();
        for (const name of Object.keys(itemObj))
        {
          if (name === "_type" || name === "_id") continue;

          const field = DictReader._FindField(fields, name);
          if (field === null)
          {
            throw new InvalidAttributeException(`Invalid attribute: ${name}`);
          }

          this._currentSource = itemObj[name];
          if (field.index >= 0) handlers[field.type].call(this, record[field.key], field.index, field);
          else handlers[field.type].call(this, record, field.key, field);
        }
        structureList.Append(record);
      }
    }
    finally
    {
      // ON_BLOCK_EXIT (:562-563).
      structureList.SetNotify(notify);
    }

    this._currentSource = items;
  }

  /**
   * A structure's field by name, or null.
   *
   * @param {object[]} fields The layout's fields.
   * @param {string} name The name.
   * @returns {object|null} The field.
   */
  static _FindField(fields, name)
  {
    for (let i = 0; i < fields.length; i++)
    {
      if (fields[i].name === name) return fields[i];
    }
    return null;
  }

  /**
   * `ReadFloat16( uint16_t& )` (DictReader.cpp:336-344).
   *
   * @notImplemented a structure-list field is read by the handler of its type, and its value converted by its
   *   variable: one conversion per type (graph plan § 2.4, 2026-11-20)
   * @throws {IRootReaderException} Always.
   * @carbon
   */
  ReadFloat16()
  {
    this.ThrowError("ReadFloat16 is not implemented");
  }

  /**
   * `ReadValue( BlueSharedString& )` (DictReader.cpp:320-326).
   *
   * @notImplemented see ReadFloat16: a shared-string field reads through ReadString, which fails on a non-string
   * @throws {IRootReaderException} Always.
   * @carbon
   */
  ReadValue__BlueSharedString()
  {
    this.ThrowError("ReadValue( BlueSharedString& ) is not implemented");
  }

  /**
   * `ReadValue( Vector4& )` (DictReader.cpp:328-334).
   *
   * @notImplemented see ReadFloat16: a Vector4 field reads through ReadFloatArray
   * @throws {IRootReaderException} Always.
   * @carbon
   */
  ReadValue__Vector4()
  {
    this.ThrowError("ReadValue( Vector4& ) is not implemented");
  }

  /**
   * Reads a wrapped member's embedded object as a record. Not reached: HandlePropertyIRoot reads a wrapped member's
   * Values form, its storage's flat float array.
   *
   * @param {object} entry The member's compiled entry.
   * @returns {object} The record.
   * @delegates IRootReaderBase#ReadEmbeddedRecord
   */
  ReadEmbeddedRecord(entry)
  {
    return IRootReaderBase.prototype.ReadEmbeddedRecord.call(this, entry);
  }

  /**
   * A member of one of the VARTYPEs only values carry, through the row's variable.
   *
   * Ours: see IRootReaderBase.HandlePropertyVariable; a non-finite number it stores is then replaced
   * (`_ReplaceNonFiniteVariable`).
   *
   * @param {object} holder The object holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's row.
   */
  ReadVariable(holder, key, entry)
  {
    this._Assign(entry, holder, key, this._currentSource);
    this._ReplaceNonFiniteVariable(entry, holder[key]);
  }

  /**
   * Refuses a binary block: a dict has none.
   *
   * @implemented
   * @param {object} instance The object as ICustomPersist.
   * @param {string} propertyName The block's member name.
   * @carbon
   */
  ReadBinaryBlock(instance, propertyName)
  {
    this.ThrowError("DictReader does not support binary blocks");
  }

  /**
   * Throws an IRootReaderException with the context of the read, root first, before the message.
   *
   * @implemented
   * @param {string} msg The message.
   * @throws {IRootReaderException} Always.
   * @carbon
   */
  ThrowError(msg)
  {
    let finalMsg = "";

    for (let i = 0; i < this._contextStack.length; i++)
    {
      finalMsg += "\t";
      finalMsg += this._contextStack[i];
      finalMsg += "\n";
    }

    finalMsg += msg;

    throw new IRootReaderException(finalMsg);
  }

  /**
   * Ends a read, whether it returned or threw.
   *
   * @adapted the anchor table is replaced, not cleared, as a caller's (`idMap`) is its own; the waiting references,
   *   list fills and queued calls go with it
   * @carbon
   */
  CleanupAfterCreate()
  {
    this._anchorClassMap = new Map(); // alloc: one table per read.
    this._contextStack.length = 0;
    this._currentSource = null;
    this._pending.length = 0;
    this._listFills.length = 0;
    this._completions.length = 0;
  }

  /**
   * Finds the member a key names: a PERSIST member, or, with `persistedAttributesOnly` off, also a WRITE member with
   * no getter.
   *
   * Carbon: DictReader::FindEntry (blue/src/DictReader.cpp:687-717), one loop over the class's member tables up its
   * chain for both modes.
   *
   * @adapted among the rows `allowedOrigins` allows (ours; non-carbon-extensions.md); `offs` is not needed, as a
   *   row reads its member by key
   * @param {string} name The key.
   * @param {object} type The object's class.
   * @returns {object|null} The member's row, or null.
   * @carbon
   */
  FindEntry(name, type)
  {
    const imposters = ClassInfo.allowsImposters(this.allowedOrigins);
    // Loop over all entries - this double loop covers chaining
    for (let info = type; info !== null; info = info.parentClassInfo)
    {
      for (const entry of info.memberTable)
      {
        if (entry.name !== name || (!imposters && entry.origin !== ClassInfo.Origin.BLUE)) continue;
        const flags = entry.editFlags | entry.flags;
        if (this._persistedAttributesOnly)
        {
          if (flags & EDITFLAGS.PERSIST) return entry;
        }
        else if ((flags & EDITFLAGS.PERSIST) || ((flags & EDITFLAGS.WRITE) && entry.getProperty === null))
        {
          return entry;
        }
      }
    }

    return null;
  }

  /**
   * Ours: binds the references that waited, fills the lists that waited on them, then makes the calls Carbon makes
   * during its read, in its order.
   *
   * Carbon binds each reference as it reads it, and calls Initialize, OnModified and LOADFINISHED as it goes
   * (non-carbon-extensions.md, "Forward references, cycles and deferred Initialize").
   */
  _Finish()
  {
    const pending = this._pending;
    for (let i = 0; i < pending.length; i += 4)
    {
      const holder = pending[i], key = pending[i + 1], entry = pending[i + 2], id = pending[i + 3];
      const obj = this._anchorClassMap.get(id);
      if (obj === undefined)
      {
        this.ThrowError(`Reference to _id '${id}' that is not defined`);
      }
      if (entry !== null && !this.IsAccepted(obj, entry))
      {
        throw new IRootReaderException("Incorrect type for member");
      }

      if (holder instanceof Map) holder.set(key, obj);
      else holder[key] = obj;
    }

    const fills = this._listFills;
    for (let i = 0; i < fills.length; i += 3)
    {
      this._FillList(fills[i], fills[i + 1], fills[i + 2]);
    }

    const completions = this._completions;
    for (let i = 0; i < completions.length; i += 3)
    {
      const target = completions[i + 1];
      switch (completions[i])
      {
        case INITIALIZE:
          target.Initialize();
          break;
        case ON_MODIFIED:
          target.OnModified(completions[i + 2]);
          break;
        default:
          target.OnListModified(BLUELISTEVENT.BELIST_LOADFINISHED, 0, 0, null, completions[i + 2]);
      }
    }
  }

  /**
   * The registered name of a class given as a constructor or a name, or null.
   *
   * @param {Function|string|null} Declared The class.
   * @returns {string|null} Its name.
   */
  static _ClassName(Declared)
  {
    if (Declared === null) return null;
    return typeof Declared === "string" ? Declared : ClassInfo.exposeToBlue(Declared).classId;
  }

  /**
   * The value that replaces a non-finite number read from a file, logged once per file.
   * `value - value` is 0 for every finite number and NaN otherwise, so callers test it before calling this.
   *
   * Not Carbon: these are authoring errors, 19 values in 4 client files
   *
   * @param {string} memberName The member that held it.
   * @returns {number} 0.
   * @delegates IRootReaderBase#_ReplaceNonFinite
   */
  _ReplaceNonFinite(memberName)
  {
    return IRootReaderBase.prototype._ReplaceNonFinite.call(this, memberName);
  }

  /**
   * Stores a float or double value read, with a non-finite number replaced, once.
   *
   * Not Carbon: see `_ReplaceNonFinite`
   *
   * @param {object} entry The member's row.
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {*} value The values-form source.
   * @returns {void}
   * @delegates IRootReaderBase#_AssignFinite
   */
  _AssignFinite(entry, holder, key, value)
  {
    return IRootReaderBase.prototype._AssignFinite.call(this, entry, holder, key, value);
  }

  /**
   * Replaces the non-finite numbers in a member of a VARTYPE only values carry, once its variable has stored it.
   *
   * Not Carbon: see `_ReplaceNonFinite`
   *
   * @param {object} entry The member's or item's row.
   * @param {*} value What the variable stored.
   * @returns {void}
   * @delegates IRootReaderBase#_ReplaceNonFiniteVariable
   */
  _ReplaceNonFiniteVariable(entry, value)
  {
    return IRootReaderBase.prototype._ReplaceNonFiniteVariable.call(this, entry, value);
  }

  /**
   * Ours: the reader's reusable float array of a count. Not reached: ReadFloatArray returns its source.
   *
   * @param {number} count Number of floats.
   * @returns {Float32Array} The array.
   * @delegates IRootReaderBase#_FloatArray
   */
  _FloatArray(count)
  {
    return IRootReaderBase.prototype._FloatArray.call(this, count);
  }

  /**
   * Replaces any non-finite number in a member's array.
   *
   * Not Carbon: see `_ReplaceNonFinite`
   *
   * @param {Float32Array|number[]} value The array.
   * @param {number} count Elements to check.
   * @param {string} memberName The member.
   * @delegates IRootReaderBase#_ReplaceNonFiniteElements
   * @returns {void}
   */
  _ReplaceNonFiniteElements(value, count, memberName)
  {
    return IRootReaderBase.prototype._ReplaceNonFiniteElements.call(this, value, count, memberName);
  }

  /**
   * Handles one attribute of an object: finds its member, reads its value, and notifies.
   *
   * @adapted `definition` stands in for `instance->ClassType()`, which the reader already holds; a persisted
   * property is written through its setter, which Fixes CE-179
   * @param {string} attributeName The attribute's name.
   * @param {object} instance The object being read.
   * @param {object} definition The object's compiled class.
   * @param {object|null} notify The object as INotify, or null to send no notification.
   * @throws {InvalidAttributeException} When the class has no PERSIST member of that name.
   * @throws {IRootReaderException} When the member has no handler, or its value cannot be read.
   * @delegates IRootReaderBase#HandleAttribute
   * @returns {void}
   */
  HandleAttribute(attributeName, instance, definition, notify)
  {
    return IRootReaderBase.prototype.HandleAttribute.call(this, attributeName, instance, definition, notify);
  }

  /**
   * Whether a reference member, or a list or dict item, may hold the object read: QueryInterface against the row's
   * `mIID` (IRootReader.cpp:190-238), the one check every reader asks.
   *
   * @param {object} obj The object read.
   * @param {object} entry The member's row.
   * @returns {boolean} True when the member may hold it.
   * @delegates IRootReaderBase#IsAccepted
   */
  IsAccepted(obj, entry)
  {
    return IRootReaderBase.prototype.IsAccepted.call(this, obj, entry);
  }

  /**
   * Reads a signed 32-bit member.
   *
   * @adapted a holder and key stand in for `Be::Var*`
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyLong
   * @returns {void}
   */
  HandlePropertyLong(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyLong.call(this, holder, key, entry);
  }

  /**
   * Reads an unsigned 32-bit member.
   *
   * @adapted a holder and key stand in for `Be::Var*`
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyULong
   * @returns {void}
   */
  HandlePropertyULong(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyULong.call(this, holder, key, entry);
  }

  /**
   * Reads an 8-bit member.
   *
   * @adapted a holder and key stand in for `Be::Var*`; Carbon reads the bits into a member whose C++ type gives
   * the sign, and JavaScript takes the sign from the entry
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyByte
   * @returns {void}
   */
  HandlePropertyByte(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyByte.call(this, holder, key, entry);
  }

  /**
   * Reads a 16-bit member.
   *
   * @adapted a holder and key stand in for `Be::Var*`; Carbon reads the bits into a member whose C++ type gives
   * the sign, and JavaScript takes the sign from the entry
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyShort
   * @returns {void}
   */
  HandlePropertyShort(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyShort.call(this, holder, key, entry);
  }

  /**
   * Reads a float member.
   *
   * @adapted a holder and key stand in for `Be::Var*`; a non-finite number reads as 0, because those in client files are authoring errors
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyFloat
   * @returns {void}
   */
  HandlePropertyFloat(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyFloat.call(this, holder, key, entry);
  }

  /**
   * Fills a float array member in place.
   *
   * @adapted a holder and key stand in for `Be::Var*`; the member's array is its storage, and a property gets it
   * back through its setter; a non-finite number reads as 0, because those in client files are authoring errors; the
   * count is `entry.length`, not `GetFloatArraySize()`, because struct field records reach here as plain objects
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyFloatArray
   * @returns {void}
   */
  HandlePropertyFloatArray(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyFloatArray.call(this, holder, key, entry);
  }

  /**
   * Reads a double member.
   *
   * @adapted a holder and key stand in for `Be::Var*`; a non-finite number reads as 0, because those in client files are authoring errors
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyDouble
   * @returns {void}
   */
  HandlePropertyDouble(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyDouble.call(this, holder, key, entry);
  }

  /**
   * Reads a boolean member.
   *
   * @adapted a holder and key stand in for `Be::Var*`
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyBool
   * @returns {void}
   */
  HandlePropertyBool(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyBool.call(this, holder, key, entry);
  }

  /**
   * Reads a member stored inside its owner: a list, a dictionary, a structure list or an embedded object.
   *
   * @adapted a holder and key stand in for `Be::Var*`; the entry says what the member is, because a member may hold
   * plain JavaScript storage that cannot be cast, and every reader's IROOT handling lands here
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @throws {IRootReaderException} When an embedded object has no existing storage.
   * @adapted Values hold a wrapped member as its storage's flat float array, which fills the storage in place; every
   *   other member delegates to IRootReaderBase#HandlePropertyIRoot
   * @returns {void}
   */
  HandlePropertyIRoot(holder, key, entry)
  {
    if (entry.wrappedClass !== null) return this.HandlePropertyFloatArray(holder, key, entry);
    return IRootReaderBase.prototype.HandlePropertyIRoot.call(this, holder, key, entry);
  }

  /**
   * Reads a ported std::vector, a member Carbon does not expose, so only a reader told to read our rows reaches it:
   * a vector of objects as a list, a vector of values as one value (`ReadVariable`).
   *
   * VARTYPE.STD_VECTOR is ours.
   *
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyStdVector
   * @returns {void}
   */
  HandlePropertyStdVector(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyStdVector.call(this, holder, key, entry);
  }

  /**
   * Reads a member of a VARTYPE Carbon's readers have no handler for: DOUBLEARRAY, INTARRAY and ours (the typed
   * arrays, the value containers, PYOBJECTPTR). Only values carry them, on our rows.
   *
   * Ours: Carbon's table holds no handler for these (IRootReader.cpp:22-43), so its HandleAttribute throws.
   *
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyVariable
   * @returns {void}
   */
  HandlePropertyVariable(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyVariable.call(this, holder, key, entry);
  }

  /**
   * Reads a reference member, checked against the class it declares.
   *
   * @adapted a holder and key stand in for `Be::Var*`, and there is no reference count to release
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @throws {IRootReaderException} When the object is not of the declared class.
   * @delegates IRootReaderBase#HandlePropertyIRootPtr
   * @returns {void}
   */
  HandlePropertyIRootPtr(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyIRootPtr.call(this, holder, key, entry);
  }

  /**
   * Reads a weak reference member, checked against the class it declares.
   *
   * @adapted a holder and key stand in for `Be::Var*`, and a weak member is a plain reference
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @throws {IRootReaderException} When the object is not of the declared class.
   * @delegates IRootReaderBase#HandlePropertyIRootWeakRef
   * @returns {void}
   */
  HandlePropertyIRootWeakRef(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyIRootWeakRef.call(this, holder, key, entry);
  }

  /**
   * Reads a string member.
   *
   * @adapted a holder and key stand in for `Be::Var*`
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyCString
   * @returns {void}
   */
  HandlePropertyCString(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyCString.call(this, holder, key, entry);
  }

  /**
   * Reads a string member.
   *
   * @adapted a holder and key stand in for `Be::Var*`
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyStdString
   * @returns {void}
   */
  HandlePropertyStdString(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyStdString.call(this, holder, key, entry);
  }

  /**
   * Reads a wide string member; a null string leaves the member as it was.
   *
   * @adapted a holder and key stand in for `Be::Var*`
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyStdWString
   * @returns {void}
   */
  HandlePropertyStdWString(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyStdWString.call(this, holder, key, entry);
  }

  /**
   * Reads a wide string member.
   *
   * @adapted a holder and key stand in for `Be::Var*`
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyWCString
   * @returns {void}
   */
  HandlePropertyWCString(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyWCString.call(this, holder, key, entry);
  }

  /**
   * Reads a signed 64-bit member.
   *
   * @adapted a holder and key stand in for `Be::Var*`; JavaScript stores it as a number while it is exact
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyInt64
   * @returns {void}
   */
  HandlePropertyInt64(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyInt64.call(this, holder, key, entry);
  }

  /**
   * Reads an unsigned 64-bit member.
   *
   * @adapted a holder and key stand in for `Be::Var*`; JavaScript stores it as a number while it is exact
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyUInt64
   * @returns {void}
   */
  HandlePropertyUInt64(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyUInt64.call(this, holder, key, entry);
  }

  /**
   * Empty in Carbon too (IRootReader.cpp:285-288): HandleAttribute handles a binary block itself.
   *
   * @implemented
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertyBinaryBlock
   * @returns {void}
   */
  HandlePropertyBinaryBlock(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertyBinaryBlock.call(this, holder, key, entry);
  }

  /**
   * Reads a shared string member.
   *
   * @adapted a holder and key stand in for `Be::Var*`; JavaScript strings are already shared
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertySharedString
   * @returns {void}
   */
  HandlePropertySharedString(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertySharedString.call(this, holder, key, entry);
  }

  /**
   * Reads a shared wide string member.
   *
   * @adapted a holder and key stand in for `Be::Var*`; JavaScript strings are already shared
   * @param {object} holder The object or array holding the member.
   * @param {string|number} key The member's place in the holder.
   * @param {object} entry The member's compiled entry.
   * @delegates IRootReaderBase#HandlePropertySharedStringW
   * @returns {void}
   */
  HandlePropertySharedStringW(holder, key, entry)
  {
    return IRootReaderBase.prototype.HandlePropertySharedStringW.call(this, holder, key, entry);
  }
}

HANDLERS[VARTYPE.IROOT] = DictReader.prototype.HandlePropertyIRoot;

// Explicit registration keeps the public Blue source importable without a decorator transform (DictReader_Blue.cpp:50-84).
meta.decorateField(DictReader, "_doInitialize", type.boolean);
meta.decorateField(DictReader, "_persistedAttributesOnly", type.boolean);
// IRoot, Carbon's first base, is the extends (graph plan § 2.2); IRootReaderBase's methods delegate explicitly,
// and its fields are declared here.
be.define({
  name: "DictReader",
  // DictReader.h:20-22: the C++ base list, in Carbon's order.
  inherit: [ IRoot, IRootReaderBase ],
  members: [
    [ be.ATTR, "doInitialize", be.READWRITE, "_doInitialize" ],
    [ be.ATTR, "persistedAttributesOnly", be.READWRITE, "_persistedAttributesOnly" ],
    [ be.METHOD, "CreateObject" ]
  ]
})(DictReader);
