import { BeClasses } from "../../../global/blueexposure/registry.js";
import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "#interfaces/ITr2DebugRenderable";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildSocket.h
import { IShaderConfigurer } from "../../shader/IShaderConfigurer.js";
import { EveEntity } from "../EveEntity.js";
import { ITr2SoundEmitterOwner } from "../ITr2SoundEmitterOwner.js";
import { INotify } from "../../../blue/exposure/INotify.js";
import { IInitialize } from "../../../blue/exposure/IInitialize.js";
import { ITr2CurveSetOwner } from "../../curves/ITr2CurveSetOwner.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { IsMatch, blue, BlueList } from "#blue";
import * as CcpLog from "../../../global/logging/ccpLog.js";
import { EveChildPlug } from "./EveChildPlug.js";
import { type } from "#schema";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { quat } from "#math/quat";
import { EveChildTransform } from "./EveChildTransform.js";
import { EveSocketParameterString } from "../socket/EveSocketParameterString.js";
import { IEveEffectChildrenOwner } from "./IEveEffectChildrenOwner.js";
import { IEveSocketParameter } from "../socket/IEveSocketParameter.js";

/** A named attachment point on a ship that resolves and hot-reloads a plugged-in child resource, forwarding controller and registration calls to it. */
@be.define({
  name: "EveChildSocket",
  // EveChildSocket.h:21-31: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, EveChildTransform, ITr2CurveSetOwner, IInitialize, INotify, IEveEffectChildrenOwner, ITr2DebugRenderable, IShaderConfigurer, ITr2SoundEmitterOwner, EveEntity ],
  // EveChildSocket_Blue.cpp:11-76, in Carbon's order.
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, ITr2CurveSetOwner, IInitialize, INotify, IEveEffectChildrenOwner, IShaderConfigurer, ITr2SoundEmitterOwner, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "resPath", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "plug", be.READ ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.ATTR, "useSRT", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.METHOD, "RebuildLocalTransform", be.WRAP ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ],
    [ be.METHOD, "HandleControllerEvent", be.WRAP ],
    [ be.METHOD, "StartControllers", be.WRAP ],
    [ be.METHOD, "Reload", be.WRAP ],
    [ be.METHOD, "Rebind", be.WRAP, "BindParameters" ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildSocket extends EveSpaceObjectChild
{
  // Inherited from EveChildTransform (trinity/trinity/Eve/SpaceObject/Children/EveChildTransform.h:20-33)
  /** @carbon */
  translation = vec3.create();

  /** @carbon */
  scaling = vec3.fromValues(1, 1, 1);

  /** @carbon */
  rotation = quat.create();

  /** @carbon */
  localTransform = mat4.create();

  /** @carbon */
  worldTransform = mat4.create();

  /** @carbon */
  staticTransform = false;

  /** @carbon */
  useSRT = true;

  /** @carbon */
  useStaticRotation = false;

  /** @carbon */
  useStaticScale = false;

  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /**
   * Detaches the plug's parent and owner pointers.
   * Carbon: ~EveChildSocket (trinity/trinity/Eve/SpaceObject/Children/EveChildSocket.cpp:23-26).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.UnregisterChild(this.plug);
  }

  /** Identifies the current asynchronous native LoadObject translation. */
  _loadRequest = 0;

  /** Calls made during loading, replayed after binding in their original order. */
  _pendingPlugCalls = null;

  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  display = true;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** m_parameters (PIEveSocketParameterVector) [READ, PERSIST, NOTIFY] */


  @type.list("IEveSocketParameter")
  parameters = new BlueList(IEveSocketParameter);

  /** m_plugResPath (std::string) [READWRITE, PERSIST, NOTIFY] */


  @type.path("object")
  resPath = "";

  /** m_plug (EveChildPlugPtr) [READ] */
  @type.object.ref("EveChildPlug")
  plug = null;

  /**
   * Carbon EveChildSocket.cpp:431-437 forwards an event. Adapted: retain calls
   * made while the synchronous native load is pending in JavaScript.
   *
   * @adapted
   */
  HandleControllerEvent(name)
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.HandleControllerEvent(name));
    else this.plug?.HandleControllerEvent(name);
  }

  /**
   * Carbon BindParameters (EveChildSocket.cpp:146-178), exposed as Rebind by
   * EveChildSocket_Blue.cpp:67-72. Adapted: the existing partial port creates
   * string bindings only; already-authored parameter classes bind directly.
   *
   * @adapted
   */
  BindParameters()
  {
    if (!this.plug) return false;
    for (const parameter of this.parameters) parameter.ClearBindings();
    for (const external of this.plug.externalParameters ?? [])
    {
      let bound = this.parameters.some(parameter => parameter.BindToExternalParameter(external));
      if (!bound && typeof external.GetValue() === "string")
      {
        const parameter = new EveSocketParameterString();
        parameter.SetName(external.GetName());
        bound = parameter.BindToExternalParameter(external);
        if (bound)
        {
          parameter.SetValueToDefault();
          this.parameters.push(parameter);
        }
      }
    }
    return true;
  }

  /**
   * Blue-exposed alias for Carbon BindParameters (EveChildSocket_Blue.cpp:67).
   *
   * @implemented
   */
  Rebind()
  {
    this.BindParameters();
  }

  /**
   * Carbon EveChildSocket.cpp:174-183 propagates each bound parameter.
   *
   * @implemented
   * @carbon
   */

  Propogate()
  {
    if (this.plug) for (const parameter of this.parameters) parameter.Propagate();
  }

  /**
   * Carbon Initialize (cpp:185-191) always succeeds. Adapted: binding,
   * propagation, and deferred forwarding follow asynchronous LoadChild.
   *
   * @adapted
   * @carbon
   */

  Initialize()
  {
    const operation = this.LoadChild();
    const request = this._loadRequest;
    operation.then(loaded =>
    {
      if (request !== this._loadRequest) return;
      this.BindParameters();
      this.Propogate();
      const pending = this._pendingPlugCalls;
      this._pendingPlugCalls = null;
      if (loaded) for (const call of pending) call(this.plug);
    });
    return true;
  }

  /**
   * Carbon EveChildSocket.cpp:28-31 returns the authored plug path.
   *
   * @implemented
   * @carbon
   */

  GetPlugResPath()
  {
    return this.resPath;
  }

  /**
   * Carbon cpp:33-40 reloads only a changed path, without binding parameters.
   *
   * @adapted forward calls made during the asynchronous load after arrival;
   *   unlike Initialize, this setter does not bind or propagate parameters.
   * @carbon
   */

  SetPlugResPath(path)
  {
    if (this.resPath === path) return;
    this.resPath = path;
    const operation = this.LoadChild();
    const request = this._loadRequest;
    operation.then(loaded =>
    {
      if (request !== this._loadRequest) return;
      const pending = this._pendingPlugCalls;
      this._pendingPlugCalls = null;
      if (loaded) for (const call of pending) call(this.plug);
    });
  }

  /**
   * Carbon EveChildSocket.cpp:42-45 reloads by initializing again.
   *
   * @implemented
   */
  Reload()
  {
    this.Initialize();
  }

  /**
   * Carbon EveChildSocket.cpp:194-206 reacts to path and display changes.
   *
   * @implemented
   * @carbon
   */

  OnModified(propertyName = null)
  {
    if (IsMatch(propertyName, "resPath")) this.Initialize();
    if (IsMatch(propertyName, "display")) this.ReRegister();
    return true;
  }

  /**
   * Carbon EveChildSocket.cpp:479-497 replaces its plug through typed LoadObject.
   *
   * @adapted LoadObject is asynchronous in JS. Discard superseded completions,
   *   let the caller finish native binding and deferred forwarding. The promise
   *   resolves to the native success boolean; failure logs and leaves no plug.
   * @carbon
   */

  async LoadChild()
  {
    const request = ++this._loadRequest;
    const path = this.resPath;
    this.UnRegisterComponents();
    this.UnregisterChild(this.plug);
    this.plug = null;
    this._pendingPlugCalls = [];
    const channel = CcpLog.GetModuleChannel("trinity");
    CcpLog.CCP_LOG_CH(channel, "Loading child red file %s", path);
    let object = null;
    try
    {
      if (path) object = await blue.resMan.LoadObject(path);
    }
    catch
    {
      // Native typed loading also returns null on resource failure.
    }
    if (request !== this._loadRequest) return false;
    const plug = BeClasses.DynamicCast(object, EveChildPlug);
    if (!plug)
    {
      this._pendingPlugCalls = null;
      CcpLog.CCP_LOGERR_CH(channel, "Red file %s is invalid or not an Eve Child type.", path);
      return false;
    }
    this.plug = plug;
    this.RegisterChild(plug);
    this.RegisterComponents();
    return true;
  }

  /**
   * Propagates the owning space object to the loaded plug.
   *
   * @implemented
   * @carbon
   */

  SetOwner(owner)
  {
    if (this.GetOwner() === owner) return;
    EveSpaceObjectChild.prototype.SetOwner.call(this, owner);
    if (this.plug) this.plug.SetOwner(owner);
  }

  /**
   * Propagates a modular part tag to the loaded plug.
   *
   * @implemented
   * @carbon
   */

  SetPartTag(tag)
  {
    const next = Number(tag) >>> 0;
    if (this.GetPartTag() === next) return;
    EveSpaceObjectChild.prototype.SetPartTag.call(this, next);
    if (this.plug) this.plug.SetPartTag(next);
  }

  /**
   * Carbon cpp:423-429 forwards a variable. Adapted: replay calls made during
   * asynchronous loading after the plug has been registered and bound.
   *
   * @adapted
   */
  SetControllerVariable(name, value)
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.SetControllerVariable(name, value));
    else this.plug?.SetControllerVariable(name, value);
  }

  /**
   * Carbon cpp:447-453 starts the plug controllers. Adapted: defer starts made
   * during loading until the native registration/binding order is complete.
   *
   * @adapted
   */
  StartControllers()
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.StartControllers());
    else this.plug?.StartControllers();
  }

  /**
   * Carbon cpp:344-350 forwards to the plug. Adapted: queued while the plug is
   * still loading, as SetControllerVariable is.
   *
   * @adapted
   * @carbon
   */

  PlayAllCurveSets()
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.PlayAllCurveSets());
    else if (this.plug) this.plug.PlayAllCurveSets();
  }

  /**
   * Carbon cpp:352-358 forwards to the plug. Adapted: queued while loading.
   *
   * @adapted
   * @carbon
   */

  StopAllCurveSets()
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.StopAllCurveSets());
    else if (this.plug) this.plug.StopAllCurveSets();
  }

  /**
   * Carbon cpp:360-366 forwards to the plug. Adapted: queued while loading.
   *
   * @adapted
   * @carbon
   */

  PlayCurveSet(name, rangeName = "")
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.PlayCurveSet(name, rangeName));
    else if (this.plug) this.plug.PlayCurveSet(name, rangeName);
  }

  /**
   * Carbon cpp:368-374 forwards to the plug. Adapted: queued while loading.
   *
   * @adapted
   * @carbon
   */

  StopCurveSet(name)
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.StopCurveSet(name));
    else if (this.plug) this.plug.StopCurveSet(name);
  }

  /**
   * Carbon cpp:376-382 forwards a sample to the plug; while it loads there is no plug and the sample is dropped.
   *
   * @implemented
   * @carbon
   */

  UpdateCurveSet(name, time)
  {
    if (this.plug) this.plug.UpdateCurveSet(name, time);
  }

  /**
   * Carbon cpp:384-391: the plug's duration, 0 without one.
   *
   * @implemented
   * @carbon
   */

  GetCurveSetDuration(name)
  {
    return this.plug ? this.plug.GetCurveSetDuration(name) : 0;
  }

  /**
   * Carbon cpp:393-400: the plug's range duration, 0 without one.
   *
   * @implemented
   * @carbon
   */

  GetRangeDuration(name, rangeName)
  {
    return this.plug ? this.plug.GetRangeDuration(name, rangeName) : 0;
  }

  /**
   * Carbon EveChildSocket::RegisterComponents (cpp:212-221): forward-only to
   * the plug. Gate IsInRegistry() && plug && m_display.
   *
   * @implemented
   * @carbon
   */

  RegisterComponents()
  {
    if (this.IsInRegistry() && this.plug !== null && this.display)
    {
      this.plug.Register(this.GetComponentRegistry());
    }
  }

  /**
   * Carbon EveChildSocket::UnRegisterComponents (cpp:227-236): forwards to
   * the plug; no display re-check.
   *
   * @implemented
   * @carbon
   */

  UnRegisterComponents()
  {
    if (this.IsInRegistry() && this.plug)
    {
      this.plug.UnRegister(this.GetComponentRegistry());
    }
  }


  /**
   * Carbon GetEffectChildByName (EveChildSocket.cpp:239-246): asks the plug.
   *
   * @implemented
   * @carbon
   */

  GetEffectChildByName(name)
  {
    if (this.plug) return this.plug.GetEffectChildByName(name);
    return null;
  }

  /**
   * Carbon AddToEffectChildrenList (EveChildSocket.cpp:248-250): does nothing.
   *
   * @implemented
   * @carbon
   */

  AddToEffectChildrenList(_child)
  {
  }

  /**
   * Carbon RemoveFromEffectChildrenList (EveChildSocket.cpp:252-254): does nothing.
   *
   * @implemented
   * @carbon
   */

  RemoveFromEffectChildrenList(_child)
  {
  }
  /**
   * Carbon EveChildSocket::SetShaderOption (cpp:402-408): forwards to the plug.
   *
   * @implemented
   * @param {string} name
   * @param {string} value
   * @carbon
   */
  SetShaderOption(name, value)
  {
    if (this.plug)
    {
      return this.plug.SetShaderOption(name, value);
    }
  }

  /**
   * Carbon EveChildSocket::Setup (EveChildSocket.cpp:410-413): applies the SRT values through EveChildTransform's
   * Setup, qualified.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @carbon
   */
  Setup(scale, rotation, translation, lowestLodVisible)
  {
    EveChildTransform.prototype.Setup.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildSocket::GetDebugOptions (cpp:455-465): the plug's options.
   *
   * @implemented
   * @param {Set<string>} options
   * @carbon
   */
  GetDebugOptions(options)
  {
    if (!this.plug)
    {
      return;
    }
    const renderable = BeClasses.DynamicCast(this.plug, ITr2DebugRenderable);
    if (renderable)
    {
      renderable.GetDebugOptions(options);
    }
  }

  /**
   * Carbon EveChildSocket::RenderDebugInfo (cpp:467-477): the plug draws,
   * unless the socket is hidden or empty.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (!this.display || !this.plug)
    {
      return;
    }
    const renderable = BeClasses.DynamicCast(this.plug, ITr2DebugRenderable);
    if (renderable)
    {
      renderable.RenderDebugInfo(renderer);
    }
  }

  /**
   * Carbon EveChildSocket::FindSoundEmitter (cpp:499-506): the plug's emitter.
   *
   * @implemented
   * @carbon
   */

  FindSoundEmitter(name)
  {
    if (this.plug)
    {
      return this.plug.FindSoundEmitter(name);
    }
    return null;
  }


  /**
   * Leaves observer attachment to owners that override this native default.
   *
   * @implemented
   * @param {object} _observer The TriObserverLocal supplied by the caller.
   * @returns {void}
   * @carbon
   * @delegates ITr2SoundEmitterOwner#AddObserver
   */
  AddObserver(_observer)
  {
    return ITr2SoundEmitterOwner.prototype.AddObserver.call(this, _observer);
  }

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveChildSocket
   * inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} out Receives the local transform, which Carbon returns by value.
   * @returns {Float32Array} out.
   * @delegates EveChildTransform#ComputeLocalTransform
   * @carbon
   */
  ComputeLocalTransform(out)
  {
    return EveChildTransform.prototype.ComputeLocalTransform.call(this, out);
  }

  /**
   * Carbon EveChildTransform::RebuildLocalTransform (EveChildTransform.cpp:19-25): recomposes the local transform from
   * the SRT values when useSRT is set. EveChildSocket inherits it unchanged.
   *
   * @implemented
   * @returns {void}
   * @delegates EveChildTransform#RebuildLocalTransform
   * @carbon
   */
  RebuildLocalTransform()
  {
    return EveChildTransform.prototype.RebuildLocalTransform.call(this);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticRotation (EveChildTransform.cpp:47-51): latches useStaticRotation, then
   * sets up. EveChildSocket inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticRotation
   * @carbon
   */
  SetupWithStaticRotation(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticRotation.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticTransform (EveChildTransform.cpp:53-57): latches staticTransform, then
   * sets up. EveChildSocket inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticTransform
   * @carbon
   */
  SetupWithStaticTransform(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticTransform.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::UpdateTransform (EveChildTransform.cpp:59-99): derives the world transform from the
   * parent's for this frame. EveChildSocket inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} parentTransform The parent's transform, read only.
   * @returns {void}
   * @delegates EveChildTransform#UpdateTransform
   * @carbon
   */
  UpdateTransform(parentTransform)
  {
    return EveChildTransform.prototype.UpdateTransform.call(this, parentTransform);
  }

  /**
   * Whether this entity currently belongs to a component registry.
   * Carbon: EveEntity::IsInRegistry (EveEntity.cpp:52-55), inherited unchanged.
   *
   * @implemented
   * @returns {boolean} True while registered.
   * @carbon
   * @delegates EveEntity#IsInRegistry
   */
  IsInRegistry()
  {
    return EveEntity.prototype.IsInRegistry.call(this);
  }

  /**
   * Joins a component registry, leaving the previous one first.
   * Carbon: EveEntity::Register (EveEntity.cpp:59-78), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to join.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#Register
   */
  Register(registry)
  {
    return EveEntity.prototype.Register.call(this, registry);
  }

  /**
   * Leaves the given registry when it is the one this entity is in.
   * Carbon: EveEntity::UnRegister (EveEntity.cpp:82-95), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to leave.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegister
   */
  UnRegister(registry)
  {
    return EveEntity.prototype.UnRegister.call(this, registry);
  }

  /**
   * Asks the current registry to re-evaluate this entity's components.
   * Carbon: EveEntity::ReRegister (EveEntity.cpp:97-103), inherited unchanged.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#ReRegister
   */
  ReRegister()
  {
    return EveEntity.prototype.ReRegister.call(this);
  }

  /**
   * The registry this entity belongs to, or null.
   * Carbon: EveEntity::GetComponentRegistry (EveEntity.cpp:105-108), inherited unchanged.
   *
   * @implemented
   * @returns {EveComponentRegistry|null} The registry.
   * @carbon
   * @delegates EveEntity#GetComponentRegistry
   */
  GetComponentRegistry()
  {
    return EveEntity.prototype.GetComponentRegistry.call(this);
  }

  /**
   * The registry slot index recorded for a component bit.
   * Carbon: EveEntity::GetComponentIndex (EveEntity.cpp:110-117), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {number|undefined} The slot index, or undefined.
   * @carbon
   * @delegates EveEntity#GetComponentIndex
   */
  GetComponentIndex(componentBit)
  {
    return EveEntity.prototype.GetComponentIndex.call(this, componentBit);
  }

  /**
   * Records the slot index a registry assigned for a component bit.
   * Carbon: EveEntity::SetComponentState (EveEntity.cpp:119-133), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @param {number} index The slot index.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#SetComponentState
   */
  SetComponentState(componentBit, index)
  {
    return EveEntity.prototype.SetComponentState.call(this, componentBit, index);
  }

  /**
   * Drops the recorded slot index for a component bit.
   * Carbon: EveEntity::RemoveComponentState (EveEntity.cpp:135-142), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#RemoveComponentState
   */
  RemoveComponentState(componentBit)
  {
    return EveEntity.prototype.RemoveComponentState.call(this, componentBit);
  }
}

// EveChildSocket_Blue.cpp: native exposure; unported contracts: IShaderConfigurer.
