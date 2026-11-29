// Source: blue/src/IRootWriter.h:18-90 (IRootWriter)
// Source: blue/src/IRootWriter.cpp:9-261 (the constructor, WriteMembers, WriteObjectToFile, WriteList, WriteDict)
// Source: blue/src/IRootWriter_Blue.cpp:6-12 (BLUE_DEFINE_ABSTRACT, the exposure)
//
// The base every writer shares: it decides what to write, and each writer says how. Always the Python build, so
// WriteStructureList is ported (BLUE_WITH_PYTHON, IRootWriter.h:76-78).
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { IList } from "../../npm/dist/blue/exposure/IList.js";
import { IBlueStructureList } from "../../npm/dist/blue/exposure/IBlueStructureList.js";
import { ICustomPersist } from "../../npm/dist/blue/exposure/ICustomPersist.js";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
import { IBlueObjectProxy } from "../../npm/dist/blue/interfaces/IBlueObjectProxy.js";
import { blue } from "../../npm/dist/blue/blue.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import { BlueMemberIterator } from "../../npm/dist/global/blueexposure/BlueMemberIterator.js";
import { meta } from "../../npm/dist/global/blueexposure/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";
import { VARTYPE, BLUE_FORMAT } from "../../npm/dist/global/consts/blue.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";
import { IBlueDict } from "./IBlueDict.js";
// WriteObjectToFile creates a MemStream by name, which this registers.
import "./MemStream.js";

const BEQI_SILENT = BlueClasses.BLUEQIOPT.BEQI_SILENT;

/**
 * `IRootWriter`: writes an object and what it holds to a stream; a writer says how each value is written.
 *
 * Carbon: IRootWriter (blue/src/IRootWriter.h:18-90)
 *
 * @adapted the values written come from the member's BlueVariable (`ConvertTo`, in `_blueFormat`), where Carbon's
 *   writer reads the member's storage; a `Be::Result<std::string>` is its message, null on success.
 */
export class IRootWriter extends IRoot
{
  /**
   * `m_fileName`: the file written, for messages.
   *
   * @type {string}
   */
  _fileName = "";

  /**
   * `m_skipDefaults`: when set (the default), members that equal the class's defaults are not written
   * (IRootWriter.cpp:9-12).
   *
   * @type {boolean}
   */
  _skipDefaults = true;

  /**
   * Ours: the `BLUE_FORMAT` a writer writes values in, as BlueVariable gives them. Carbon's writers read storage
   * directly.
   *
   * @type {number}
   */
  _blueFormat = BLUE_FORMAT.CARBON;

  /**
   * Empty, as Carbon's.
   *
   * Carbon: ~IRootWriter (blue/src/IRootWriter.h:25).
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
  }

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
   * `WriteObjectToStream(obj, stream)`: writes `obj` to the stream.
   *
   * @abstract
   * @param {object} obj The object.
   * @param {object} stream The stream (IBlueStream).
   * @returns {string|null} The error message, or null.
   */
  WriteObjectToStream(obj, stream) {}

  /**
   * `WriteMemberName(key)`.
   *
   * @abstract
   * @param {string} key The member's name.
   * @returns {void}
   */
  _WriteMemberName(key) {}

  /**
   * `WriteInt8(value)`.
   *
   * @abstract
   * @param {*} value The value.
   * @returns {void}
   */
  _WriteInt8(value) {}

  /**
   * `WriteInt16(value)`.
   *
   * @abstract
   * @param {*} value The value.
   * @returns {void}
   */
  _WriteInt16(value) {}

  /**
   * `WriteInt32(value)`.
   *
   * @abstract
   * @param {*} value The value.
   * @returns {void}
   */
  _WriteInt32(value) {}

  /**
   * `WriteUInt32(value)`.
   *
   * @abstract
   * @param {*} value The value.
   * @returns {void}
   */
  _WriteUInt32(value) {}

  /**
   * `WriteInt64(value)`.
   *
   * @abstract
   * @param {*} value The value.
   * @returns {void}
   */
  _WriteInt64(value) {}

  /**
   * `WriteUInt64(value)`.
   *
   * @abstract
   * @param {*} value The value.
   * @returns {void}
   */
  _WriteUInt64(value) {}

  /**
   * `WriteFloat(value)`.
   *
   * @abstract
   * @param {*} value The value.
   * @returns {void}
   */
  _WriteFloat(value) {}

  /**
   * `WriteFloatArray(values, numValues)`.
   *
   * @abstract
   * @param {*} values The values.
   * @param {number} numValues How many.
   * @returns {void}
   */
  _WriteFloatArray(values, numValues) {}

  /**
   * `WriteBinaryBlock(cPersist, propertyName)`: writes the bytes an ICustomPersist gives for a member.
   *
   * @abstract
   * @param {object} cPersist The object's ICustomPersist.
   * @param {string} propertyName The member's name.
   * @returns {void}
   */
  _WriteBinaryBlock(cPersist, propertyName) {}

  /**
   * `WriteDouble(value)`.
   *
   * @abstract
   * @param {*} value The value.
   * @returns {void}
   */
  _WriteDouble(value) {}

  /**
   * `WriteWChar(value)`: a wide string.
   *
   * @abstract
   * @param {*} value The string.
   * @returns {void}
   */
  _WriteWChar(value) {}

  /**
   * `WriteChar(value)`: a string.
   *
   * @abstract
   * @param {*} value The string.
   * @returns {void}
   */
  _WriteChar(value) {}

  /**
   * `WriteIRoot(const IRoot& instance, IRoot* defaultInstance)`: an embedded object, against its default.
   *
   * @abstract
   * @param {object} instance The object.
   * @param {object|null} defaultInstance The object it is compared with, or null.
   * @returns {void}
   */
  _WriteIRoot__DefaultInstance(instance, defaultInstance) {}

  /**
   * `WriteIRoot(const IRoot* instance)`: an object pointed to, which may be aliased.
   *
   * @abstract
   * @param {object|null} instance The object.
   * @returns {void}
   */
  _WriteIRoot(instance) {}

  /**
   * `WriteVectorBegin(size)`.
   *
   * @abstract
   * @param {number} size The number of items.
   * @returns {void}
   */
  _WriteVectorBegin(size) {}

  /**
   * `WriteVectorEnd(size)`.
   *
   * @abstract
   * @param {number} size The number of items.
   * @returns {void}
   */
  _WriteVectorEnd(size) {}

  /**
   * `WriteStructureList(structureList)` (BLUE_WITH_PYTHON).
   *
   * @abstract
   * @param {object} structureList The structure list.
   * @returns {void}
   */
  _WriteStructureList(structureList) {}

  /**
   * Ours: writes a wrapped math member, which holds our storage in place of Carbon's embedded wrapper object, as the
   * format holds it: Black and Red write the wrapper's record (`writeWrapped`) as an embedded object of the wrapper
   * class; Graph writes the storage form through the type system (27 November ruling: the wrapper class is never
   * instantiated, and Graph writes matrices flat).
   *
   * @abstract
   * @param {object} entry The wrapped member's row (`entry.wrapped` is the wrapper class).
   * @param {*} member The member's storage.
   * @param {*} defaultMember The default instance's storage, which `skipDefaults` compares with.
   * @returns {void}
   */
  _WriteWrapped(entry, member, defaultMember) {}

  /**
   * `WriteMembers(instance, defaultInstance)`: writes each persisted member of `instance`, skipping those equal to
   * `defaultInstance`'s when `m_skipDefaults` is set.
   *
   * Carbon: IRootWriter::WriteMembers (blue/src/IRootWriter.cpp:14-221)
   *
   * Bug (IRootWriter.cpp:213-220; Carbon known defect CE-260): a member it cannot write writes "Error" and returns
   * before the only `Unlock` of the comparison instance.
   *
   * @adapted a value comes from the member's BlueVariable (`ConvertTo`) where Carbon reads the member; an object
   *   member is the object itself in every format (BLUE_FORMAT.CARBON); a wrapped math member, which holds our storage
   *   in place of Carbon's embedded wrapper object, is written as its wrapper's record (27 November ruling). The error
   *   log names the class without a module, which a JavaScript class does not have.
   * @param {object} instance The object.
   * @param {object|null} defaultInstance The object it is compared with, or null for a new instance of its class.
   * @returns {void}
   */
  _WriteMembers(instance, defaultInstance)
  {
    const proxy = BeClasses.QueryThisInterface(instance, IBlueObjectProxy, instance.constructor, BEQI_SILENT);
    if (proxy !== null)
    {
      // Ensure the object behind the proxy is resident
      proxy.GetObject();
    }

    const classInfo = instance.ClassType();

    // An instance for the default values, not initialized: it is only compared with (:25-26).
    if (defaultInstance === null)
    {
      defaultInstance = BeClasses.CreateInstance(classInfo.classId);
    }
    else
    {
      defaultInstance.Lock();
    }

    const it = this._CreateMemberIterator(instance);

    for (; ; it.Next())
    {
      if (this._skipDefaults)
      {
        it.SkipEquals(defaultInstance);
      }

      if (it.Eof())
      {
        break;
      }

      const holder = it.Var();
      const entry = it.Entry();
      const type = it.Type();
      const key = entry.slot;

      const defaultHolder = it.Var(defaultInstance);
      if (entry.type === VARTYPE.BINARYBLOCK)
      {
        // Support for generic binary blocks: the instance encodes them, when it implements the interface (:58-61).
        const customPersist = instance.QueryInterface(ICustomPersist, BEQI_SILENT);
        if (customPersist !== null)
        {
          this._WriteBinaryBlock(customPersist, entry.name);
        }
        continue;
      }
      else
      {
        this._WriteMemberName(entry.name);
      }

      let ok = true;
      switch (entry.type)
      {
        case VARTYPE.LONG:
          this._WriteInt32(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]));
          break;
        case VARTYPE.ULONG:
          this._WriteUInt32(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]));
          break;
        case VARTYPE.BYTE:
          this._WriteInt8(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]));
          break;

        case VARTYPE.SHORT:
          this._WriteInt16(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]));
          break;

        case VARTYPE.FLOAT:
          this._WriteFloat(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]));
          break;

        case VARTYPE.FLOATARRAY:
          this._WriteFloatArray(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]), entry.GetFloatArraySize());
          break;

        case VARTYPE.DOUBLE:
          this._WriteDouble(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]));
          break;

        case VARTYPE.BOOL:
          this._WriteInt8(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]));
          break;

        case VARTYPE.IROOT:
          {
            const member = holder[key];
            const list = BeClasses.QueryThisInterface(member, IList, member.constructor, BEQI_SILENT);
            if (list !== null)
            {
              this._WriteList(list);
            }
            else
            {
              const dict = BeClasses.QueryThisInterface(member, IBlueDict, member.constructor, BEQI_SILENT);
              if (dict !== null)
              {
                this._WriteDict(dict);
              }
              else
              {
                const structureList = BeClasses.QueryThisInterface(member, IBlueStructureList, member.constructor, BEQI_SILENT);
                if (structureList !== null)
                {
                  this._WriteStructureList(structureList);
                }
                else if (entry.wrapped !== null)
                {
                  // A wrapped math member, which holds our storage in place of Carbon's embedded wrapper object: the
                  // format writes it as it holds it (27 November ruling).
                  this._WriteWrapped(entry, member, defaultHolder[key]);
                }
                else
                {
                  this._WriteIRoot__DefaultInstance(member, defaultHolder[key]);
                }
              }
            }
          }
          break;

        case VARTYPE.IROOTWEAKREF:
          this._WriteIRoot(entry.variable.ConvertTo(BLUE_FORMAT.CARBON, entry, holder[key]));
          break;

        case VARTYPE.IROOTPTR:
          this._WriteIRoot(entry.variable.ConvertTo(BLUE_FORMAT.CARBON, entry, holder[key]));
          break;

        case VARTYPE.CHARARRAY:
          ok = false; // WriteChar((const char*)var);
          break;

        case VARTYPE.CSTRING:
        case VARTYPE.REFERENCE:
          this._WriteChar(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]));
          break;

        case VARTYPE.STDSTRING:
          this._WriteChar(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]));
          break;

        case VARTYPE.STDWSTRING:
          this._WriteWChar(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]));
          break;

        case VARTYPE.WCSTRING:
        case VARTYPE.WREFERENCE:
          this._WriteWChar(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]));
          break;

        case VARTYPE.INT64:
          this._WriteInt64(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]));
          break;

        case VARTYPE.UINT64:
          this._WriteUInt64(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]));
          break;

        case VARTYPE.PYOBJECTPTR:
          ok = false; // WritePythonObject(var->mPyObject);
          break;

        case VARTYPE.SHAREDSTRING:
          this._WriteChar(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]));
          break;

        case VARTYPE.SHAREDSTRINGW:
          this._WriteWChar(entry.variable.ConvertTo(this._blueFormat, entry, holder[key]));
          break;

        default:
          CcpLog.CCP_LOGERR("Unknown blue type in member %s", entry.name);

          ok = false;
          break;
      }

      if (!ok)
      {
        CcpLog.CCP_LOGERR("Writer writing member '%s' of class %s", entry.name, type.classId);
        this._WriteChar("Error");
        // CE-260: returns without the comparison instance's Unlock, as Carbon's.
        return;
      }
    }
    defaultInstance.Unlock();
  }

  /**
   * Ours: the member iterator `WriteMembers` walks, over Carbon's rows. Graph's writer overrides it to walk our rows
   * too; it is the one seam Graph needs.
   *
   * @adapted `WriteMembers` constructs `BlueMemberIterator it( instance )` itself (IRootWriter.cpp:37)
   * @param {object} instance The object.
   * @returns {BlueMemberIterator} The iterator.
   */
  _CreateMemberIterator(instance)
  {
    return new BlueMemberIterator(instance);
  }

  /**
   * `WriteList(list)`: the list's objects, each of which may be aliased.
   *
   * Carbon: IRootWriter::WriteList (blue/src/IRootWriter.cpp:237-247)
   *
   * @implemented
   * @param {object} list The list (IList).
   * @returns {void}
   */
  _WriteList(list)
  {
    const n = list.GetSize();
    this._WriteVectorBegin(n);
    for (let i = 0; i < n; ++i)
    {
      const p = list.GetAt(i);
      this._WriteIRoot(p);
    }
    this._WriteVectorEnd(n);
  }

  /**
   * `WriteDict(dict)`: each entry's name, then its object.
   *
   * Carbon: IRootWriter::WriteDict (blue/src/IRootWriter.cpp:249-261)
   *
   * @implemented
   * @param {object} dict The dictionary (IBlueDict).
   * @returns {void}
   */
  _WriteDict(dict)
  {
    const n = dict.GetLength();
    this._WriteVectorBegin(n);
    for (let i = 0; i < n; ++i)
    {
      const key = dict.GetKey(i);
      const p = dict.Subscript(key);
      this._WriteChar(key);
      this._WriteIRoot(p);
    }
    this._WriteVectorEnd(n);
  }
}

for (const method of [
  "WriteObjectToStream", "_WriteMemberName", "_WriteInt8", "_WriteInt16", "_WriteInt32", "_WriteUInt32", "_WriteInt64",
  "_WriteUInt64", "_WriteFloat", "_WriteFloatArray", "_WriteBinaryBlock", "_WriteDouble", "_WriteWChar", "_WriteChar",
  "_WriteIRoot__DefaultInstance", "_WriteIRoot", "_WriteVectorBegin", "_WriteVectorEnd", "_WriteStructureList",
  "_WriteWrapped"
])
{
  meta.decorateMethod(IRootWriter, method, be.abstract);
}
// The library registers its own IRootWriter under this name; the install registers this one in its place.
be.define({ name: "IRootWriter", abstract: true, inherit: [ IRoot ], members: [], skipRegistration: true })(IRootWriter);
