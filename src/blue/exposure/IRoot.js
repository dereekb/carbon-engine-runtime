// Source: blueexposure/include/BlueTypes.h:483-510 (IRoot).
// Source: blueexposure/include/BlueClass.h:31-161 (RootQIImpl, RootRefLock: the bodies Carbon wraps around a class).
import { exposure as be } from "#be";
import { BeClasses } from "./classes/registry.js";
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { ICjsGraphRoot } from "../../global/graph/ICjsGraphRoot.js";

/**
 * Carbon's `IRoot`: the interface every Blue object implements, responsible only for real Blue behaviour.
 * Carbon's interface is pure virtual; `RootQIImpl` and `RootRefLock` supply the bodies, which live here in JavaScript.
 * `QueryInterface` forwards to `BeClasses`. Lock and Unlock remain deferred no-ops; reference-count introspection
 * remains unsupported.
 *
 * Our graph ingress belongs to {@link ICjsGraphRoot}: values, guid, the planned OnModified door and destruct doors.
 * The graph state and doors are inherited from that root; Carbon's methods remain declared here.
 *
 * Carbon: IRoot (blueexposure/include/BlueTypes.h:483-510)
 */
export class IRoot extends ICjsGraphRoot
{
  /**
   * `ClassType()`: the class's Blue type information, from the class-info
   * store (`ClassInfo.exposeToBlue`), as Carbon's `ClassType_()` returns the
   * `Be::ClassInfo` its exposure macros built.
   *
   * @carbon
   * @adapted Carbon's is generated per class by `EXPOSE_TO_BLUE`; one body
   *   serves every class here, keyed by the object's constructor.
   * @returns {ClassInfo} The concrete class's information.
   */
  ClassType()
  {
    return ClassInfo.exposeToBlue(this.constructor);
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
   */
  QueryInterface(riid, options = 0)
  {
    return BeClasses.QueryThisInterface(this, riid, this.constructor, options);
  }

  /**
   * `Lock()`: `RootRefLock` adds a reference (BlueClass.h:85-89).
   *
   * @carbon
   * @notImplemented No reference counting or destruction is performed; this is a no-op until lifetime policy is implemented.
   * @returns {void}
   */
  Lock()
  {
  }

  /**
   * `Unlock()`: `RootRefLock` releases a reference and deletes the object at
   * zero (BlueClass.h:91-98).
   *
   * @carbon
   * @notImplemented No reference counting or destruction is performed; this is a no-op until lifetime policy is implemented.
   * @returns {void}
   */
  Unlock()
  {
  }

  /**
   * `GetFlags()`: the reference-lock flags (BlueClass.h:100-103).
   *
   * @carbon
   * @notSupported the flags belong to the reference count, which garbage
   *   collection replaces.
   * @returns {never}
   * @throws {Error} Always.
   */
  GetFlags()
  {
    throw new Error("IRoot.GetFlags: JavaScript garbage collection decides object lifetimes, so there are no reference-lock flags.");
  }

  /**
   * `GetRefCount()` (BlueClass.h:105-108).
   *
   * @carbon
   * @notSupported JavaScript garbage collection decides an object's lifetime
   *   and reports no reference count.
   * @returns {never}
   * @throws {Error} Always.
   */
  GetRefCount()
  {
    throw new Error("IRoot.GetRefCount: JavaScript garbage collection decides object lifetimes and reports no reference count.");
  }

  /**
   * `GetRootObject()`: the object's base pointer (BlueClass.h:42-45).
   *
   * @carbon
   * @adapted JavaScript has one object identity, without base-pointer offsets.
   * @returns {IRoot} This object.
   */
  GetRootObject()
  {
    return this;
  }

  /**
   * `FinalDelete()` (protected): the delayed delete `BlueClasses` runs once a
   * reference count reaches zero (BlueClass.h:146-161).
   *
   * @carbon
   * @notSupported The destruction manager's FinalDelete owns ordered JavaScript ending; this native self-delete
   *   entry has no reference count reaching zero.
   * @returns {never}
   * @throws {Error} Always.
   */
  _FinalDelete()
  {
    throw new Error("IRoot.FinalDelete: native self-delete is unsupported; desMan.FinalDelete owns ending and garbage collection owns memory.");
  }
}

be.define({ name: "IRoot" })(IRoot);
