import { exposure as be } from "#be";
import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/UI/Tr2PresentParameters.h
// Source: trinity/trinity/UI/Tr2PresentParameters.cpp
// Source: trinity/trinity/UI/Tr2PresentParameters_Blue.cpp
import { type } from "#schema";
import { PresentInterval, SwapEffect } from "#consts/render-context";
import { Tr2PresentParametersAL } from "../../trinityal/Tr2PresentParametersAL.js";

/**
 * Native IRoot presentation record over AL storage. Width and height accessors
 * adapt Blue's nested member offsets to the existing JavaScript property path.
 * Its exposure table advertises no concrete or secondary query interfaces.
 */
@be.define({
  name: "Tr2PresentParameters",
  // Tr2PresentParameters.h:7-9: the C++ base list, in Carbon's order.
  inherit: [ IRoot, Tr2PresentParametersAL ],
  // Tr2PresentParameters_Blue.cpp:11-27, in Carbon's order.
  members: [
    [ be.ATTR, "backBufferWidth", be.READWRITE ],
    [ be.ATTR, "backBufferHeight", be.READWRITE ],
    [ be.ATTR, "windowed", be.READWRITE ],
    [ be.ATTR_CHOOSER, "software", be.READWRITE | be.ENUM, "trinity.TriDevice.DeviceType" ]
  ]
})

export class Tr2PresentParameters extends Tr2PresentParametersAL
{
  /**
   * IRoot's runtime graph state, declared here because IRoot is this class's second base and nothing copies a second
   * base's fields (see `IRoot.__cjs`).
   *
   * @type {?object}
   */
  __cjs = null;

  /**
   * Reads mode.width: Carbon's MAP_ATTRIBUTE("backBufferWidth", mode.width,
   * Be::READWRITE) (Tr2PresentParameters_Blue.cpp:13): an attribute over this
   * accessor onto the nested AL record.
   *
   * @adapted
   * @returns {number} Back-buffer pixel width.
   */
  @type.uint32
  get backBufferWidth()
  {
    return this.mode.width;
  }

  /**
   * Writes mode.width. @param {number} value Back-buffer pixel width.
   *
   * @adapted
   */
  set backBufferWidth(value)
  {
    this.mode.width = value;
  }

  /**
   * Reads mode.height: Carbon's MAP_ATTRIBUTE("backBufferHeight", mode.height,
   * Be::READWRITE) (Tr2PresentParameters_Blue.cpp:18): an attribute over this
   * accessor onto the nested AL record.
   *
   * @adapted
   * @returns {number} Back-buffer pixel height.
   */
  @type.uint32
  get backBufferHeight()
  {
    return this.mode.height;
  }

  /**
   * Writes mode.height. @param {number} value Back-buffer pixel height.
   *
   * @adapted
   */
  set backBufferHeight(value)
  {
    this.mode.height = value;
  }

  /** Native windowed member, initialized false by the UI constructor. */
  @type.boolean
  windowed = false;

  /**
   * Native bool with the existing hardware/software chooser identity.
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/UI/Tr2PresentParameters_Blue.cpp:27); chooser TriDeviceTypeChooser (trinity/trinity/TriDevice_Blue.cpp:151).
   */
  @type.boolean
  @type.enum("trinity.TriDevice.DeviceType")
  software = false;

  // Explicit values from the native UI constructor, not added Blue members.
  /**
   * Requested swap-chain back-buffer count (native uint32_t); the UI constructor sets zero.
   * @type {number}
   */
  backBufferCount = 0;
  /**
   * Requested multisample type (native uint32_t); the UI constructor sets zero.
   * @type {number}
   */
  msaaType = 0;
  /**
   * Multisample quality level (native uint32_t); the UI constructor sets zero.
   * @type {number}
   */
  msaaQuality = 0;
  /**
   * Native SwapEffect policy for presenting back buffers; the UI default is DISCARD.
   * @type {number}
   */
  swapEffect = SwapEffect.SWAP_EFFECT_DISCARD;
  /**
   * Opaque native Tr2WindowHandle identifying the output window. Carbon's
   * Tr2WindowHandle is an HWND pointer and the UI constructor assigns it 0, the
   * null pointer (Tr2PresentParameters.cpp:13), so the default is null.
   * @type {unknown}
   */
  outputWindow = null;
  /**
   * Native PresentInterval synchronization setting; the UI default is ONE refresh interval.
   * @type {number}
   */
  presentInterval = PresentInterval.PRESENT_INTERVAL_ONE;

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
   * `ClassType()`: the class's Blue type information, from the class-info
   * store (`ClassInfo.exposeToBlue`), as Carbon's `ClassType_()` returns the
   * `Be::ClassInfo` its exposure macros built.
   *
   * @carbon
   * @adapted Carbon's is generated per class by `EXPOSE_TO_BLUE`; one body
   *   serves every class here, keyed by the object's constructor.
   * @returns {ClassInfo} The concrete class's information.
   * @delegates IRoot#ClassType
   */
  ClassType()
  {
    return IRoot.prototype.ClassType.call(this);
  }

  /**
   * `QueryInterface( riid, ppv, options )`: `RootQIImpl` forwards to
   * `BeClasses->QueryThisInterface( this, riid, ppv, ClassType_(), options )`
   * (BlueClass.h:38-40), and so does this.
   *
   * @carbon
   * @adapted the object or null is the return value in place of Carbon's
   *   out-pointer and bool, and the class itself stands for `ClassType_()`, as
   *   `BlueClasses.QueryThisInterface` takes it.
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
   * `Unlock()`: `RootRefLock` releases a reference and deletes the object at
   * zero (BlueClass.h:91-98).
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
   * @notSupported the flags belong to the reference count, which garbage
   *   collection replaces.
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
   * @notSupported JavaScript garbage collection decides an object's lifetime
   *   and reports no reference count.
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
   * `FinalDelete()` (protected): the delayed delete `BlueClasses` runs once a
   * reference count reaches zero (BlueClass.h:146-161).
   *
   * @carbon
   * @notSupported JavaScript garbage collection frees objects; nothing reaches
   *   a zero count to delete.
   * @returns {never}
   * @throws {Error} Always.
   * @delegates IRoot#_FinalDelete
   */
  _FinalDelete()
  {
    return IRoot.prototype._FinalDelete.call(this);
  }
}

