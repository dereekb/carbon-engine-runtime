// Source: blue/src/IRootReader.h:55-123 (IRootReaderBase)
// Source: blue/src/IRootReader.cpp:11-321 (the property handler table, HandleAttribute, the handlers, FindEntry)
//
// The base every reader shares: it finds a member's row, then hands the member to the handler for the row's type,
// which reads the value through the format's Read* methods. No BLUE_STATS_ZONE is ported (:306): it times a zone
// for Carbon's profiler, and JavaScript has none.
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { IList } from "../../npm/dist/blue/exposure/IList.js";
import { IBlueStructureList } from "../../npm/dist/blue/exposure/IBlueStructureList.js";
import { ICustomPersist } from "../../npm/dist/blue/exposure/ICustomPersist.js";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import { beMapMemberOffset } from "../../npm/dist/global/blueexposure/blueUtil.js";
import { BlueVariable } from "../../npm/dist/global/blueexposure/BlueVariable.js";
import { meta } from "../../npm/dist/global/blueexposure/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";
import { VARTYPE, EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";
import { IBlueDict } from "./IBlueDict.js";
import { IRootReaderException } from "./IRootReaderException.js";
import { InvalidAttributeException } from "./InvalidAttributeException.js";

const BEQI_SILENT = BlueClasses.BLUEQIOPT.BEQI_SILENT;

/**
 * `IRootReaderBase`: what every reader shares, handling one attribute of an object by its type.
 *
 * Carbon: IRootReaderBase (blue/src/IRootReader.h:55-123)
 *
 * @carbon
 * @adapted Carbon's handlers write the member's storage through a `Be::Var*`; ours give the value read to the member's
 *   BlueVariable (the method `_convertFromName` names), which stores it. A handler takes the holder and key
 *   `beMapMemberOffset` gives, where Carbon takes the `Be::Var*`.
 */
export class IRootReaderBase
{
  /**
   * Ours: the name of the BlueVariable method that stores a value read, for the form the values read are in.
   * Carbon's readers write storage directly.
   *
   * @type {string}
   */
  _convertFromName = "ConvertFromCarbon";

  /**
   * Ours: the name of the BlueVariable method that gives a member's stored value in the form the values read are in,
   * for a read that fills the member's current value.
   *
   * @type {string}
   */
  _convertToName = "ConvertToCarbon";

  /**
   * `HandleAttribute(attributeName, instance, notify)`: reads one attribute of `instance`, then tells `notify` when
   * the row has NOTIFY.
   *
   * Carbon: IRootReaderBase::HandleAttribute (blue/src/IRootReader.cpp:57-119)
   *
   * @adapted JavaScript catches by type with a test of the error's class, where C++ catches `IRootReaderException`;
   *   `notify.OnModified` takes the member's stored key, as our INotify does, where Carbon passes the `Be::Var*`.
   * @param {string} attributeName The attribute's name.
   * @param {object} instance The object.
   * @param {object|null} notify The object's INotify, or null.
   * @returns {void}
   * @throws {InvalidAttributeException} When the class persists no member of that name.
   * @throws {IRootReaderException} When the row's type has no handler, or the handler fails.
   */
  _HandleAttribute(attributeName, instance, notify)
  {
    const ci = instance.ClassType();

    const entry = this._FindEntry(attributeName, ci);

    if (entry === null)
    {
      throw new InvalidAttributeException("Invalid attribute: " + attributeName);
    }
    const holder = beMapMemberOffset(instance, entry);
    const key = entry.slot;

    if (entry.type > VARTYPE.VARTYPE_MAX)
    {
      throw new IRootReaderException("Invalid attribute type: " + attributeName);
    }
    else if (entry.type === VARTYPE.BINARYBLOCK)
    {
      // Support for generic binary blocks: the instance decodes them, when it implements the interface (:80-83).
      const customPersist = instance.QueryInterface(ICustomPersist, BEQI_SILENT);
      if (customPersist !== null)
      {
        this._ReadBinaryBlock(customPersist, attributeName);
      }
    }
    else
    {
      const func = propertyHandlers[entry.type];

      if (func === null)
      {
        throw new IRootReaderException("Invalid attribute type: " + attributeName);
      }

      // Call the property handler
      try
      {
        func.call(this, holder, key, entry);
      }
      catch (exc)
      {
        // @adapted JavaScript catches every error; testing its class is C++'s catch of IRootReaderException.
        if (!(exc instanceof IRootReaderException)) throw exc;
        throw new IRootReaderException(attributeName + ": " + exc.message);
      }
    }

    if (notify !== null && (entry.editFlags & EDITFLAGS.NOTIFY))
    {
      notify.OnModified(entry.key);
    }
  }

  /**
   * `HandlePropertyInt64(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyInt64 (blue/src/IRootReader.cpp:275-278)
   *
   * @adapted BlueVariable stores the value (class)
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyInt64(holder, key, entry)
  {
    this._Store(entry, holder, key, this._ReadValue__Int64());
  }

  /**
   * `HandlePropertyUInt64(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyUInt64 (blue/src/IRootReader.cpp:280-283)
   *
   * @adapted BlueVariable stores the value (class)
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyUInt64(holder, key, entry)
  {
    this._Store(entry, holder, key, this._ReadValue__UInt64());
  }

  /**
   * `HandlePropertyWCString(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyWCString (blue/src/IRootReader.cpp:270-273)
   *
   * @adapted BlueVariable stores the value (class); a string needs no copy (`CCP_WSTRDUP`)
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyWCString(holder, key, entry)
  {
    this._Store(entry, holder, key, this._ReadWString());
  }

  /**
   * `HandlePropertyStdWString(var, entry)`: the member keeps its value when the file holds none.
   *
   * Carbon: IRootReaderBase::HandlePropertyStdWString (blue/src/IRootReader.cpp:260-268)
   *
   * @adapted BlueVariable stores the value (class)
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyStdWString(holder, key, entry)
  {
    const wcharPtr = this._ReadWString();
    if (wcharPtr !== null)
    {
      this._Store(entry, holder, key, wcharPtr);
    }
  }

  /**
   * `HandlePropertyStdString(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyStdString (blue/src/IRootReader.cpp:253-258)
   *
   * @adapted BlueVariable stores the value (class)
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyStdString(holder, key, entry)
  {
    this._Store(entry, holder, key, this._ReadString());
  }

  /**
   * `HandlePropertyCString(var, entry)`, also REFERENCE's handler.
   *
   * Carbon: IRootReaderBase::HandlePropertyCString (blue/src/IRootReader.cpp:248-251)
   *
   * @adapted BlueVariable stores the value (class); a string needs no copy (`CCP_STRDUP`)
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyCString(holder, key, entry)
  {
    this._Store(entry, holder, key, this._ReadString());
  }

  /**
   * `HandlePropertyIRootPtr(var, entry)`: reads the object a member points to, which must have the row's interface.
   *
   * Carbon: IRootReaderBase::HandlePropertyIRootPtr (blue/src/IRootReader.cpp:190-214)
   *
   * @adapted BlueVariable stores the value (class); the row's IID is its interface's registered name, so the interface
   *   is the class registered under it
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @throws {IRootReaderException} When the object does not have the row's interface.
   */
  _HandlePropertyIRootPtr(holder, key, entry)
  {
    // First, we must check to see if there is an object already in the slot and remove it properly (:192-193)
    if (holder[key] !== null)
    {
      holder[key].Unlock();
    }

    const obj = this._ReadIRootClass();
    if (obj !== null)
    {
      // Carbon's QueryInterface writes the member, null when the object lacks the interface (:203).
      const typedObj = obj.QueryInterface(entry.iid === null ? IRoot : BeClasses.GetClassRegistration(entry.iid).type, BEQI_SILENT);
      this._Store(entry, holder, key, typedObj);
      if (typedObj === null)
      {
        throw new IRootReaderException("Incorrect type for member");
      }
      obj.Unlock();
    }
    else
    {
      this._Store(entry, holder, key, null);
    }
  }

  /**
   * `HandlePropertyIRootWeakRef(var, entry)`: reads the object a weak member refers to, which must have the row's
   * interface.
   *
   * Carbon: IRootReaderBase::HandlePropertyIRootWeakRef (blue/src/IRootReader.cpp:216-246)
   *
   * @adapted BlueVariable stores the value (class); the row's IID is its interface's registered name
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @throws {IRootReaderException} When the object does not have the row's interface.
   */
  _HandlePropertyIRootWeakRef(holder, key, entry)
  {
    const obj = this._ReadIRootClass();
    if (obj !== null)
    {
      // Typed assignment
      const typedObj = obj.QueryInterface(entry.iid === null ? IRoot : BeClasses.GetClassRegistration(entry.iid).type, BEQI_SILENT);

      if (typedObj === null)
      {
        throw new IRootReaderException("Incorrect type for member");
      }

      this._Store(entry, holder, key, obj);

      // The reference map keeps the object alive until the whole structure is read (:235-239).
      obj.Unlock();
    }
    else
    {
      this._Store(entry, holder, key, null);
    }
  }

  /**
   * `HandlePropertyIRoot(var, entry)`: an embedded member, read as a list, a dictionary, a structure list or an
   * object, whichever it casts to.
   *
   * Carbon: IRootReaderBase::HandlePropertyIRoot (blue/src/IRootReader.cpp:161-188)
   *
   * @adapted `BlueCastPtr` is `QueryThisInterface` on the member (class); a wrapped math member, which holds our storage
   *   in place of Carbon's embedded wrapper object, is read by the format as it holds it (`_ReadWrapped`)
   *   (27 November ruling: the wrapper class is never instantiated)
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyIRoot(holder, key, entry)
  {
    const member = holder[key];
    const list = BeClasses.QueryThisInterface(member, IList, member.constructor, BEQI_SILENT);
    if (list !== null)
    {
      this._ReadList(list);
    }
    else
    {
      const dict = BeClasses.QueryThisInterface(member, IBlueDict, member.constructor, BEQI_SILENT);
      if (dict !== null)
      {
        this._ReadDict(dict);
      }
      else
      {
        const structureList = BeClasses.QueryThisInterface(member, IBlueStructureList, member.constructor, BEQI_SILENT);
        if (structureList !== null)
        {
          this._ReadStructureList(structureList);
        }
        else if (entry.wrapped !== null)
        {
          // A wrapped math member, which holds our storage in place of Carbon's embedded wrapper object: the format
          // reads it as it holds it (27 November ruling).
          this._ReadWrapped(entry, holder, key);
          const storage = holder[key];
          for (let i = 0; i < storage.length; i++)
          {
            storage[i] = IRootReaderBase.finiteOrZero(storage[i], entry);
          }
        }
        else
        {
          this._ReadIRoot(member);
        }
      }
    }
  }

  /**
   * `HandlePropertyBool(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyBool (blue/src/IRootReader.cpp:156-159)
   *
   * @adapted BlueVariable stores the value (class)
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyBool(holder, key, entry)
  {
    this._Store(entry, holder, key, this._ReadValue__Bool());
  }

  /**
   * `HandlePropertyDouble(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyDouble (blue/src/IRootReader.cpp:151-154)
   *
   * @adapted BlueVariable stores the value (class); a non-finite number reads as 0 (non-carbon-extensions.md,
   *   "Non-finite numbers read as 0")
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyDouble(holder, key, entry)
  {
    this._Store(entry, holder, key, IRootReaderBase.finiteOrZero(this._ReadValue__Double(), entry));
  }

  /**
   * `HandlePropertyFloatArray(var, entry)`: reads the row's count of floats.
   *
   * Carbon: IRootReaderBase::HandlePropertyFloatArray (blue/src/IRootReader.cpp:146-149)
   *
   * @adapted the format fills a copy of the member's floats, which BlueVariable then stores, where Carbon's fills the
   *   member in place; so a format that reads fewer floats leaves the rest as they were, as Carbon's does. A non-finite
   *   number reads as 0 (non-carbon-extensions.md, "Non-finite numbers read as 0")
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyFloatArray(holder, key, entry)
  {
    const values = Array.from(entry.variable[this._convertToName](entry, holder[key])); // alloc: the member's floats, filled
    this._ReadFloatArray(values, entry.GetFloatArraySize());
    for (let i = 0; i < values.length; i++)
    {
      values[i] = IRootReaderBase.finiteOrZero(values[i], entry);
    }
    this._Store(entry, holder, key, values);
  }

  /**
   * `HandlePropertyFloat(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyFloat (blue/src/IRootReader.cpp:141-144)
   *
   * @adapted BlueVariable stores the value (class); a non-finite number reads as 0 (non-carbon-extensions.md,
   *   "Non-finite numbers read as 0")
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyFloat(holder, key, entry)
  {
    this._Store(entry, holder, key, IRootReaderBase.finiteOrZero(this._ReadValue__Float(), entry));
  }

  /**
   * `HandlePropertyShort(var, entry)`: `Be::Var::mShort` is a `uint16_t`.
   *
   * Carbon: IRootReaderBase::HandlePropertyShort (blue/src/IRootReader.cpp:136-139)
   *
   * @adapted BlueVariable stores the value (class)
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyShort(holder, key, entry)
  {
    this._Store(entry, holder, key, this._ReadValue__UInt16());
  }

  /**
   * `HandlePropertyByte(var, entry)`: `Be::Var::mByte` is a `uint8_t`.
   *
   * Carbon: IRootReaderBase::HandlePropertyByte (blue/src/IRootReader.cpp:131-134)
   *
   * @adapted BlueVariable stores the value (class)
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyByte(holder, key, entry)
  {
    this._Store(entry, holder, key, this._ReadValue__UInt8());
  }

  /**
   * `HandlePropertyLong(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyLong (blue/src/IRootReader.cpp:121-124)
   *
   * @adapted BlueVariable stores the value (class)
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyLong(holder, key, entry)
  {
    this._Store(entry, holder, key, this._ReadValue__Int32());
  }

  /**
   * `HandlePropertyULong(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyULong (blue/src/IRootReader.cpp:126-129)
   *
   * @adapted BlueVariable stores the value (class)
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyULong(holder, key, entry)
  {
    this._Store(entry, holder, key, this._ReadValue__UInt32());
  }

  /**
   * `HandlePropertyBinaryBlock(var, entry)`: empty in Carbon, and no table entry reaches it; `HandleAttribute`
   * handles a binary block itself.
   *
   * Carbon: IRootReaderBase::HandlePropertyBinaryBlock (blue/src/IRootReader.cpp:285-288)
   *
   * @implemented
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyBinaryBlock(holder, key, entry)
  {
  }

  /**
   * `HandlePropertySharedString(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertySharedString (blue/src/IRootReader.cpp:290-295)
   *
   * @adapted BlueVariable stores the value (class); a JavaScript string is already shared
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertySharedString(holder, key, entry)
  {
    this._Store(entry, holder, key, this._ReadString());
  }

  /**
   * `HandlePropertySharedStringW(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertySharedStringW (blue/src/IRootReader.cpp:297-302)
   *
   * @adapted BlueVariable stores the value (class); a JavaScript string is already shared
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertySharedStringW(holder, key, entry)
  {
    this._Store(entry, holder, key, this._ReadWString());
  }

  /**
   * `FindEntry(name, type, offs)`: the first persisted row of that name, in the class and then each class it chains
   * to.
   *
   * Carbon: IRootReaderBase::FindEntry (blue/src/IRootReader.cpp:304-321)
   *
   * @adapted the class's persisted rows by name are ClassInfo's table, built once from the same walk up the chain;
   *   Carbon walks the chain on each lookup. JavaScript has no member offsets, so `offs` goes (`beMapMemberOffset`
   *   finds the holder). `includeImposters` is ours: the base never passes it, and only Graph's reader asks for our
   *   exposed (BLUE_IMPOSTER) rows
   * @param {string} name The member's name.
   * @param {object} type The class's ClassInfo.
   * @param {boolean} [includeImposters=false] Whether our exposed rows (BLUE_IMPOSTER) are found too, as Carbon's are.
   * @returns {object|null} The row, or null.
   */
  _FindEntry(name, type, includeImposters = false)
  {
    const entry = (includeImposters ? type.entriesWithOurs : type.entries).get(name);
    return entry === undefined ? null : entry;
  }

  /**
   * Ours: gives a value read to the member's BlueVariable, which stores it.
   *
   * @param {object} entry The member's row.
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {*} value The value, in the form `_convertFromName` names.
   * @returns {void}
   * @throws {IRootReaderException} When the member's type does not take the value.
   */
  _Store(entry, holder, key, value)
  {
    if (!entry.variable[this._convertFromName](entry, holder, key, value))
    {
      throw new IRootReaderException("Incorrect type for member");
    }
  }

  /**
   * Ours: a value read, or 0 for a non-finite number, given as a number or as one of the JSON form's texts for one
   * ("NaN", "Infinity", "-Infinity"), logged (non-carbon-extensions.md, "Non-finite numbers read as 0"). Any other value
   * passes on, for the member's BlueVariable to take or refuse.
   *
   * @param {*} value The value read.
   * @param {object} entry The member's row.
   * @returns {*} The value, or 0.
   */
  static finiteOrZero(value, entry)
  {
    if (typeof value === "number" ? Number.isFinite(value) : !BlueVariable.nonFiniteText.has(value)) return value;
    CcpLog.CCP_LOGWARN("Non-finite number in %s, read as 0", entry.name);
    return 0;
  }

  /**
   * `ReadValue(int64_t& dst)`.
   *
   * @abstract
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The value.
   */
  _ReadValue__Int64() {}

  /**
   * `ReadValue(uint64_t& dst)`.
   *
   * @abstract
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The value.
   */
  _ReadValue__UInt64() {}

  /**
   * `ReadValue(uint32_t& dst)`.
   *
   * @abstract
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The value.
   */
  _ReadValue__UInt32() {}

  /**
   * `ReadValue(int32_t& dst)`.
   *
   * @abstract
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The value.
   */
  _ReadValue__Int32() {}

  /**
   * `ReadValue(uint16_t& dst)`.
   *
   * @abstract
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The value.
   */
  _ReadValue__UInt16() {}

  /**
   * `ReadValue(uint8_t& dst)`.
   *
   * @abstract
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The value.
   */
  _ReadValue__UInt8() {}

  /**
   * `ReadValue(bool& dst)`.
   *
   * @abstract
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The value.
   */
  _ReadValue__Bool() {}

  /**
   * `ReadValue(float& dst)`.
   *
   * @abstract
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The value.
   */
  _ReadValue__Float() {}

  /**
   * `ReadValue(double& dst)`.
   *
   * @abstract
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The value.
   */
  _ReadValue__Double() {}

  /**
   * `ReadString()`.
   *
   * @abstract
   * @returns {*} The string.
   */
  _ReadString() {}

  /**
   * `ReadWString()`.
   *
   * @abstract
   * @returns {*} The string, or null.
   */
  _ReadWString() {}

  /**
   * `ReadBinaryBlock(instance, propertyName)`: hands a binary block to the instance's ICustomPersist.
   *
   * @abstract
   * @param {object} instance The instance's ICustomPersist.
   * @param {string} propertyName The member's name.
   * @returns {void}
   */
  _ReadBinaryBlock(instance, propertyName) {}

  /**
   * `ReadFloatArray(mFloat, count)`: fills the first `count` of `mFloat`.
   *
   * @abstract
   * @param {Array<*>} mFloat The floats filled: a copy of the member's, which the base then stores.
   * @param {number} count The number of floats.
   * @returns {void}
   */
  _ReadFloatArray(mFloat, count) {}

  /**
   * `ReadList(list)`: fills a list member.
   *
   * @abstract
   * @param {object} list The list.
   * @returns {void}
   */
  _ReadList(list) {}

  /**
   * `ReadDict(dict)`: fills a dictionary member.
   *
   * @abstract
   * @param {object} dict The dictionary.
   * @returns {void}
   */
  _ReadDict(dict) {}

  /**
   * `ReadStructureList(structureList)`: fills a structure list member.
   *
   * @abstract
   * @param {object} structureList The structure list.
   * @returns {void}
   */
  _ReadStructureList(structureList) {}

  /**
   * `ReadIRoot(obj)`: reads an embedded object's members.
   *
   * @abstract
   * @param {object} obj The object.
   * @returns {void}
   */
  _ReadIRoot(obj) {}

  /**
   * `ReadIRootClass()`: creates and reads the object the file holds next.
   *
   * @abstract
   * @returns {object|null} The object, or null.
   */
  _ReadIRootClass() {}

  /**
   * Ours: reads a wrapped math member, which holds our storage in place of Carbon's embedded wrapper object, as the
   * format holds it: Black and Red read the embedded wrapper object's record and give it to the wrapper's
   * `readWrapped`; Graph reads the storage form through the row's BlueVariable (27 November ruling: the wrapper class
   * is never instantiated, and Graph writes matrices flat).
   *
   * @abstract
   * @param {object} entry The wrapped member's row (`entry.wrapped` is the wrapper class).
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @returns {void}
   */
  _ReadWrapped(entry, holder, key) {}
}

for (const method of [
  "_ReadValue__Int64", "_ReadValue__UInt64", "_ReadValue__UInt32", "_ReadValue__Int32", "_ReadValue__UInt16",
  "_ReadValue__UInt8", "_ReadValue__Bool", "_ReadValue__Float", "_ReadValue__Double", "_ReadString", "_ReadWString",
  "_ReadBinaryBlock", "_ReadFloatArray", "_ReadList", "_ReadDict", "_ReadStructureList", "_ReadIRoot", "_ReadIRootClass",
  "_ReadWrapped"
])
{
  meta.decorateMethod(IRootReaderBase, method, be.abstract);
}

/**
 * `s_propertyHandlers`, by VARTYPE, as `PropertyHandlerTableSetup` fills it (blue/src/IRootReader.cpp:14-47).
 *
 * @type {Array<Function|null>}
 */
const propertyHandlers = new Array(VARTYPE.VARTYPE_MAX + 1).fill(null);
propertyHandlers[VARTYPE.LONG] = IRootReaderBase.prototype._HandlePropertyLong;
propertyHandlers[VARTYPE.ULONG] = IRootReaderBase.prototype._HandlePropertyULong;
propertyHandlers[VARTYPE.FLOAT] = IRootReaderBase.prototype._HandlePropertyFloat;
propertyHandlers[VARTYPE.DOUBLE] = IRootReaderBase.prototype._HandlePropertyDouble;
propertyHandlers[VARTYPE.BOOL] = IRootReaderBase.prototype._HandlePropertyBool;
propertyHandlers[VARTYPE.IROOT] = IRootReaderBase.prototype._HandlePropertyIRoot;
propertyHandlers[VARTYPE.IROOTPTR] = IRootReaderBase.prototype._HandlePropertyIRootPtr;
propertyHandlers[VARTYPE.IROOTWEAKREF] = IRootReaderBase.prototype._HandlePropertyIRootWeakRef;
propertyHandlers[VARTYPE.CSTRING] = IRootReaderBase.prototype._HandlePropertyCString;
propertyHandlers[VARTYPE.INT64] = IRootReaderBase.prototype._HandlePropertyInt64;
propertyHandlers[VARTYPE.UINT64] = IRootReaderBase.prototype._HandlePropertyUInt64;
propertyHandlers[VARTYPE.REFERENCE] = IRootReaderBase.prototype._HandlePropertyCString;
propertyHandlers[VARTYPE.WCSTRING] = IRootReaderBase.prototype._HandlePropertyWCString;
propertyHandlers[VARTYPE.WREFERENCE] = IRootReaderBase.prototype._HandlePropertyWCString;
propertyHandlers[VARTYPE.FLOATARRAY] = IRootReaderBase.prototype._HandlePropertyFloatArray;
propertyHandlers[VARTYPE.STDSTRING] = IRootReaderBase.prototype._HandlePropertyStdString;
propertyHandlers[VARTYPE.STDWSTRING] = IRootReaderBase.prototype._HandlePropertyStdWString;
propertyHandlers[VARTYPE.BYTE] = IRootReaderBase.prototype._HandlePropertyByte;
propertyHandlers[VARTYPE.SHORT] = IRootReaderBase.prototype._HandlePropertyShort;
propertyHandlers[VARTYPE.SHAREDSTRING] = IRootReaderBase.prototype._HandlePropertySharedString;
propertyHandlers[VARTYPE.SHAREDSTRINGW] = IRootReaderBase.prototype._HandlePropertySharedStringW;
