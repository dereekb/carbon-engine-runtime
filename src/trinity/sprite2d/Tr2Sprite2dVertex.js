import { exposure as be } from "#be";
import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Sprite2d/Tr2Sprite2dPolygon.h
// Source: trinity/trinity/Sprite2d/Tr2Sprite2dPolygon.cpp
// Source: trinity/trinity/Sprite2d/Tr2Sprite2dPolygon_Blue.cpp
// Promoted to hand-maintained source 2026-08-22; texture-coordinate accessors are maintained here.
import { type } from "#schema";
import { Tr2Sprite2dVertexBase } from "./Tr2Sprite2dVertexBase.js";
import { vec2 } from "#math/vec2";
import { vec4 } from "#math/vec4";

/**
 * Represents one Sprite2D polygon vertex with two texture-coordinate channels
 * (Tr2Sprite2dPolygon.h:21-32; constructor Tr2Sprite2dPolygon.cpp:173-179).
 */
@be.define({
  name: "Tr2Sprite2dVertex",
  // Tr2Sprite2dPolygon.h:21-23: the C++ base list, in Carbon's order.
  inherit: [ IRoot, Tr2Sprite2dVertexBase ],
  members: [
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.PROP, "color" ],
    [ be.METHOD, "GetTexCoord", be.WRAP ],
    [ be.METHOD, "SetTexCoord", be.WRAP ]
  ]
})
export class Tr2Sprite2dVertex extends Tr2Sprite2dVertexBase
{
  /**
   * IRoot's runtime graph state, declared here because IRoot is this class's second base and nothing copies a second
   * base's fields (see `IRoot.__cjs`).
   *
   * @type {?object}
   */
  __cjs = null;

  /**
   * Blue `color` property: Carbon `MAP_PROPERTY( "color", GetColor, SetColor )`, READWRITE and not persisted
   * (Tr2Sprite2dPolygon_Blue.cpp:521). GetColor/SetColor only reads and write the inherited `color` storage.
   * Adapted: the base declares `color` as an instance field, which would shadow a prototype accessor of the same
   * name, so the field is redeclared here to carry the exposure; reads and writes reach the same storage the
   * Carbon property methods do.
   * @type {Float32Array}
   * Carbon: MAP_PROPERTY (trinity/trinity/Sprite2d/Tr2Sprite2dPolygon_Blue.cpp:521); getter GetColor, setter SetColor only reads and write color.
   */
  @type.color
  color = vec4.fromValues(1, 1, 1, 1);

  /**
   * Carbon method GetTexCoord (MAP_METHOD_AND_WRAP; Tr2Sprite2dPolygon.cpp:187-191).
   *
   * @adapted Carbon only `CCP_ASSERT( i < 2 )`s and reads out of bounds in release builds; JS cannot reproduce
   *   that undefined read, so it throws as the debug assert does.
   * @param {number} i Texture coordinate index, 0 or 1.
   * @returns {Float32Array} A copy of the coordinate.
   */
  GetTexCoord(i)
  {
    return vec2.clone(this.texCoord[Tr2Sprite2dVertex.checkIndex(i)]);
  }

  /**
   * Carbon method SetTexCoord (MAP_METHOD_AND_WRAP; Tr2Sprite2dPolygon.cpp:182-186).
   *
   * @adapted as GetTexCoord, an index of 2 or more throws instead of writing out of bounds.
   * @param {number} i Texture coordinate index, 0 or 1.
   * @param {Float32Array|number[]} uv New coordinate.
   * @returns {void}
   */
  SetTexCoord(i, uv)
  {
    vec2.copy(this.texCoord[Tr2Sprite2dVertex.checkIndex(i)], uv);
  }

  /**
   * Carbon Tr2Sprite2dVertex::SetColor (Tr2Sprite2dPolygon.cpp:193-196).
   *
   * @implemented
   * @param {Float32Array|number[]} c New RGBA colour.
   * @returns {void}
   * @carbon
   */

  SetColor(c)
  {
    vec4.copy(this.color, c);
  }

  /**
   * Carbon Tr2Sprite2dVertex::GetColor (Tr2Sprite2dPolygon.cpp:197-200).
   *
   * @implemented
   * @returns {Float32Array} A copy of the colour.
   * @carbon
   */

  GetColor()
  {
    return vec4.clone(this.color); // alloc: native value return belongs to the caller
  }

  /**
   * Stands in for `CCP_ASSERT( i < 2 )` (Tr2Sprite2dPolygon.cpp:184, 189).
   * Ours: JS has no assert macro; see GetTexCoord for why it throws.
   * @param {number} i Requested index.
   * @returns {number} The index when valid.
   */
  static checkIndex(i)
  {
    if (i !== 0 && i !== 1) throw new RangeError("texture coordinate index must be 0 or 1");
    return i;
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
