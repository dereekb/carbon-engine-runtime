// Source: blue/src/IRootReader.h
// Source: blue/src/IRootReader.cpp
//
// The half of Blue's persistence every reader shares. HandleAttribute finds a
// member of an object and calls the handler for the member's VARTYPE. The
// handler reads one typed value through the Read functions a subclass provides,
// and stores it. BlackReader supplies those functions from bytes, YamlReader
// from YAML events, GraphReader and DictReader from a values bag.
//
// WHERE A VALUE GOES. Carbon's handler takes a `Be::Var*`, the address of the
// member, and writes it (IRootReader.cpp:121-149). JavaScript has no addresses,
// so a handler takes a holder and a key instead, and stores through the row's
// BlueVariable (`_Assign`): the type system is the one place a value enters
// JavaScript storage, and each format only decodes. A Read function returns the
// value in the form its reader stores it with: Black and Red a Carbon-typed one
// (`_convertFromName`), GraphReader the source itself (JSON for a Graph file,
// values otherwise), and DictReader the values source, in its own `_Assign`.
//
// WHAT A MEMBER IS. Carbon casts the destination to choose list, dict or
// structure list (IRootReader.cpp:161-188). Ours mostly can too, but a member
// may hold plain JavaScript storage, so the compiled entry's iid (the interface
// Carbon would cast to) and collection (how JavaScript stores it) say what it is,
// and the cast decides only between a mapped IList and a plain array.
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import * as CcpLog from "../../global/logging/ccpLog.js";
import { VARTYPE } from "../../global/blueexposure/graphTraits.js";
import { ICustomPersist } from "../exposure/ICustomPersist.js";
import { IList } from "../exposure/IList.js";
import { IBlueStructureList } from "../exposure/IBlueStructureList.js";
import { BlueClasses } from "../exposure/BlueClasses.js";
import { BeClasses } from "../exposure/classes/registry.js";
import { InvalidAttributeException } from "./InvalidAttributeException.js";
import { IRootReaderException } from "./IRootReaderException.js";

/**
 * Carbon's `IRootReaderBase`: members found by name, values read by VARTYPE.
 *
 * Carbon: IRootReaderBase (blue/src/IRootReader.h:55-124)
 */
export class IRootReaderBase
{
    /** Registered name; `constructor.name` does not survive minification. */
    static className = "IRootReaderBase";

    /**
     * Queries an object's registered exposure interface.
     *
     * @adapted The shared registry supplies Carbon's instance QueryInterface dispatch.
     * @param {object|null} value The object to query.
     * @param {Function} Interface The requested registered interface.
     * @returns {object|null} The interface, or null when unavailable.
     */
    static _QueryInterface(value, Interface)
    {
        return value ? BeClasses.QueryThisInterface(value, Interface, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    }

    /**
     * The rows attributes are found among, by origin: Carbon's own (BLUE) by default, as Carbon's member table
     * holds them. Origins that include BLUE_IMPOSTER (ClassInfo.valuesOrigins) also find the rows our classes add with
     * `meta.mapAttribute`; set them only to read a file our tools wrote with them.
     *
     * Carbon's table has no rows but its own.
     *
     * @type {string[]}
     */
    allowedOrigins = ClassInfo.blueOrigins;

    /**
     * `s_propertyHandlers`: the handler for each VARTYPE (IRootReader.cpp:14-45).
     * Filled below the class, as `PropertyHandlerTableSetup` fills it.
     *
     * @type {Array<Function|null>}
     */
    static propertyHandlers = new Array(VARTYPE.VARTYPE_MAX + 1).fill(null);

    /**
     * The table this reader uses. Ours, for the reader that writes plain records, which replaces the handlers
     * that assume a member already holds its storage.
     *
     * @type {Array<Function|null>}
     */
    _propertyHandlers = IRootReaderBase.propertyHandlers;

    /**
     * `m_filename`: used for error reporting.
     */
    _filename = "";

    /**
     * Whether this file has already logged a non-finite number.
     */
    _loggedNonFinite = false;

    /**
     * Ours: the name of the variable's method `_Assign` stores a value read with. Carbon's base stores natively
     * (IRootReader.cpp:121-149), so `ConvertFromCarbon`; GraphReader's doors name the values or JSON pair.
     *
     * @type {string}
     */
    _convertFromName = "ConvertFromCarbon";

    /**
     * Ours: the float arrays a stream reader decodes a float array member into before the member's variable stores
     * it, one per count, reused for every member of that count.
     *
     * @type {Float32Array[]}
     */
    _floatArrays = [];

    /**
     * Ours: this reader's reusable float array of a count (`_floatArrays`).
     *
     * @param {number} count Number of floats.
     * @returns {Float32Array} The array, holding what was last decoded into it.
     */
    _FloatArray(count)
    {
        return this._floatArrays[count] ??= new Float32Array(count); // alloc: once per count per reader.
    }

    /**
     * Stores a value read into a member through the member's variable, by the method `_convertFromName` names, which
     * each reader sets (Black and Red `ConvertFromCarbon`, GraphReader `ConvertFromValues` for a bag and
     * `ConvertFromJSON` for a Graph file; DictReader has its own `_Assign`).
     *
     * Ours: Carbon's handler writes the member itself (IRootReader.cpp:121-149); here the type system stores it, so
     * no reader assigns member storage.
     *
     * @param {object} entry The member's compiled entry.
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {*} value The value, as this reader's Read functions return it.
     * @throws {IRootReaderException} When the member's type does not take the value.
     */
    _Assign(entry, holder, key, value)
    {
        if (!entry.variable[this._convertFromName](entry, holder, key, value))
        {
            throw new IRootReaderException(`Invalid value for ${entry.name}`);
        }
    }

    /**
     * The value that replaces a non-finite number read from a file, logged once per file.
     * `value - value` is 0 for every finite number and NaN otherwise, so callers test it before calling this.
     *
     * Not Carbon: these are authoring errors, 19 values in 4 client files
     *
     * @param {string} memberName The member that held it.
     * @returns {number} 0.
     */
    _ReplaceNonFinite(memberName)
    {
        if (!this._loggedNonFinite)
        {
            this._loggedNonFinite = true;
            CcpLog.CCP_LOGWARN("%s", `${this._filename || "Object file"}: non-finite number in ${memberName}, read as 0`);
        }
        return 0;
    }

    /**
     * Replaces any non-finite number in a member's array.
     *
     * Not Carbon: see `_ReplaceNonFinite`
     *
     * @param {Float32Array|number[]} value The array.
     * @param {number} count Elements to check.
     * @param {string} memberName The member.
     */
    _ReplaceNonFiniteElements(value, count, memberName)
    {
        for (let i = 0; i < count; i++)
        {
            const element = value[i];
            if (element - element !== 0) value[i] = this._ReplaceNonFinite(memberName);
        }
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
     */
    HandleAttribute(attributeName, instance, definition, notify)
    {
        const entry = this.FindEntry(attributeName, definition);

        if (entry === null)
        {
            throw new InvalidAttributeException(`Invalid attribute: ${attributeName}`);
        }

        let holder = instance;
        let key = entry.key;
        if (entry.index >= 0)
        {
            holder = instance[key];
            key = entry.index;
        }

        if (entry.type === VARTYPE.BINARYBLOCK)
        {
            // Quirk, reproduced: a class without ICustomPersist does not consume the
            // block, so the stream is left at its size field (IRootReader.cpp:84-88).
            const customPersist = IRootReaderBase._QueryInterface(instance, ICustomPersist);
            if (customPersist !== null)
            {
                this.ReadBinaryBlock(customPersist, attributeName);
            }
        }
        else
        {
            const handler = this._propertyHandlers[entry.type];
            // A VARTYPE only values carry has no handler in Carbon's table (IRootReader.cpp:92-99): a reader with no
            // ReadVariable refuses it here, as Carbon's does.
            const variable = handler === prototype.HandlePropertyVariable || (entry.type === VARTYPE.STD_VECTOR && entry.edgeKind === null);

            if (handler === null || handler === undefined || (variable && this.ReadVariable === prototype.ReadVariable))
            {
                throw new IRootReaderException(`Invalid attribute type: ${attributeName}`);
            }

            try
            {
                handler.call(this, holder, key, entry);
            }
            catch (exc)
            {
                if (!(exc instanceof IRootReaderException)) throw exc;
                throw new IRootReaderException(`${attributeName}: ${exc.message}`);
            }
        }

        if (notify !== null && entry.notify)
        {
            // The row's JavaScript key identifies the member in place of Carbon's address (IRootReader.cpp:115-117).
            notify.OnModified(entry.key);
        }
    }

    /**
     * Whether a reference member, or a list or dict item, may hold the object read: Carbon's QueryInterface against
     * the row's `mIID` (IRootReader.cpp:190-238), `BlueClasses.QueryThisInterface` on the object's own table and its
     * exposure chain. Every reader asks this one check; none admits by class hierarchy.
     *
     * Ours: Carbon calls QueryInterface in each handler; one method serves every reader's handlers.
     * @adapted a member that accepts several classes (`edgeType`) takes any of them; an untyped one takes any object.
     *
     * @param {object} obj The object read.
     * @param {object} entry The member's compiled entry.
     * @returns {boolean} True when the member may hold it.
     */
    IsAccepted(obj, entry)
    {
        const { iids } = entry;
        if (iids.length === 0) return true;
        for (let i = 0; i < iids.length; i++)
        {
            if (BeClasses.QueryThisInterface(obj, iids[i], obj.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null) return true;
        }
        return false;
    }

    /**
     * Reads a signed 32-bit member.
     *
     * @adapted a holder and key stand in for `Be::Var*`
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertyLong(holder, key, entry)
    {
        this._Assign(entry, holder, key, this.ReadValue__Int32(entry));
    }

    /**
     * Reads an unsigned 32-bit member.
     *
     * @adapted a holder and key stand in for `Be::Var*`
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertyULong(holder, key, entry)
    {
        this._Assign(entry, holder, key, this.ReadValue__UInt32(entry));
    }

    /**
     * Reads an 8-bit member.
     *
     * @adapted a holder and key stand in for `Be::Var*`; Carbon reads the bits into a member whose C++ type gives
     * the sign, and JavaScript takes the sign from the entry
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertyByte(holder, key, entry)
    {
        this._Assign(entry, holder, key, entry.signed ? this.ReadValue__Int8(entry) : this.ReadValue__UInt8(entry));
    }

    /**
     * Reads a 16-bit member.
     *
     * @adapted a holder and key stand in for `Be::Var*`; Carbon reads the bits into a member whose C++ type gives
     * the sign, and JavaScript takes the sign from the entry
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertyShort(holder, key, entry)
    {
        this._Assign(entry, holder, key, entry.signed ? this.ReadValue__Int16(entry) : this.ReadValue__UInt16(entry));
    }

    /**
     * Reads a float member.
     *
     * @adapted a holder and key stand in for `Be::Var*`; a non-finite number reads as 0, because those in client files are authoring errors
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertyFloat(holder, key, entry)
    {
        this._AssignFinite(entry, holder, key, this.ReadValue__Float(entry));
    }

    /**
     * Ours: the scratch member a float value read is converted into before it is stored (`_AssignFinite`).
     *
     * @type {{value: number}}
     */
    static _floatSlot = { value: 0 };

    /**
     * Stores a float or double value read, with a non-finite number replaced: the member's variable converts the value
     * into a scratch slot (a JSON source's text only becomes a number there), then stores that number, or 0, once.
     *
     * Not Carbon: see `_ReplaceNonFinite`
     *
     * @param {object} entry The member's compiled entry.
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {*} value The value, as this reader's Read functions return it.
     * @returns {void}
     * @throws {IRootReaderException} When the member's type does not take the value.
     */
    _AssignFinite(entry, holder, key, value)
    {
        const slot = IRootReaderBase._floatSlot;
        this._Assign(entry, slot, "value", value);
        const number = slot.value;
        this._Assign(entry, holder, key, number - number === 0 ? number : this._ReplaceNonFinite(entry.name));
    }

    /**
     * Replaces the non-finite numbers in a member of a VARTYPE only values carry, once its variable has stored it
     * whole (`ReadVariable`): a double array's elements, and the float items of a values list or map, through their
     * item rows. The items are the storage the variable made, so they are replaced in place.
     *
     * Not Carbon: see `_ReplaceNonFinite`
     *
     * @param {object} entry The member's or item's row.
     * @param {*} value What the variable stored.
     * @returns {void}
     */
    _ReplaceNonFiniteVariable(entry, value)
    {
        switch (entry.type)
        {
            case VARTYPE.FLOATARRAY:
            case VARTYPE.DOUBLEARRAY:
                this._ReplaceNonFiniteElements(value, value.length, entry.name);
                return;
            case VARTYPE.VALUES:
            case VARTYPE.STD_VECTOR:
            {
                const item = entry.item;
                if (item.type === VARTYPE.FLOAT || item.type === VARTYPE.DOUBLE) this._ReplaceNonFiniteElements(value, value.length, entry.name);
                else for (const element of value) if (element !== null) this._ReplaceNonFiniteVariable(item, element);
                return;
            }
            case VARTYPE.VALUESMAP:
            {
                const item = entry.item, scalar = item.type === VARTYPE.FLOAT || item.type === VARTYPE.DOUBLE;
                for (const [ name, element ] of value)
                {
                    if (element === null) continue;
                    if (!scalar) this._ReplaceNonFiniteVariable(item, element);
                    else if (element - element !== 0) value.set(name, this._ReplaceNonFinite(entry.name));
                }
            }
        }
    }

    /**
     * Fills a float array member in place.
     *
     * @adapted a holder and key stand in for `Be::Var*`; the format's float list is stored by the member's variable,
     * which fills the member's array in place, and a property gets it back through its setter; a non-finite number
     * reads as 0, because those in client files are authoring errors; the count is `entry.length`, not
     * `GetFloatArraySize()`, because struct field records reach here as plain objects
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertyFloatArray(holder, key, entry)
    {
        this._Assign(entry, holder, key, this.ReadFloatArray(holder[key], entry.length, entry));
        // Black and Red replaced their array's non-finite floats before the store; a JSON source's text only becomes a
        // number in the variable, so it is replaced in the storage, before the one setter call below.
        const value = holder[key];
        this._ReplaceNonFiniteElements(value, entry.length, entry.name);
        if (entry.isProperty) holder[key] = value;
    }

    /**
     * Reads a double member.
     *
     * @adapted a holder and key stand in for `Be::Var*`; a non-finite number reads as 0, because those in client files are authoring errors
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertyDouble(holder, key, entry)
    {
        this._AssignFinite(entry, holder, key, this.ReadValue__Double(entry));
    }

    /**
     * Reads a boolean member.
     *
     * @adapted a holder and key stand in for `Be::Var*`
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertyBool(holder, key, entry)
    {
        this._Assign(entry, holder, key, this.ReadValue__Bool(entry));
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
     */
    HandlePropertyIRoot(holder, key, entry)
    {
        const value = holder[key];

        // Carbon casts the member to IList, IBlueDict, then IBlueStructureList (IRootReader.cpp:161-188). A list may be
        // held as a plain array and a dictionary as a Map, which cannot be cast, so the row's iid and collection say
        // which those are; a structure list is cast.
        if (entry.iid === "IList")
        {
            if (value === null || value === undefined || BeClasses.QueryThisInterface(value, IList, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) === null)
            {
                this.ReadArray(holder, key, entry);
                return;
            }
            this.ReadList(value, entry);
        }
        else if (entry.iid === "IBlueDict")
        {
            this.ReadDict(holder, key, entry);
            return;
        }
        else if (entry.collection === "set")
        {
            this.ReadSet(holder, key, entry);
            return;
        }
        else if (value !== null && value !== undefined
            && BeClasses.QueryThisInterface(value, IBlueStructureList, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null)
        {
            this.ReadStructureList(value);
        }
        else if (entry.wrapped !== null)
        {
            // A wrapped member: the file holds an embedded object of the wrapper class, which translates the record
            // read into the member's storage.
            entry.wrapped.readWrapped(this.ReadEmbeddedRecord(entry), value);
            this._ReplaceNonFiniteElements(value, entry.length, entry.name);
        }
        else
        {
            if (value === null || value === undefined)
            {
                throw new IRootReaderException(`Embedded ${entry.name} has no existing storage`);
            }
            this.ReadIRoot(value);
        }

        // Carbon wrote into the member itself; a property takes it back through its setter.
        if (entry.isProperty) holder[key] = value;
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
     */
    HandlePropertyStdVector(holder, key, entry)
    {
        if (entry.edgeKind === null) this.ReadVariable(holder, key, entry);
        else this.ReadArray(holder, key, entry);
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
     */
    HandlePropertyVariable(holder, key, entry)
    {
        this.ReadVariable(holder, key, entry);
    }

    /**
     * Reads a reference member, checked against the class it declares.
     *
     * @adapted a holder and key stand in for `Be::Var*`, and there is no reference count to release
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     * @throws {IRootReaderException} When the object is not of the declared class.
     */
    HandlePropertyIRootPtr(holder, key, entry)
    {
        const obj = this.ReadIRootClass(holder, key, entry);

        if (obj !== null && !this.IsAccepted(obj, entry))
        {
            throw new IRootReaderException("Incorrect type for member");
        }

        holder[key] = obj;
    }

    /**
     * Reads a weak reference member, checked against the class it declares.
     *
     * @adapted a holder and key stand in for `Be::Var*`, and a weak member is a plain reference
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     * @throws {IRootReaderException} When the object is not of the declared class.
     */
    HandlePropertyIRootWeakRef(holder, key, entry)
    {
        const obj = this.ReadIRootClass(holder, key, entry);

        if (obj !== null && !this.IsAccepted(obj, entry))
        {
            throw new IRootReaderException("Incorrect type for member");
        }

        holder[key] = obj;
    }

    /**
     * Reads a string member.
     *
     * @adapted a holder and key stand in for `Be::Var*`
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertyCString(holder, key, entry)
    {
        this._Assign(entry, holder, key, this.ReadString(entry));
    }

    /**
     * Reads a string member.
     *
     * @adapted a holder and key stand in for `Be::Var*`
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertyStdString(holder, key, entry)
    {
        this._Assign(entry, holder, key, this.ReadString(entry));
    }

    /**
     * Reads a wide string member; a null string leaves the member as it was.
     *
     * @adapted a holder and key stand in for `Be::Var*`; the null test is the member's variable's, where the value is
     *   stored (BlueVariable.convertFromCarbon__STDWSTRING)
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertyStdWString(holder, key, entry)
    {
        this._Assign(entry, holder, key, this.ReadWString(entry));
    }

    /**
     * Reads a wide string member.
     *
     * @adapted a holder and key stand in for `Be::Var*`
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertyWCString(holder, key, entry)
    {
        this._Assign(entry, holder, key, this.ReadWString(entry));
    }

    /**
     * Reads a signed 64-bit member.
     *
     * @adapted a holder and key stand in for `Be::Var*`; JavaScript stores it as a number while it is exact
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertyInt64(holder, key, entry)
    {
        this._Assign(entry, holder, key, this.ReadValue__Int64(entry));
    }

    /**
     * Reads an unsigned 64-bit member.
     *
     * @adapted a holder and key stand in for `Be::Var*`; JavaScript stores it as a number while it is exact
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertyUInt64(holder, key, entry)
    {
        this._Assign(entry, holder, key, this.ReadValue__UInt64(entry));
    }

    /**
     * Empty in Carbon too (IRootReader.cpp:285-288): HandleAttribute handles a binary block itself.
     *
     * @implemented
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertyBinaryBlock(holder, key, entry)
    {
    }

    /**
     * Reads a shared string member.
     *
     * @adapted a holder and key stand in for `Be::Var*`; JavaScript strings are already shared
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertySharedString(holder, key, entry)
    {
        this._Assign(entry, holder, key, this.ReadString(entry));
    }

    /**
     * Reads a shared wide string member.
     *
     * @adapted a holder and key stand in for `Be::Var*`; JavaScript strings are already shared
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    HandlePropertySharedStringW(holder, key, entry)
    {
        this._Assign(entry, holder, key, this.ReadWString(entry));
    }

    /**
     * Finds a PERSIST member by name.
     *
     * @adapted one compiled lookup per class stands in for Carbon's walk of the member tables, and JavaScript has no
     * offset to return
     * @param {string} name The attribute's name.
     * @param {object} type The class.
     * @returns {object|null} The member's compiled entry, or null.
     */
    FindEntry(name, type)
    {
        return (ClassInfo.allowsImposters(this.allowedOrigins) ? type.entriesWithOurs : type.entries).get(name) ?? null;
    }

    /**
     * `ReadValue( int64_t& )`.
     *
     * @abstract
     * @param {object} entry The member's compiled entry.
     * @returns {bigint} The value.
     */
    ReadValue__Int64(entry) {}

    /**
     * `ReadValue( uint64_t& )`.
     *
     * @abstract
     * @param {object} entry The member's compiled entry.
     * @returns {bigint} The value.
     */
    ReadValue__UInt64(entry) {}

    /**
     * `ReadValue( uint32_t& )`.
     *
     * @abstract
     * @param {object} entry The member's compiled entry.
     * @returns {number} The value.
     */
    ReadValue__UInt32(entry) {}

    /**
     * `ReadValue( int32_t& )`.
     *
     * @abstract
     * @param {object} entry The member's compiled entry.
     * @returns {number} The value.
     */
    ReadValue__Int32(entry) {}

    /**
     * `ReadValue( uint16_t& )`.
     *
     * @abstract
     * @param {object} entry The member's compiled entry.
     * @returns {number} The value.
     */
    ReadValue__UInt16(entry) {}

    /**
     * A uint16 read as signed: Carbon's member type gives the sign.
     *
     * @abstract
     * @param {object} entry The member's compiled entry.
     * @returns {number} The value.
     */
    ReadValue__Int16(entry) {}

    /**
     * `ReadValue( uint8_t& )`.
     *
     * @abstract
     * @param {object} entry The member's compiled entry.
     * @returns {number} The value.
     */
    ReadValue__UInt8(entry) {}

    /**
     * A uint8 read as signed: Carbon's member type gives the sign.
     *
     * @abstract
     * @param {object} entry The member's compiled entry.
     * @returns {number} The value.
     */
    ReadValue__Int8(entry) {}

    /**
     * `ReadValue( bool& )`.
     *
     * @abstract
     * @param {object} entry The member's compiled entry.
     * @returns {boolean} The value.
     */
    ReadValue__Bool(entry) {}

    /**
     * `ReadValue( float& )`.
     *
     * @abstract
     * @param {object} entry The member's compiled entry.
     * @returns {number} The value.
     */
    ReadValue__Float(entry) {}

    /**
     * `ReadValue( double& )`.
     *
     * @abstract
     * @param {object} entry The member's compiled entry.
     * @returns {number} The value.
     */
    ReadValue__Double(entry) {}

    /**
     * The next string.
     *
     * @abstract
     * @param {object} entry The member's compiled entry.
     * @returns {string} The value.
     */
    ReadString(entry) {}

    /**
     * The next wide string.
     *
     * @abstract
     * @param {object} entry The member's compiled entry.
     * @returns {string} The value.
     */
    ReadWString(entry) {}

    /**
     * @abstract
     * @param {object} customPersist The object as ICustomPersist.
     * @param {string} propertyName The block's member name.
     */
    ReadBinaryBlock(customPersist, propertyName) {}

    /**
     * `ReadFloatArray( float* values, size_t numValues )`: the next float array, in this reader's form, for the
     * handler to store (`_Assign`).
     *
     * @adapted returns the array read instead of filling `values`, the member's current storage: a stream reader
     *   decodes into its own array (`_FloatArray`), a values reader returns its source
     * @abstract
     * @param {Float32Array} values The member's current array.
     * @param {number} count Number of floats.
     * @param {object} entry The member's compiled entry.
     * @returns {*} The float array read.
     */
    ReadFloatArray(values, count, entry) {}

    /**
     * @abstract
     * @param {object} list The object as IList.
     * @param {object} entry The member's compiled entry.
     */
    ReadList(list, entry) {}

    /**
     * A member holding a plain array instead of an IList.
     *
     * @abstract
     * @param {object} holder The object holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    ReadArray(holder, key, entry) {}

    /**
     * A member holding a JavaScript Set.
     *
     * @abstract
     * @param {object} holder The object holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    ReadSet(holder, key, entry) {}

    /**
     * @adapted a member's dictionary is a JavaScript Map, which there may be none of yet
     * @abstract
     * @param {object} holder The object holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     */
    ReadDict(holder, key, entry) {}

    /**
     * @abstract
     * @param {import("../exposure/IBlueStructureList.js").IBlueStructureList} structureList The list the member holds.
     */
    ReadStructureList(structureList) {}

    /**
     * Reads a wrapped member's embedded object as a plain record of the members the file holds, by the wrapper
     * class's rows, each format by its own encoding; members the file omits are absent.
     *
     * Ours: Carbon reads the embedded object into the wrapper object it holds (ReadIRoot); ours holds the wrapper's
     * storage, so the record is handed to the wrapper class's `readWrapped`.
     *
     * @abstract
     * @param {object} entry The member's compiled entry; `entry.wrapped` is the wrapper class.
     * @returns {object} The record, member name to value.
     */
    ReadEmbeddedRecord(entry) {}

    /**
     * @abstract
     * @param {object} obj The embedded object.
     */
    ReadIRoot(obj) {}

    /**
     * @abstract
     * @param {object} holder Where the object goes: DictReader binds a forward reference there.
     * @param {string|number} key The object's place in the holder.
     * @param {object} entry The member's compiled entry.
     * @returns {object|null} The next object.
     */
    ReadIRootClass(holder, key, entry) {}

    /**
     * A member whose VARTYPE Carbon's readers have no handler for (`HandlePropertyVariable`). A stream reader has no
     * form for one, so it refuses it as Carbon's HandleAttribute does (IRootReader.cpp:92-99); DictReader reads it.
     *
     * Ours: see `HandlePropertyVariable`.
     *
     * @param {object} holder The object or array holding the member.
     * @param {string|number} key The member's place in the holder.
     * @param {object} entry The member's compiled entry.
     * @throws {IRootReaderException} Always.
     */
    ReadVariable(holder, key, entry)
    {
        throw new IRootReaderException(`Invalid attribute type: ${entry.name}`);
    }
}

const handlers = IRootReaderBase.propertyHandlers;
const prototype = IRootReaderBase.prototype;

handlers[VARTYPE.LONG] = prototype.HandlePropertyLong;
handlers[VARTYPE.ULONG] = prototype.HandlePropertyULong;
handlers[VARTYPE.FLOAT] = prototype.HandlePropertyFloat;
handlers[VARTYPE.DOUBLE] = prototype.HandlePropertyDouble;
handlers[VARTYPE.BOOL] = prototype.HandlePropertyBool;
handlers[VARTYPE.IROOT] = prototype.HandlePropertyIRoot;
handlers[VARTYPE.IROOTPTR] = prototype.HandlePropertyIRootPtr;
handlers[VARTYPE.IROOTWEAKREF] = prototype.HandlePropertyIRootWeakRef;
handlers[VARTYPE.CSTRING] = prototype.HandlePropertyCString;
handlers[VARTYPE.INT64] = prototype.HandlePropertyInt64;
handlers[VARTYPE.UINT64] = prototype.HandlePropertyUInt64;
handlers[VARTYPE.REFERENCE] = prototype.HandlePropertyCString;
handlers[VARTYPE.WCSTRING] = prototype.HandlePropertyWCString;
handlers[VARTYPE.WREFERENCE] = prototype.HandlePropertyWCString;
handlers[VARTYPE.FLOATARRAY] = prototype.HandlePropertyFloatArray;
handlers[VARTYPE.STDSTRING] = prototype.HandlePropertyStdString;
handlers[VARTYPE.STDWSTRING] = prototype.HandlePropertyStdWString;
handlers[VARTYPE.BYTE] = prototype.HandlePropertyByte;
handlers[VARTYPE.SHORT] = prototype.HandlePropertyShort;
handlers[VARTYPE.SHAREDSTRING] = prototype.HandlePropertySharedString;
handlers[VARTYPE.SHAREDSTRINGW] = prototype.HandlePropertySharedStringW;
handlers[VARTYPE.STD_VECTOR] = prototype.HandlePropertyStdVector;
// Ours: the VARTYPEs only values carry (HandlePropertyVariable).
for (const type of [ VARTYPE.PYOBJECTPTR, VARTYPE.DOUBLEARRAY, VARTYPE.INTARRAY, VARTYPE.INT8ARRAY, VARTYPE.UINT8ARRAY,
    VARTYPE.UINT8CLAMPEDARRAY, VARTYPE.INT16ARRAY, VARTYPE.UINT16ARRAY, VARTYPE.UINT32ARRAY, VARTYPE.VALUES, VARTYPE.VALUESMAP ])
{
    handlers[type] = prototype.HandlePropertyVariable;
}
