// Source: blueexposure/include/BlueStructureList.h:19-444 (BlueStructureList<T>)
// Source: blueexposure/BlueStructureList.cpp:1-652 (the Python conversions, BLUE_WITH_PYTHON; the float16 helpers)
// Source: blueexposure/InterfaceDefinitions.cpp:27 (BLUE_DEFINE_CLSID_EXPORT( "blue", StructureList ))
//
// Always the Python build, so the Python methods and the .cpp's conversions are ported (BlueStructureList.h:246-375,
// BlueStructureList.cpp:62-528).
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { IBlueStructureList } from "../../npm/dist/blue/exposure/IBlueStructureList.js";
import { IBlueStructureListNotify } from "../../npm/dist/blue/exposure/IBlueStructureListNotify.js";
import { ICopierCustomAssignment } from "../../npm/dist/blue/exposure/ICopierCustomAssignment.js";
import "../../npm/dist/blue/exposure/BlueClasses.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { ClassInfoCompile } from "../../npm/dist/global/blueexposure/ClassInfoCompile.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";
import { BlueStructureDataType, BLUE_FORMAT } from "../../npm/dist/global/consts/blue.js";

const {
  DT_INT8, DT_INT16, DT_INT32, DT_FLOAT16, DT_FLOAT32, DT_SHAREDSTRING, DT_FLOAT32x4, DT_BOOL8,
  DT_TYPE_MASK, DT_UNSIGNED_BIT, DT_SIZE_OFFSET, DT_SIZE_MASK
} = BlueStructureDataType;

const Event = IBlueStructureListNotify.Event;

/**
 * `BlueStructureList<T>`: a list of plain records of one item class, persisted whole and exposed to Python, as
 * BlueList is a list of Blue objects.
 *
 * Carbon: BlueStructureList (blueexposure/include/BlueStructureList.h:48-442)
 *
 * @adapted Carbon's list holds its records in a vector inside it (`m_items`); ours extends Array and holds instances of
 *   the item class, which stands for the template argument T: the constructor takes it, and its layout gives the
 *   structure definition (non-carbon-extensions.md, "Black struct lists from class layouts"), where each Carbon owner
 *   calls SetStructureDefinition. The vector's `begin`, `end` and `operator[]` are the Array's own iteration and indices.
 *   An item's values are reached through the item class's layout (`ClassInfoCompile.structureLayout`), whose fields
 *   say where each member's value lives and carry its BlueVariable, the one place values enter and leave an item: items
 *   are copied by value with each field's `Copy` (CopyItem), and the Python conversions store and read values with its
 *   `ConvertFrom` and `ConvertTo` in values (`BLUE_FORMAT.VALUES`), our stand-in for Python, except that strings are
 *   read in native form (`BLUE_FORMAT.CARBON`), whose value is Carbon's. Where a variable's values are
 *   not Carbon's, Carbon's conversion stays, and the site says why. The Array's own mutators and index writes reach
 *   the array without Carbon's methods, so they neither copy nor notify. The Python methods are instance methods: `self` is
 *   `this` and the argument tuple's items are the parameters (PyArg_ParseTuple's checks are Python's and are not made).
 *   A Python object is the plain JavaScript value (a tuple is an array, None is null); Python's TypeError is a
 *   TypeError, IndexError a RangeError, RuntimeError an Error, and C++'s `std::runtime_error` an Error.
 */
export class BlueStructureList extends Array
{
  /**
   * `m_structureDefinition`: the members of an item, or null until SetStructureDefinition.
   *
   * @type {import("../../npm/dist/global/blueexposure/BlueStructureDefinition.js").BlueStructureDefinition[]|null}
   */
  _structureDefinition = null;

  /**
   * `m_memberCount`: the number of members in the structure definition.
   *
   * @type {number}
   */
  _memberCount = 0;

  /**
   * `m_defaultValue`: the item the list treats as its default, or null.
   *
   * @type {object|null}
   */
  _defaultValue = null;

  /**
   * `m_notify`: the one observer, or null.
   *
   * @type {IBlueStructureListNotify|null}
   */
  _notify = null;

  /**
   * Ours: the item class's ClassInfo, standing for Carbon's template argument T. Its `classId` creates a T through
   * Blue's class factory, its `structureSize` is `sizeof( T )` and its `structureDefinition` the list's.
   *
   * @type {ClassInfo|null}
   */
  _itemType = null;

  /**
   * Ours: the item class's layout (`ClassInfoCompile.structureLayout`), a field for each member of the structure
   * definition, in its order: the member's holder and slot in an item, and its BlueVariable. Carbon reaches a member at
   * its `m_offset`.
   *
   * @type {{size: number, boundaries: number[], Item: Function, fields: object[]}|null}
   */
  _itemLayout = null;

  /**
   * `BlueStructureList( IRoot* lockobj = nullptr )`: an empty list of the item class.
   *
   * Carbon: BlueStructureList::BlueStructureList (blueexposure/include/BlueStructureList.h:65-72)
   *
   * @adapted the item class stands for the template argument T, and its layout gives the structure definition, which
   *   each Carbon owner sets after construction (non-carbon-extensions.md, "Black struct lists from class layouts").
   *   The item class's layout is taken once its record is built. Carbon's `lockobj` is unused, so there is none.
   * @param {Function} ItemClass The item class, a registered class with a structure layout (`meta.struct`).
   */
  constructor(ItemClass)
  {
    super();
    this._itemType = ClassInfo.exposeToBlue(ItemClass);
    this._itemLayout = ClassInfoCompile.structureLayout(ItemClass);
    this.SetStructureDefinition(this._itemType.structureDefinition);
  }

  /**
   * Ours: Array methods that make a new array (`map`, `filter`, `slice`, `splice`, `concat`) make a plain Array; they
   * would otherwise construct a BlueStructureList, passing a length for its item class.
   *
   * @returns {ArrayConstructor} Array.
   */
  static get [Symbol.species]()
  {
    return Array;
  }

  /**
   * Empty, as Carbon's.
   *
   * Carbon: ~BlueStructureList (blueexposure/include/BlueStructureList.h:74-75).
   *
   * @adapted JavaScript frees the items, which `m_items`' own destructor frees in C++
   * @returns {void}
   */
  _Destructor()
  {
  }

  /**
   * `SetStructureDefinition(sd)`: the members of an item, and their count.
   *
   * Carbon: BlueStructureList::SetStructureDefinition (blueexposure/include/BlueStructureList.h:77-88)
   *
   * @adapted the definition is a JavaScript array, which carries its length and has no terminating record
   *   (BlueStructureDefinition), so the count is its length where Carbon counts up to the record with no name;
   *   member i is reached through the item class's layout field i, where Carbon reaches it at its `m_offset`, so the
   *   definition must be the item class's, which is the one Carbon's owners set (Tr2CurveQuaternion.cpp:31)
   * @param {import("../../npm/dist/global/blueexposure/BlueStructureDefinition.js").BlueStructureDefinition[]} sd The definition.
   * @returns {void}
   */
  SetStructureDefinition(sd)
  {
    this._structureDefinition = sd;
    this._memberCount = sd.length;
  }

  /**
   * `SetDefaultValue(defaultValue)`: the item the list treats as its default; the list keeps the item, not a copy.
   *
   * Carbon: BlueStructureList::SetDefaultValue (blueexposure/include/BlueStructureList.h:90-93)
   *
   * @implemented
   * @param {object|null} defaultValue The item, or null.
   * @returns {void}
   */
  SetDefaultValue(defaultValue)
  {
    this._defaultValue = defaultValue;
  }

  /**
   * `GetStructureDefinition()`.
   *
   * Carbon: BlueStructureList::GetStructureDefinition (blueexposure/include/BlueStructureList.h:98-101)
   *
   * @implemented
   * @returns {import("../../npm/dist/global/blueexposure/BlueStructureDefinition.js").BlueStructureDefinition[]|null} The definition.
   */
  GetStructureDefinition()
  {
    return this._structureDefinition;
  }

  /**
   * `GetMemberCount()`.
   *
   * Carbon: BlueStructureList::GetMemberCount (blueexposure/include/BlueStructureList.h:103-106)
   *
   * @implemented
   * @returns {number} The number of members.
   */
  GetMemberCount()
  {
    return this._memberCount;
  }

  /**
   * `GetStructureSize()`: `sizeof( T )`.
   *
   * Carbon: BlueStructureList::GetStructureSize (blueexposure/include/BlueStructureList.h:108-111)
   *
   * @adapted `sizeof( T )` is the item class's declared record size (`meta.struct.define({ size })`)
   * @returns {number} The size of an item's record in bytes.
   */
  GetStructureSize()
  {
    return this._itemType.structureSize;
  }

  /**
   * `GetSize()`.
   *
   * Carbon: BlueStructureList::GetSize (blueexposure/include/BlueStructureList.h:113-116)
   *
   * @implemented
   * @returns {number} The number of items.
   */
  GetSize()
  {
    return this.length;
  }

  /**
   * `GetDefaultValue()`.
   *
   * Carbon: BlueStructureList::GetDefaultValue (blueexposure/include/BlueStructureList.h:118-121)
   *
   * @implemented
   * @returns {object|null} The default item, or null.
   */
  GetDefaultValue()
  {
    return this._defaultValue;
  }

  /**
   * `GetAt(ix)`: the stored item itself.
   *
   * Carbon: BlueStructureList::GetAt (blueexposure/include/BlueStructureList.h:123-126)
   *
   * @implemented
   * @param {number} ix The index.
   * @returns {object} The item.
   */
  GetAt(ix)
  {
    return this[ix];
  }

  /**
   * `Append(val)`: appends a copy of `val`, then tells the observer, with `val` itself.
   *
   * Carbon: BlueStructureList::Append (blueexposure/include/BlueStructureList.h:128-134)
   *
   * @implemented
   * @param {object} val The item copied.
   * @returns {boolean} True.
   */
  Append(val)
  {
    this.push(CopyItem(this, val, null));
    this._Notify(Event.BLUE_STRUCTURE_LIST_INSERTED, val, this.length - 1);
    return true;
  }

  /**
   * `Insert(ix, val)`: inserts a copy of `val` at `ix`, then tells the observer, with `val` itself. Carbon checks no
   * index; past the end, C++ leaves the insert undefined and the Array's `splice` appends.
   *
   * Carbon: BlueStructureList::Insert (blueexposure/include/BlueStructureList.h:136-143)
   *
   * @adapted past the end, where C++ leaves the insert undefined, the Array's `splice` appends
   * @param {number} ix The index.
   * @param {object} val The item copied.
   * @returns {boolean} True.
   */
  Insert(ix, val)
  {
    this.splice(ix, 0, CopyItem(this, val, null));
    this._Notify(Event.BLUE_STRUCTURE_LIST_INSERTED, val, ix);
    return true;
  }

  /**
   * `Remove(ix)`: removes the item at `ix`, then tells the observer, with the item removed. Carbon passes a copy it
   * took before the erase; the removed item is no longer the list's, so it is passed itself.
   *
   * Carbon: BlueStructureList::Remove (blueexposure/include/BlueStructureList.h:145-152)
   *
   * @adapted the observer is given the removed item itself, which is no longer the list's, where Carbon gives a copy
   * @param {number} ix The index.
   * @returns {boolean} True.
   */
  Remove(ix)
  {
    const item = this.splice(ix, 1)[0];
    this._Notify(Event.BLUE_STRUCTURE_LIST_REMOVED, item, ix);
    return true;
  }

  /**
   * `Clear()`: removes every item, then tells the observer.
   *
   * Carbon: BlueStructureList::Clear (blueexposure/include/BlueStructureList.h:154-158)
   *
   * @implemented
   * @returns {void}
   */
  Clear()
  {
    this.length = 0;
    this._Notify(Event.BLUE_STRUCTURE_LIST_CLEARED, null, 0);
  }

  /**
   * `Resize(numItems)`: drops the items past `numItems`, or appends new ones, `T()` each, as `std::vector::resize`
   * does. The observer is not told.
   *
   * Carbon: BlueStructureList::Resize (blueexposure/include/BlueStructureList.h:160-163)
   *
   * @adapted a new item is a new instance of the item class, from Blue's class factory
   * @param {number} numItems The number of items.
   * @returns {void}
   */
  Resize(numItems)
  {
    if (numItems < this.length)
    {
      this.length = numItems;
    }
    while (this.length < numItems)
    {
      this.push(BeClasses.CreateInstance(this._itemType.classId));
    }
  }

  /**
   * `ItemChanged(ix)`: tells the observer that the item at `ix` changed in place.
   *
   * Carbon: BlueStructureList::ItemChanged (blueexposure/include/BlueStructureList.h:165-168)
   *
   * @implemented
   * @param {number} ix The index.
   * @returns {void}
   */
  ItemChanged(ix)
  {
    this._Notify(Event.BLUE_STRUCTURE_LIST_ITEM_CHANGED, this[ix], ix);
  }

  /**
   * `SetNotify(notify)`: replaces the one observer.
   *
   * Carbon: BlueStructureList::SetNotify (blueexposure/include/BlueStructureList.h:170-175)
   *
   * @implemented
   * @param {IBlueStructureListNotify|null} notify The observer, or null.
   * @returns {IBlueStructureListNotify|null} The previous observer.
   */
  SetNotify(notify)
  {
    const old = this._notify;
    this._notify = notify;
    return old;
  }

  /**
   * `AssignTo(other, copier)`: gives `other`, a list of the same item class, a copy of each item, through CloneTo or
   * CopyTo. Its observer is not told.
   *
   * Carbon: BlueStructureList::AssignTo (blueexposure/include/BlueStructureList.h:185-195)
   *
   * @adapted `dest->m_items = m_items` is a copy of each item into `other`, which first drops its own; the copier goes
   *   to each field's `Copy`, which a plain value's ignores, where Carbon's vector copy has none
   * @param {BlueStructureList} other The list copied to.
   * @param {object} copier The copier (ICopier).
   * @returns {boolean} True.
   */
  AssignTo(other, copier)
  {
    const dest = other;

    dest.length = 0;
    for (let i = 0; i < this.length; ++i)
    {
      dest.push(CopyItem(dest, this[i], copier));
    }

    return true;
  }

  /**
   * `size()`.
   *
   * Carbon: BlueStructureList::size (blueexposure/include/BlueStructureList.h:220-223)
   *
   * @implemented
   * @returns {number} The number of items.
   */
  size()
  {
    return this.length;
  }

  /**
   * `empty()`.
   *
   * Carbon: BlueStructureList::empty (blueexposure/include/BlueStructureList.h:225-228)
   *
   * @implemented
   * @returns {boolean} Whether the list has no items.
   */
  empty()
  {
    return this.length === 0;
  }

  /**
   * `clear()`: as `Clear()`, removes every item, then tells the observer.
   *
   * Carbon: BlueStructureList::clear (blueexposure/include/BlueStructureList.h:240-244)
   *
   * @implemented
   * @returns {void}
   */
  clear()
  {
    this.length = 0;
    this._Notify(Event.BLUE_STRUCTURE_LIST_CLEARED, null, 0);
  }

  /**
   * Python's `clear()`.
   *
   * Carbon: BlueStructureList::PyClear (blueexposure/include/BlueStructureList.h:255-262)
   *
   * @adapted `self` is `this`; None is null (class)
   * @returns {null} None.
   */
  PyClear()
  {
    this.clear();

    return null;
  }

  /**
   * Python's `append(obj)`: appends the item `obj` describes.
   *
   * Carbon: BlueStructureList::PyAppend (blueexposure/include/BlueStructureList.h:264-287)
   *
   * @adapted `self` is `this` and the tuple's item the parameter; `T item` is a new instance of the item class; the
   *   `std::exception` caught is any error, raised as a TypeError with its message (class)
   * @param {*} obj The item's members, a tuple of them when there are more than one.
   * @returns {null} None.
   * @throws {TypeError} When `obj` does not convert to an item.
   */
  PyAppend(obj)
  {
    const item = BeClasses.CreateInstance(this._itemType.classId);

    try
    {
      BlueStructureList.blueStructureList_PyObjectToStructure(this, obj, item);
      this.Append(item);
    }
    catch (e)
    {
      throw new TypeError(e.message);
    }
    return null;
  }

  /**
   * Python's `insert(index, obj)`: inserts the item `obj` describes at `index`, clamped to the end.
   *
   * Carbon: BlueStructureList::PyInsert (blueexposure/include/BlueStructureList.h:289-322)
   *
   * Quirk (BlueStructureList.h:304-307; Carbon known defect CE-266): a negative
   * index folds as `length + index % length` with `length` a `size_t`, so the index is read as 2^64 + index: -1 appends
   * on 5 items but gives 9 on 6, past the end, and an empty list divides by zero (here BigInt's RangeError). Past the
   * end, Insert's C++ is undefined; here the item is appended and the observer told the index computed.
   *
   * @adapted `self` is `this` and the tuple's items the parameters; `T item` is a new instance of the item class; the
   *   `std::exception` caught is any error, raised as a TypeError with its message (class). The fold is computed in
   *   BigInt, as 64-bit unsigned arithmetic.
   * @param {number} index The index (a Py_ssize_t).
   * @param {*} obj The item's members, a tuple of them when there are more than one.
   * @returns {null} None.
   * @throws {TypeError} When `obj` does not convert to an item.
   * @throws {RangeError} For a negative index on an empty list.
   */
  PyInsert(index, obj)
  {
    const length = this.GetSize();
    if (index > length)
    {
      index = length;
    }
    if (index < 0)
    {
      index = Number(BigInt(length) + BigInt.asUintN(64, BigInt(index)) % BigInt(length));
    }

    const item = BeClasses.CreateInstance(this._itemType.classId);

    try
    {
      BlueStructureList.blueStructureList_PyObjectToStructure(this, obj, item);
      this.Insert(index, item);
    }
    catch (e)
    {
      throw new TypeError(e.message);
    }
    return null;
  }

  /**
   * Python's `removeAt(index)`.
   *
   * Carbon: BlueStructureList::PyRemoveAt (blueexposure/include/BlueStructureList.h:324-345)
   *
   * @adapted `self` is `this` and the tuple's item the parameter; Python's IndexError is a RangeError (class)
   * @param {number} index The index (a long).
   * @returns {null} None.
   * @throws {RangeError} When the index is out of range.
   */
  PyRemoveAt(index)
  {
    if (index < 0 || index >= this.size())
    {
      throw new RangeError("Structure list removeAt index " + index + " out of range");
    }
    else
    {
      this.Remove(index);
    }

    return null;
  }

  /**
   * Python's `GetStructureDefinition()`.
   *
   * Carbon: BlueStructureList::PyGetStructureDefinition (blueexposure/include/BlueStructureList.h:347-357)
   *
   * @adapted `self` is `this` (class)
   * @returns {Array<Array<*>>} A `[ name, dataType, offset, choosers ]` tuple for each member.
   */
  PyGetStructureDefinition()
  {
    return BlueStructureList.blueStructureList_PyGetStructureDefinition(this);
  }

  /**
   * Python's `GetDefaultValue()`: the default item's members, or None.
   *
   * Carbon: BlueStructureList::PyGetDefaultValue (blueexposure/include/BlueStructureList.h:359-374)
   *
   * @adapted `self` is `this`; None is null (class)
   * @returns {*} The default item's members, a tuple of them when there are more than one, or null.
   */
  PyGetDefaultValue()
  {
    const defaultValue = this.GetDefaultValue();
    if (defaultValue === null)
    {
      return null;
    }
    return BlueStructureList.blueStructureList_StructurePyObject(this, defaultValue);
  }

  /**
   * `Notify(event, item, index)`: tells the observer, when there is one.
   *
   * Carbon: BlueStructureList::Notify (blueexposure/include/BlueStructureList.h:430-436)
   *
   * @implemented
   * @param {number} event An `IBlueStructureListNotify.Event`.
   * @param {object|null} item The item concerned.
   * @param {number} index The index.
   * @returns {void}
   */
  _Notify(event, item, index)
  {
    if (this._notify !== null)
    {
      this._notify.OnStructureListModified(event, item, index, this);
    }
  }

  /**
   * Ends this object, once: its OnDestruct, then its C++ destruction.
   *
   * Thin forward to the graph, which holds the steps and the state.
   *
   * @param {*} [options] Handed to OnDestruct unchanged.
   * @returns {boolean} True if it ran; false on a second call, or if OnDestruct refused.
   * @delegates IRoot#Destruct
   */
  Destruct(options)
  {
    return IRoot.prototype.Destruct.call(this, options);
  }

  /**
   * Whether this object is being destructed or has been.
   *
   * Thin forward to the graph.
   *
   * @returns {boolean} False for an object with no state.
   * @delegates IRoot#IsDestructed
   */
  IsDestructed()
  {
    return IRoot.prototype.IsDestructed.call(this);
  }

  /**
   * `ClassType()`: the class's Blue type information, from the class-info store (`ClassInfo.exposeToBlue`), as
   * Carbon's `ClassType_()` returns the `Be::ClassInfo` its exposure macros built.
   *
   * @carbon
   * @adapted Carbon's is generated per class by `EXPOSE_TO_BLUE`; one body serves every class here, keyed by the
   *   object's constructor.
   * @returns {ClassInfo} The concrete class's information.
   * @delegates IRoot#ClassType
   */
  ClassType()
  {
    return IRoot.prototype.ClassType.call(this);
  }

  /**
   * `QueryInterface( riid, ppv, options )`: `RootQIImpl` forwards to
   * `BeClasses->QueryThisInterface( this, riid, ppv, ClassType_(), options )` (BlueClass.h:38-40), and so does this.
   *
   * @carbon
   * @adapted the object or null is the return value in place of Carbon's out-pointer and bool, and the class itself
   *   stands for `ClassType_()`, as `BlueClasses.QueryThisInterface` takes it.
   * @param {Function} riid Requested interface identity.
   * @param {number} [options=0] `BLUEQIOPT` flags; `BEQI_SILENT` suppresses the miss log.
   * @returns {object|null} The object, or null.
   * @delegates IRoot#QueryInterface
   */
  QueryInterface(riid, options = 0)
  {
    return IRoot.prototype.QueryInterface.call(this, riid, options);
  }

  /**
   * `Lock()`: `RootRefLock` adds a reference (BlueClass.h:85-89).
   *
   * @carbon
   * @notImplemented No reference counting or destruction is performed; this is a no-op until lifetime policy is implemented.
   * @returns {void}
   * @delegates IRoot#Lock
   */
  Lock()
  {
    return IRoot.prototype.Lock.call(this);
  }

  /**
   * `Unlock()`: `RootRefLock` releases a reference and deletes the object at zero (BlueClass.h:91-98).
   *
   * @carbon
   * @notImplemented No reference counting or destruction is performed; this is a no-op until lifetime policy is implemented.
   * @returns {void}
   * @delegates IRoot#Unlock
   */
  Unlock()
  {
    return IRoot.prototype.Unlock.call(this);
  }

  /**
   * `GetFlags()`: the reference-lock flags (BlueClass.h:100-103).
   *
   * @carbon
   * @notSupported the flags belong to the reference count, which garbage collection replaces.
   * @returns {never}
   * @throws {Error} Always.
   * @delegates IRoot#GetFlags
   */
  GetFlags()
  {
    return IRoot.prototype.GetFlags.call(this);
  }

  /**
   * `GetRefCount()` (BlueClass.h:105-108).
   *
   * @carbon
   * @notSupported JavaScript garbage collection decides an object's lifetime and reports no reference count.
   * @returns {never}
   * @throws {Error} Always.
   * @delegates IRoot#GetRefCount
   */
  GetRefCount()
  {
    return IRoot.prototype.GetRefCount.call(this);
  }

  /**
   * `GetRootObject()`: the object's base pointer (BlueClass.h:42-45).
   *
   * @carbon
   * @adapted JavaScript has one object identity, without base-pointer offsets.
   * @returns {IRoot} This object.
   * @delegates IRoot#GetRootObject
   */
  GetRootObject()
  {
    return IRoot.prototype.GetRootObject.call(this);
  }

  /**
   * `FinalDelete()` (protected): the delayed delete `BlueClasses` runs once a reference count reaches zero
   * (BlueClass.h:146-161).
   *
   * @carbon
   * @notSupported JavaScript garbage collection frees objects; nothing reaches a zero count to delete.
   * @returns {never}
   * @throws {Error} Always.
   * @delegates IRoot#_FinalDelete
   */
  _FinalDelete()
  {
    return IRoot.prototype._FinalDelete.call(this);
  }

  /**
   * `BlueStructureList_StructurePyObject(structureList, item)`: the item's members for Python, a tuple of them when the
   * structure has more than one member, each member again a tuple when it has more than one component.
   *
   * Carbon: BlueStructureList_StructurePyObject (blueexposure/BlueStructureList.cpp:352-394)
   *
   * @adapted the definition's length ends the walk, where Carbon stops at the record with no name; each member is read
   *   through the list's layout field of the same index (class); the RuntimeError Carbon sets is an Error thrown (class)
   * @param {BlueStructureList} structureList The list.
   * @param {object} item The item.
   * @returns {*} The members.
   * @throws {Error} When a member does not convert.
   */
  static blueStructureList_StructurePyObject(structureList, item)
  {
    //
    // Build the return value. It is usually a tuple, except in the degenerate case of a structure
    // with only one member. Each member is again potentially a tuple - a Vector3, described as
    // a FLOAT32_3 will be returned as a 3-tuple, for example.
    //
    const sd = structureList.GetStructureDefinition();
    const fields = structureList._itemLayout.fields;

    const memberCount = structureList.GetMemberCount();

    let returnValue = null;
    if (memberCount > 1)
    {
      returnValue = new Array(memberCount);
    }

    for (let ix = 0; ix < sd.length; ++ix)
    {
      const memberTuple = GetStructureElement(item, sd[ix], fields[ix]);
      if (memberTuple === null)
      {
        throw new Error("unable to convert structure list to python");
      }
      if (returnValue !== null)
      {
        returnValue[ix] = memberTuple;
      }
      else
      {
        returnValue = memberTuple;
      }
    }

    return returnValue;
  }

  /**
   * `BlueStructureList_PyObjectToStructure(structureList, value, item)`: writes the members `value` describes into the
   * item, a member at a time, so a failure leaves the members before it written.
   *
   * Carbon: BlueStructureList_PyObjectToStructure (blueexposure/BlueStructureList.cpp:396-499)
   *
   * @adapted a member is written through the list's layout field of the same index, its variable storing each
   *   component (class), where Carbon writes at `m_offset`. No layout type holds a FLOAT16 or a FLOAT32x4 member, so
   *   those have no variable and are written under the definition's `key`. The definition's length ends the walk;
   *   `std::runtime_error` is an Error (class).
   * @param {BlueStructureList} structureList The list.
   * @param {*} value The members, a tuple of them when there are more than one.
   * @param {object} item The item written.
   * @returns {void}
   * @throws {Error} When `value` does not convert.
   */
  static blueStructureList_PyObjectToStructure(structureList, value, item)
  {
    const memberCount = structureList.GetMemberCount();

    if (memberCount > 1)
    {
      if (!Array.isArray(value))
      {
        throw new Error("value can not be converted to structure");
      }
      if (value.length !== memberCount)
      {
        throw new Error("value can not be converted to structure");
      }
    }

    const sd = structureList.GetStructureDefinition();
    const fields = structureList._itemLayout.fields;

    for (let ix = 0; ix < sd.length; ++ix)
    {
      const memberDef = sd[ix];
      const field = fields[ix];
      let memberObject;
      if (memberCount > 1)
      {
        memberObject = value[ix];
      }
      else
      {
        memberObject = value;
      }

      const type = memberDef.dataType & DT_TYPE_MASK;
      const size = ((memberDef.dataType & DT_SIZE_MASK) >> DT_SIZE_OFFSET) + 1;

      if (size > 1)
      {
        if (!Array.isArray(memberObject))
        {
          throw new Error("value can not be converted to structure");
        }
        if (memberObject.length !== size)
        {
          throw new Error("value can not be converted to structure");
        }
      }

      switch (type)
      {
        case DT_INT8:
          if (memberDef.dataType & DT_UNSIGNED_BIT)
          {
            ExtractItem(memberObject, item, memberDef, field, size, "uint8_t", PyLong_AsUnsignedLong);
          }
          else
          {
            ExtractItem(memberObject, item, memberDef, field, size, "int8_t", PyLong_AsLong);
          }
          break;
        case DT_INT16:
          if (memberDef.dataType & DT_UNSIGNED_BIT)
          {
            ExtractItem(memberObject, item, memberDef, field, size, "uint16_t", PyLong_AsUnsignedLong);
          }
          else
          {
            ExtractItem(memberObject, item, memberDef, field, size, "int16_t", PyLong_AsLong);
          }
          break;
        case DT_INT32:
          if (memberDef.dataType & DT_UNSIGNED_BIT)
          {
            ExtractItem(memberObject, item, memberDef, field, size, "uint32_t", PyLong_AsUnsignedLong);
          }
          else
          {
            ExtractItem(memberObject, item, memberDef, field, size, "int32_t", PyLong_AsLong);
          }
          break;
        case DT_FLOAT16:
          ExtractItem(memberObject, item, memberDef, null, size, "uint16_t", PyFloat_AsFloat16);
          break;
        case DT_FLOAT32:
          ExtractItem(memberObject, item, memberDef, field, size, "float", PyFloat_AsDouble);
          break;
        case DT_SHAREDSTRING:
          ExtractItem(memberObject, item, memberDef, field, size, "BlueSharedString", PyUnicode_AsUTF8);
          break;
        case DT_FLOAT32x4:
          ExtractItem(memberObject, item, memberDef, null, size, "Vector4", PyTuple_AsVector4);
          break;
        case DT_BOOL8:
          ExtractItem(memberObject, item, memberDef, field, size, "bool", PyBool_AsBool);
          break;
        default:
          {
            throw new Error("type is not supported");
          }
      }
    }
  }

  /**
   * `BlueStructureList_PyGetStructureDefinition(structureList)`: a `( name, dataType, offset, choosers )` tuple for each
   * member, `choosers` None for a member without a chooser table.
   *
   * Carbon: BlueStructureList_PyGetStructureDefinition (blueexposure/BlueStructureList.cpp:501-526)
   *
   * @adapted a tuple is an array and None null (class)
   * @notImplemented a member with a chooser throws: Carbon converts it with ConvertStructureDefinitionToBeVar (:308-348)
   *   and PyGetChooserInfo (TypeInfo.cpp:28-68), which is not in the library; no definition the library builds has a
   *   chooser (ClassInfo leaves `chooser` null)
   * @param {object} structureList The list (IBlueStructureList).
   * @returns {Array<Array<*>>} The members.
   * @throws {Error} For a member with a chooser table.
   */
  static blueStructureList_PyGetStructureDefinition(structureList)
  {
    const memberCount = structureList.GetMemberCount();
    const ret = new Array(memberCount);
    const memberDef = structureList.GetStructureDefinition();
    for (let i = 0; i < memberCount; i++)
    {
      const item = new Array(4);
      item[0] = memberDef[i].name;
      item[1] = memberDef[i].dataType;
      item[2] = memberDef[i].offset;
      if (memberDef[i].chooser !== null)
      {
        throw new Error("BlueStructureList_PyGetStructureDefinition: member " + memberDef[i].name +
          " has a chooser, and PyGetChooserInfo (TypeInfo.cpp:28-68) is not ported.");
      }
      else
      {
        item[3] = null;
      }
      ret[i] = item;
    }
    return ret;
  }

  /**
   * `BlueFloat16To32(in)`: a half float's bits as a float.
   *
   * Carbon: BlueFloat16To32 (blueexposure/BlueStructureList.cpp:530-557)
   *
   * Quirk (BlueStructureList.cpp:537-540; Carbon known defect CE-266): only
   * 0x7fff and 0xffff are NaN; every other all-ones exponent decodes as a number (0x7c00 is 65536), so there is no
   * infinity.
   *
   * @adapted JavaScript does not keep a NaN's sign, so a negative NaN is NaN
   * @param {number} input The bits (a uint16_t).
   * @returns {number} The float.
   */
  static blueFloat16To32(input)
  {
    const s = (input & 0x8000);
    const e = (input & 0x7C00) >> 10;
    const m = input & 0x3FF;
    const sgn = (s ? -1.0 : 1.0);

    if ((input & ~0x8000) === 0x7fff)
    {
      return s ? -NaN : NaN;
    }

    if (e === 0)
    {
      if (m === 0)
      {
        return sgn * 0.0; /* +0.0 or -0.0 */
      }
      else
      {
        return sgn * 2 ** -14.0 * (m / 1024.0);
      }
    }
    else
    {
      return sgn * 2 ** (e - 15.0) * (1.0 + (m / 1024.0));
    }
  }

  /**
   * `BlueFloat32To16(in)`: a float as a half float's bits, rounding to nearest, half to even.
   *
   * Carbon: BlueFloat32To16 (blueexposure/BlueStructureList.cpp:559-652)
   *
   * Quirk (BlueStructureList.cpp:568-575, 615-619; Carbon known defect CE-266):
   * infinity, NaN and a number from 131008 up are all 0x7fff (0xffff negative), which BlueFloat16To32 reads as
   * NaN, so they come back NaN; a number from 65520 to 131008 takes the all-ones exponent, which an IEEE half float
   * reads as an infinity or NaN.
   *
   * @adapted the parameter is a float, so the number is rounded to one first (`Math.fround`); the arithmetic is
   *   Carbon's, exact in double as in float for a float's value. JavaScript does not keep a NaN's sign, so a NaN is
   *   0x7fff.
   * @param {number} input The number.
   * @returns {number} The bits (a uint16_t).
   */
  static blueFloat32To16(input)
  {
    const value = Math.fround(input);
    let exp = 0;
    let tmp = Math.abs(value);
    const sign = signbit(value);
    let mantissa;
    let ret;

    /* Deal with special numbers */
    if (isinf(value))
    {
      return (sign ? 0xffff : 0x7fff);
    }
    if (isnan(value))
    {
      return (sign ? 0xffff : 0x7fff);
    }
    if (value === 0.0)
    {
      return (sign ? 0x8000 : 0x0000);
    }

    if (tmp < 2 ** 10)
    {
      do
      {
        tmp *= 2.0;
        exp--;
      } while (tmp < 2 ** 10);
    }
    else if (tmp >= 2 ** 11)
    {
      do
      {
        tmp /= 2.0;
        exp++;
      } while (tmp >= 2 ** 11);
    }

    exp += 10;  /* Normalize the mantissa */
    exp += 15;  /* Exponent is encoded with excess 15 */

    const origexp = exp;

    mantissa = Math.trunc(tmp);
    if ((tmp - mantissa === 0.5 && mantissa % 2 === 1) || /* round half to even */
      (tmp - mantissa > 0.5))
    {
      mantissa++; /* round to nearest, away from zero */
    }
    if (mantissa === 2048)
    {
      mantissa = 1024;
      exp++;
    }

    if (exp > 31)
    {
      /* too big */
      ret = 0x7fff; /* INF */
    }
    else if (exp <= 0)
    {
      let rounding = 0;

      /* Denormalized half float */

      /* return 0x0000 (=0.0) for numbers too small to represent in half floats */
      if (exp < -11)
      {
        return (sign ? 0x8000 : 0x0000);
      }
      exp = origexp;

      /* the 13 extra bits from single precision are used for rounding */
      mantissa = Math.trunc(tmp * 2 ** 13);
      mantissa >>>= 1 - exp; /* denormalize */

      mantissa -= ~(mantissa >>> 13) & 1; /* round half to even */
      /* remove 13 least significant bits to get half float precision */
      mantissa >>>= 12;
      rounding = mantissa & 1;
      mantissa >>>= 1;

      ret = mantissa + rounding;
    }
    else
    {
      ret = (exp << 10) | (mantissa & 0x3ff);
    }

    ret |= ((sign ? 1 : 0) << 15); /* Add the sign */
    return ret;
  }
}

be.define({
  name: "BlueStructureList",
  inherit: [ IBlueStructureList, ICopierCustomAssignment ],
  interfaces: [ IBlueStructureList, ICopierCustomAssignment ],
  members: [
    [ be.METHOD, "clear", undefined, "PyClear" ],
    [ be.METHOD, "append", undefined, "PyAppend" ],
    [ be.METHOD, "insert", undefined, "PyInsert" ],
    [ be.METHOD, "removeAt", undefined, "PyRemoveAt" ],
    [ be.METHOD, "GetStructureDefinition", undefined, "PyGetStructureDefinition" ],
    [ be.METHOD, "GetDefaultValue", undefined, "PyGetDefaultValue" ]
  ],
  // The library registers its own BlueStructureList under this name; the install registers this one in its place.
  // Carbon's class id is "StructureList", module "blue" (InterfaceDefinitions.cpp:27).
  skipRegistration: true
})(BlueStructureList);

/**
 * Ours: an item copied by value, as Carbon copies a `T` (`push_back( *p )`, `insert( it, *p )`, `m_items = ...`): a new
 * instance of the item class, from Blue's class factory, given each field of `item` by the field's variable (`Copy`).
 *
 * @param {BlueStructureList} structureList The list the copy is for.
 * @param {object} item The item copied.
 * @param {object|null} copier The copier (ICopier) for `AssignTo`, or null.
 * @returns {object} The copy.
 */
function CopyItem(structureList, item, copier)
{
  const copy = BeClasses.CreateInstance(structureList._itemType.classId);
  const fields = structureList._itemLayout.fields;
  for (let i = 0; i < fields.length; ++i)
  {
    const field = fields[i];
    field.variable.Copy(field, Holder(copy, field), Holder(item, field), Slot(field), copier);
  }
  return copy;
}

/**
 * Ours: the holder of a layout field's value in an item: the item, or its array member for a field on one element.
 *
 * @param {object} item The item.
 * @param {object} field The layout field.
 * @returns {object} The holder.
 */
function Holder(item, field)
{
  return field.index < 0 ? item : item[field.key];
}

/**
 * Ours: a layout field's slot in its holder: its key, or its element's index.
 *
 * @param {object} field The layout field.
 * @returns {string|number} The slot.
 */
function Slot(field)
{
  return field.index < 0 ? field.key : field.index;
}

/**
 * `isinf(num)` (MSVC's).
 *
 * Carbon: isinf (blueexposure/BlueStructureList.cpp:25-28)
 *
 * @implemented
 * @param {number} num The number.
 * @returns {boolean} Whether it is an infinity.
 */
function isinf(num)
{
  return !Number.isFinite(num) && !Number.isNaN(num);
}

/**
 * `isnan(num)` (MSVC's).
 *
 * Carbon: isnan (blueexposure/BlueStructureList.cpp:30-33)
 *
 * @implemented
 * @param {number} num The number.
 * @returns {boolean} Whether it is NaN.
 */
function isnan(num)
{
  return Number.isNaN(num);
}

/**
 * `signbit(num)` (MSVC's): whether the sign bit is set, -0 included.
 *
 * Carbon: signbit (blueexposure/BlueStructureList.cpp:35-38)
 *
 * @adapted JavaScript does not keep a NaN's sign, so NaN has none
 * @param {number} num The number.
 * @returns {boolean} Whether the sign bit is set.
 */
function signbit(num)
{
  return num < 0 || Object.is(num, -0);
}

/**
 * Ours: stands for CPython's `PyLong_FromSize_t`, `PyLong_FromLong`, `PyFloat_FromDouble`, `PyBool_FromLong` and
 * `PyUnicode_FromString`, with which GetStructureElement converts a component: a Python object is the plain JavaScript
 * value, so each is the value itself.
 *
 * @param {*} value The component.
 * @returns {*} The value.
 */
function PyObjectFromValue(value)
{
  return value;
}

/**
 * Ours: the JavaScript layout of a structure member, which Carbon reaches at `m_offset` and steps through by
 * `sizeof( DataType )`: the component at `compIx`. A member of one component holds its value; one of more holds an
 * array of them; a Vector4 component is four floats of the member's array, as its bytes lie.
 *
 * @param {*} member The member.
 * @param {number} size The number of components.
 * @param {string} dataType The C++ type of a component.
 * @param {number} compIx The component's index.
 * @returns {*} The component.
 */
function GetComponent(member, size, dataType, compIx)
{
  if (dataType === "Vector4")
  {
    return member.slice(compIx * 4, compIx * 4 + 4);
  }
  return size > 1 ? member[compIx] : member;
}

/**
 * Ours: writes the component at `compIx` of the item's member, as Carbon writes each component in turn. A member with
 * a layout field is stored by the field's variable (`ConvertFrom`, in values), which takes the whole member: the
 * member's components with this one replaced. A member without one, a FLOAT16 or FLOAT32x4 member, is written in
 * GetComponent's layout under the definition's `key`.
 *
 * @param {object} item The item.
 * @param {import("../../npm/dist/global/blueexposure/BlueStructureDefinition.js").BlueStructureDefinition} memberDef The member's definition.
 * @param {object|null} field The member's layout field, or null.
 * @param {number} size The number of components.
 * @param {string} dataType The C++ type of a component.
 * @param {number} compIx The component's index.
 * @param {*} compVal The component, a value Carbon's SafeCastToType gave.
 * @returns {void}
 */
function SetComponent(item, memberDef, field, size, dataType, compIx, compVal)
{
  if (field !== null)
  {
    const holder = Holder(item, field);
    const slot = Slot(field);
    if (size > 1)
    {
      const value = Array.from(holder[slot]);
      value[compIx] = compVal;
      field.variable.ConvertFrom(BLUE_FORMAT.VALUES, field, holder, slot, value);
    }
    else
    {
      field.variable.ConvertFrom(BLUE_FORMAT.VALUES, field, holder, slot, compVal);
    }
  }
  else if (dataType === "Vector4")
  {
    for (let i = 0; i < 4; ++i)
    {
      item[memberDef.key][compIx * 4 + i] = compVal[i];
    }
  }
  else if (size > 1)
  {
    item[memberDef.key][compIx] = compVal;
  }
  else
  {
    item[memberDef.key] = compVal;
  }
}

/**
 * Ours: a layout field's value in the item as it is held, which its variable converts.
 *
 * @param {object} item The item.
 * @param {object} field The layout field.
 * @returns {*} The value.
 */
function FieldValue(item, field)
{
  return Holder(item, field)[Slot(field)];
}

/**
 * Ours: a layout field's value in the item, as its variable gives it in values (`ConvertTo`, `BLUE_FORMAT.VALUES`).
 *
 * @param {object} item The item.
 * @param {object} field The layout field.
 * @returns {*} The value.
 */
function FieldToValues(item, field)
{
  return field.variable.ConvertTo(BLUE_FORMAT.VALUES, field, FieldValue(item, field));
}

/**
 * Ours: a layout field's value in the item, as its variable gives it in native form (`ConvertTo`, `BLUE_FORMAT.CARBON`),
 * for a read whose values form would differ from Carbon's: a string.
 *
 * @param {object} item The item.
 * @param {object} field The layout field.
 * @returns {*} The value.
 */
function FieldToCarbon(item, field)
{
  return field.variable.ConvertTo(BLUE_FORMAT.CARBON, field, FieldValue(item, field));
}

/**
 * `ConvertDataTypeToBuiltinType(value)`: a component as the builtin type the conversion for Python takes; a
 * BlueSharedString's `c_str()`, which ends at its first NUL; any other the value itself.
 *
 * Carbon: ConvertDataTypeToBuiltinType (blueexposure/BlueStructureList.cpp:70-79)
 *
 * @adapted JavaScript has no overloads: the DataType is its C++ name. A JavaScript string can hold a NUL, which a
 *   C string ends at, so the text is cut there.
 * @param {string} dataType The C++ type of a component.
 * @param {*} value The component.
 * @returns {*} The builtin value.
 */
function ConvertDataTypeToBuiltinType(dataType, value)
{
  if (dataType === "BlueSharedString")
  {
    const end = value.indexOf("\0");
    return end < 0 ? value : value.slice(0, end);
  }
  return value;
}

/**
 * `GetStructureElement<DataType, PyConvertionFunction>( member, size, convertionFunction )`: a member's components
 * converted for Python, a tuple of them when there are more than one.
 *
 * Carbon: GetStructureElement (blueexposure/BlueStructureList.cpp:81-107)
 *
 * @adapted JavaScript has no templates: the DataType is its C++ name, and a component is read in GetComponent's layout
 * @param {*} member The member.
 * @param {number} size The number of components.
 * @param {string} dataType The C++ type of a component.
 * @param {function(*): *} convertionFunction The conversion for Python.
 * @returns {*} The member for Python.
 */
function GetStructureElement__Components(member, size, dataType, convertionFunction)
{
  let returnValue = null;
  if (size > 1)
  {
    returnValue = new Array(size);
  }

  for (let compIx = 0; compIx < size; ++compIx)
  {
    const val = GetComponent(member, size, dataType, compIx);

    const compVal = convertionFunction(ConvertDataTypeToBuiltinType(dataType, val));

    if (size > 1)
    {
      returnValue[compIx] = compVal;
    }
    else
    {
      returnValue = compVal;
    }
  }
  return returnValue;
}

/**
 * `PyFloat_FromFloat16(float16)`.
 *
 * Carbon: PyFloat_FromFloat16 (blueexposure/BlueStructureList.cpp:109-112)
 *
 * @implemented
 * @param {number} float16 The half float's bits.
 * @returns {number} The float.
 */
function PyFloat_FromFloat16(float16)
{
  return BlueStructureList.blueFloat16To32(float16);
}

/**
 * `PyFloat_AsFloat16(float32)`.
 *
 * Carbon: PyFloat_AsFloat16 (blueexposure/BlueStructureList.cpp:114-117)
 *
 * @adapted a value that does not convert throws ExtractItem's error (PyFloat_AsDouble)
 * @param {*} float32 The number.
 * @returns {number} The half float's bits.
 */
function PyFloat_AsFloat16(float32)
{
  return BlueStructureList.blueFloat32To16(Math.fround(PyFloat_AsDouble(float32)));
}

/**
 * `PyTuple_FromVector4(value)`.
 *
 * Carbon: PyTuple_FromVector4 (blueexposure/BlueStructureList.cpp:119-127)
 *
 * @adapted a tuple is an array (class), and a Vector4 its four floats (GetComponent)
 * @param {ArrayLike<number>} value The Vector4.
 * @returns {number[]} The 4-tuple.
 */
function PyTuple_FromVector4(value)
{
  const result = new Array(4);
  result[0] = PyObjectFromValue(value[0]);
  result[1] = PyObjectFromValue(value[1]);
  result[2] = PyObjectFromValue(value[2]);
  result[3] = PyObjectFromValue(value[3]);
  return result;
}

/**
 * `PyTuple_AsVector4(tuple)`.
 *
 * Carbon: PyTuple_AsVector4 (blueexposure/BlueStructureList.cpp:129-142)
 *
 * Quirk (BlueStructureList.cpp:137-140; Carbon known defect CE-266): four
 * items are read and the rest ignored.
 *
 * @adapted a value that is not a tuple throws ExtractItem's error, where Carbon sets Python's error for ExtractItem to
 *   find (:285-288); a tuple is an array (class)
 * @param {*} tuple The tuple.
 * @returns {number[]} The Vector4's four floats.
 */
function PyTuple_AsVector4(tuple)
{
  const result = [ 0, 0, 0, 0 ];
  if (!Array.isArray(tuple))
  {
    throw new Error("value can not be converted to structure");
  }
  result[0] = Math.fround(PyFloat_AsDouble(tuple[0]));
  result[1] = Math.fround(PyFloat_AsDouble(tuple[1]));
  result[2] = Math.fround(PyFloat_AsDouble(tuple[2]));
  result[3] = Math.fround(PyFloat_AsDouble(tuple[3]));
  return result;
}

/**
 * `PyBool_AsBool(boolean)`.
 *
 * Carbon: PyBool_AsBool (blueexposure/BlueStructureList.cpp:144-152)
 *
 * @adapted a value that is not a boolean throws ExtractItem's error, where Carbon sets Python's error for ExtractItem to
 *   find (:285-288)
 * @param {*} boolean The value.
 * @returns {boolean} The boolean.
 */
function PyBool_AsBool(boolean)
{
  if (boolean !== true && boolean !== false)
  {
    throw new Error("value can not be converted to structure");
  }
  return boolean === true;
}

/**
 * `GetStructureElement(item, memberDef)`: one member of the item, converted for Python by its data type.
 *
 * Carbon: GetStructureElement (blueexposure/BlueStructureList.cpp:154-219)
 *
 * @adapted the member is read through its layout field, where Carbon reads at `m_offset`. An integer, a bool or a
 *   float comes through the field's variable (`ConvertTo`, in values), which gives Carbon's value. A string is read in
 *   native form (`ConvertTo`, in `BLUE_FORMAT.CARBON`), because the STDSTRING variable's values give a string past a
 *   NUL. No layout type holds a FLOAT16 or a FLOAT32x4 member, so those have no field and are read under the
 *   definition's `key`.
 * @param {object} item The item.
 * @param {import("../../npm/dist/global/blueexposure/BlueStructureDefinition.js").BlueStructureDefinition} memberDef The member's definition.
 * @param {object} field The member's layout field.
 * @returns {*} The member for Python, or null for a type it does not know.
 */
function GetStructureElement(item, memberDef, field)
{
  const type = memberDef.dataType & DT_TYPE_MASK;
  const size = ((memberDef.dataType & DT_SIZE_MASK) >> DT_SIZE_OFFSET) + 1;

  let returnValue = null;

  // FLOAT32_3 and similar types are returned as tuples
  switch (type)
  {
    case DT_INT8:
      if (memberDef.dataType & DT_UNSIGNED_BIT)
      {
        returnValue = GetStructureElement__Components(FieldToValues(item, field), size, "uint8_t", PyObjectFromValue);
      }
      else
      {
        returnValue = GetStructureElement__Components(FieldToValues(item, field), size, "int8_t", PyObjectFromValue);
      }
      break;

    case DT_INT16:
      if (memberDef.dataType & DT_UNSIGNED_BIT)
      {
        returnValue = GetStructureElement__Components(FieldToValues(item, field), size, "uint16_t", PyObjectFromValue);
      }
      else
      {
        returnValue = GetStructureElement__Components(FieldToValues(item, field), size, "int16_t", PyObjectFromValue);
      }
      break;

    case DT_INT32:
      if (memberDef.dataType & DT_UNSIGNED_BIT)
      {
        returnValue = GetStructureElement__Components(FieldToValues(item, field), size, "uint32_t", PyObjectFromValue);
      }
      else
      {
        returnValue = GetStructureElement__Components(FieldToValues(item, field), size, "int32_t", PyObjectFromValue);
      }
      break;

    case DT_FLOAT16:
      returnValue = GetStructureElement__Components(item[memberDef.key], size, "uint16_t", PyFloat_FromFloat16);
      break;

    case DT_FLOAT32:
      returnValue = GetStructureElement__Components(FieldToValues(item, field), size, "float", PyObjectFromValue);
      break;

    case DT_FLOAT32x4:
      returnValue = GetStructureElement__Components(item[memberDef.key], size, "Vector4", PyTuple_FromVector4);
      break;

    case DT_BOOL8:
      returnValue = GetStructureElement__Components(FieldToValues(item, field), size, "bool", PyObjectFromValue);
      break;

    case DT_SHAREDSTRING:
      returnValue = GetStructureElement__Components(FieldToCarbon(item, field), size, "BlueSharedString", PyObjectFromValue);
      break;
  }
  return returnValue;
}

/**
 * `std::numeric_limits<DataType>`'s `min()` and `max()` for each DataType SafeCastToType's general template takes.
 *
 * @type {Object<string, Array<number|boolean>>}
 */
const numericLimits = {
  int8_t: [ -0x80, 0x7f ],
  uint8_t: [ 0, 0xff ],
  int16_t: [ -0x8000, 0x7fff ],
  uint16_t: [ 0, 0xffff ],
  int32_t: [ -0x80000000, 0x7fffffff ],
  uint32_t: [ 0, 0xffffffff ],
  bool: [ false, true ]
};

/** `std::numeric_limits<float>::max()`. */
const FLT_MAX = 3.4028234663852886e38;

/**
 * `SafeCastToType( dest, src )`: `src` as the DataType, or an error when it is out of the DataType's range.
 * CheckLowerBound (:221-244) skips the lower bound for an unsigned source, which is never below an unsigned DataType's
 * minimum, 0, so one test serves.
 *
 * Carbon: SafeCastToType (blueexposure/BlueStructureList.cpp:246-274)
 *
 * @adapted JavaScript has no overloads or templates: the DataType is its C++ name, and `dest` is the return value; a
 *   float is `Math.fround`, and a Vector4 the value itself. `BlueSharedString( src )` pools the C string `src`, which
 *   ends at its first NUL (BlueSharedString.h:109-113); a JavaScript string can hold one, so the text is cut there.
 * @param {string} dataType The C++ type.
 * @param {*} src The value.
 * @returns {*} The value as the DataType.
 * @throws {Error} When the value is out of range.
 */
function SafeCastToType(dataType, src)
{
  switch (dataType)
  {
    case "float":
      if (src < -FLT_MAX || src > FLT_MAX)
      {
        throw new Error("value out of range for structure element");
      }
      return Math.fround(src);

    case "BlueSharedString":
      {
        const end = src.indexOf("\0");
        return end < 0 ? src : src.slice(0, end);
      }

    case "Vector4":
      return src;

    default:
      if (src < numericLimits[dataType][0] || src > numericLimits[dataType][1])
      {
        throw new Error("value out of range for structure element");
      }
      return src;
  }
}

/**
 * `ExtractItem<DataType, PyConvertionFunction>( memberObject, member, size, conversionFunction )`: writes a member's
 * components, each converted from Python and cast to the DataType, a tuple of them when there are more than one.
 *
 * Carbon: ExtractItem (blueexposure/BlueStructureList.cpp:276-306)
 *
 * @adapted JavaScript has no templates: the DataType is its C++ name. Each component is written by SetComponent: its
 *   field's variable stores it, or, for a member without a field, it is written in GetComponent's layout. Carbon's
 *   conversions and SafeCastToType still give every value and every error, because the variables' own conversions are
 *   not Carbon's (a BYTE or SHORT variable truncates where Carbon refuses a value out of range). A conversion that
 *   fails throws this function's error itself, where Carbon's sets Python's error, which this tests (`PyErr_Occurred`)
 *   and throws.
 * @param {*} memberObject The member from Python.
 * @param {object} item The item.
 * @param {import("../../npm/dist/global/blueexposure/BlueStructureDefinition.js").BlueStructureDefinition} memberDef The member's definition.
 * @param {object|null} field The member's layout field, or null for a member without one.
 * @param {number} size The number of components.
 * @param {string} dataType The C++ type of a component.
 * @param {function(*): *} conversionFunction The conversion from Python.
 * @returns {void}
 * @throws {Error} When a component does not convert, or is out of range.
 */
function ExtractItem(memberObject, item, memberDef, field, size, dataType, conversionFunction)
{
  if (size > 1)
  {
    for (let compIx = 0; compIx < size; ++compIx)
    {
      const compObject = memberObject[compIx];
      const src = conversionFunction(compObject);
      const compVal = SafeCastToType(dataType, src);
      SetComponent(item, memberDef, field, size, dataType, compIx, compVal);
    }
  }
  else
  {
    const src = conversionFunction(memberObject);
    const compVal = SafeCastToType(dataType, src);
    SetComponent(item, memberDef, field, size, dataType, 0, compVal);
  }
}

/**
 * Ours: stands for CPython's `PyLong_AsLong`: a Python int, of which a bool is one, as a C `long` (64 bits). Anything
 * else throws ExtractItem's error, where CPython sets its error for ExtractItem to find.
 *
 * @param {*} obj The value.
 * @returns {number} The integer.
 * @throws {Error} When the value is not an integer.
 */
function PyLong_AsLong(obj)
{
  if (typeof obj === "boolean")
  {
    return obj ? 1 : 0;
  }
  if (!Number.isInteger(obj))
  {
    throw new Error("value can not be converted to structure");
  }
  return obj;
}

/**
 * Ours: stands for CPython's `PyLong_AsUnsignedLong`: as PyLong_AsLong, and a negative int does not convert.
 *
 * @param {*} obj The value.
 * @returns {number} The integer.
 * @throws {Error} When the value is not an integer, or is negative.
 */
function PyLong_AsUnsignedLong(obj)
{
  const value = PyLong_AsLong(obj);
  if (value < 0)
  {
    throw new Error("value can not be converted to structure");
  }
  return value;
}

/**
 * Ours: stands for CPython's `PyFloat_AsDouble`: a Python float or int (a bool included) as a double. Anything else
 * throws ExtractItem's error, where CPython sets its error for ExtractItem to find.
 *
 * @param {*} obj The value.
 * @returns {number} The number.
 * @throws {Error} When the value is not a number.
 */
function PyFloat_AsDouble(obj)
{
  if (typeof obj === "boolean")
  {
    return obj ? 1 : 0;
  }
  if (typeof obj !== "number")
  {
    throw new Error("value can not be converted to structure");
  }
  return obj;
}

/**
 * Ours: stands for CPython's `PyUnicode_AsUTF8`: a Python str. Anything else throws ExtractItem's error, where CPython
 * sets its error for ExtractItem to find.
 *
 * @param {*} obj The value.
 * @returns {string} The string.
 * @throws {Error} When the value is not a string.
 */
function PyUnicode_AsUTF8(obj)
{
  if (typeof obj !== "string")
  {
    throw new Error("value can not be converted to structure");
  }
  return obj;
}
