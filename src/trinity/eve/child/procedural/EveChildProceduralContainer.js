import { BeClasses } from "../../../../global/blueexposure/registry.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/EveChildProceduralContainer.h
import { exposure as be } from "#be";
import { INotify } from "../../../../blue/exposure/INotify.js";
import { IShaderConfigurer } from "../../../shader/IShaderConfigurer.js";
import { ITr2DebugRenderable } from "#interfaces/ITr2DebugRenderable";
import { EveEntity } from "../../EveEntity.js";
import { ITr2SoundEmitterOwner } from "../../ITr2SoundEmitterOwner.js";
import { IListNotify } from "../../../../blue/exposure/IListNotify.js";
import { IInitialize } from "../../../../blue/exposure/IInitialize.js";
import { ITr2CurveSetOwner } from "../../../curves/ITr2CurveSetOwner.js";
import { IEveSpaceObjectChild } from "../IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "../EveSpaceObjectChild.js";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { IsMatch, BlueClasses } from "#blue";
import { quat } from "#math/quat";
import { IEveInheritPropertiesOwner } from "../../IEveInheritPropertiesOwner.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { EveChildTransform, applyTransformModifiers } from "../EveChildTransform.js";
import { EveChildUpdateParams } from "../../EveChildUpdateParams.js";
import { Tr2Lod } from "../../EveLODHelper.js";
import { BlueList } from "#blue";
import { IEveChildTransformModifier } from "../modifiers/IEveChildTransformModifier.js";

/** EveChildProceduralContainer (eve/child/procedural) - generated from schema shapeHash 91d6cbc5.... */
@be.define({
  name: "EveChildProceduralContainer",
  // EveChildProceduralContainer.h:15-26: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, ITr2CurveSetOwner, IEveInheritPropertiesOwner, EveChildTransform, ITr2SoundEmitterOwner, IInitialize, INotify, IListNotify, ITr2DebugRenderable, IShaderConfigurer, EveEntity ],
  // EveChildProceduralContainer_Blue.cpp:9-48, in Carbon's order.
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, ITr2CurveSetOwner, IInitialize, IListNotify, IShaderConfigurer, ITr2SoundEmitterOwner, IEveInheritPropertiesOwner, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.ATTR, "useSRT", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useStaticRotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "selectionMethod", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "selectedObject", be.READ ],
    [ be.ATTR, "transformModifiers", be.READ | be.PERSIST ],
    [ be.METHOD, "RebuildLocalTransform", be.WRAP ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ],
    [ be.METHOD, "HandleControllerEvent", be.WRAP ],
    [ be.METHOD, "StartControllers", be.WRAP ],
    [ be.METHOD, "GetMethodVariableName", be.WRAP ],
    [ be.METHOD, "SetProceduralContainerVariable", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildProceduralContainer extends EveSpaceObjectChild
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
   * Detaches the selected child's parent and owner pointers.
   * Carbon: ~EveChildProceduralContainer (trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/EveChildProceduralContainer.cpp:15-18).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.UnregisterChild(this.selectedObject);
  }

  /** @carbon */
  _proceduralContainerVariables = new Map();

  /** m_transformModifiers (PIEveChildTransformModifierVector) [READ, PERSIST] */

  @type.list("IEveChildTransformModifier")
  transformModifiers = new BlueList(IEveChildTransformModifier);

  /** m_selectedObject (IEveSpaceObjectChildPtr) [READ] */
  @type.object.ref("IEveSpaceObjectChild")
  selectedObject = null;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** m_display (bool) [READWRITE, PERSIST] */

  @type.boolean
  display = true;

  /** m_selectionMethod (IEveProceduralSelectionMethodPtr) [READWRITE, PERSIST] */

  @type.object.ref("IEveProceduralSelectionMethod")
  selectionMethod = null;

  /**
   * Carbon EveChildProceduralContainer::Initialize (cpp:29-32).
   *
   * @implemented
   * @carbon
   */

  Initialize()
  {
    return true;
  }

  /**
   * Carbon EveChildProceduralContainer::OnModified (cpp:306-313): a display
   * change re-registers with the scene component registry.
   *
   * @implemented
   * @param {*} [value=null] The modified member, by exposed name.
   * @returns {boolean} Always true.
   * @carbon
   */

  OnModified(value = null)
  {
    if (IsMatch(value, "display"))
    {
      this.ReRegister();
    }
    return true;
  }

  /**
   * Carbon EveChildProceduralContainer::OnListModified (cpp:34-36) is an
   * intentional no-op.
   *
   * @implemented
   * @carbon
   */

  OnListModified(_event = 0, _key = 0, _key2 = 0, _value = null, _list = null)
  {
  }

  /**
   * Carbon method GetName (cpp:19-22).
   *
   * @implemented
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Carbon method SetName (cpp:24-27).
   *
   * @implemented
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Carbon EveChildProceduralContainer::ConfigureSelectedObject
   * (cpp:127-149): pull the newly selected child from the selection method
   * and replay the stored procedural variables into it, then swap it in -
   * the old object leaves the component registry and the child hierarchy,
   * the new one joins both, each through Carbon's BlueCastPtr<EveEntity>
   * (cpp:138, 145), a silent QueryThisInterface that answers null for no
   * selection. The only caller checks the selection method first (cpp:94-97).
   *
   * @implemented
   * @carbon
   */

  ConfigureSelectedObject()
  {
    const child = this.selectionMethod.GetSelectedChild();
    if (child)
    {
      for (const [name, value] of this._proceduralContainerVariables)
      {
        child.SetProceduralContainerVariable(name, value);
      }
    }

    const registry = this.GetComponentRegistry();
    const previous = this.selectedObject && BeClasses.QueryThisInterface(this.selectedObject, EveEntity, this.selectedObject.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
    if (previous)
    {
      previous.UnRegister(registry);
    }
    this.UnregisterChild(this.selectedObject);

    this.selectedObject = child;

    this.RegisterChild(this.selectedObject);
    const next = this.selectedObject && BeClasses.QueryThisInterface(this.selectedObject, EveEntity, this.selectedObject.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
    if (next)
    {
      next.Register(registry);
    }
  }

  /**
   * Carbon EveChildProceduralContainer::RegisterWithQuadRenderer (cpp:62-68):
   * forwards to the selected object.
   *
   * @implemented
   * @param {Tr2QuadRenderer} quadRenderer
   * @carbon
   */

  RegisterWithQuadRenderer(quadRenderer)
  {
    if (this.selectedObject !== null)
    {
      this.selectedObject.RegisterWithQuadRenderer(quadRenderer);
    }
  }

  /**
   * Carbon EveChildProceduralContainer::AddQuadsToQuadRenderer (cpp:70-81):
   * forwards to the selected object while displayed.
   *
   * @implemented
   * @param {TriFrustum} frustum
   * @param {Tr2QuadRenderer} quadRenderer
   * @carbon
   */

  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (!this.display)
    {
      return;
    }

    if (this.selectedObject !== null)
    {
      this.selectedObject.AddQuadsToQuadRenderer(frustum, quadRenderer);
    }
  }

  /**
   * Carbon EveChildProceduralContainer::SetOwner (cpp:386-396): a change of
   * owner also reaches the selected object.
   *
   * @implemented
   * @param {IEveSpaceObject2|null} owner
   * @carbon
   */

  SetOwner(owner)
  {
    if (this.GetOwner() !== owner)
    {
      EveSpaceObjectChild.prototype.SetOwner.call(this, owner);
      if (this.selectedObject)
      {
        this.selectedObject.SetOwner(owner);
      }
    }
  }

  /**
   * Carbon EveChildProceduralContainer::SetPartTag (cpp:398-408): a change of
   * part tag also reaches the selected object.
   *
   * @implemented
   * @param {number} tag
   * @carbon
   */

  SetPartTag(tag)
  {
    if (this.GetPartTag() !== tag)
    {
      EveSpaceObjectChild.prototype.SetPartTag.call(this, tag);
      if (this.selectedObject)
      {
        this.selectedObject.SetPartTag(tag);
      }
    }
  }

  /**
   * Carbon method GetMethodVariableName (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  GetMethodVariableName()
  {
    return this.selectionMethod ? this.selectionMethod.GetProceduralMethodVariable() : "methodUnassigned";
  }

  /**
   * Carbon method HandleControllerEvent (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  HandleControllerEvent(name)
  {
    this.selectedObject?.HandleControllerEvent(name);
  }

  /**
   * Carbon method SetControllerVariable (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  SetControllerVariable(name, value)
  {
    this.selectedObject?.SetControllerVariable(name, value);
  }

  /**
   * Carbon method SetProceduralContainerVariable (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  SetProceduralContainerVariable(name, value)
  {
    const key = String(name);
    const next = Number(value);
    this._proceduralContainerVariables.set(key, next);
    if (this.selectionMethod) this.selectionMethod.SetProceduralMethodVariable(key, next);
  }

  /**
   * Carbon method StartControllers (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  StartControllers()
  {
    this.selectedObject?.StartControllers();
  }

  /**
   * Sync-side frame update (Carbon EveChildProceduralContainer::
   * UpdateSyncronous, cpp:91-107): rebase the params onto this container's
   * world transform, tick the selected child, then reconfigure when the
   * selection method reports a change.
   *
   * @implemented
   * @param {Object} updateContext - frame context (EveUpdateContext)
   * @param {EveChildUpdateParams} params
   * @carbon
   */

  UpdateSyncronous(updateContext, params)
  {
    const newParams = EveChildProceduralContainer._DeriveChildParams(params);
    newParams.isVisible = (params?.isVisible !== false) && this.display;
    newParams.childParent = this;
    mat4.copy(newParams.localToWorldTransform, this.worldTransform);

    this.selectedObject?.UpdateSyncronous(updateContext, newParams);

    if (this.selectionMethod && this.selectionMethod.IsSelectedChildModified())
    {
      this.ConfigureSelectedObject();
    }
  }

  /**
   * Per-frame async update (Carbon EveChildProceduralContainer::
   * UpdateAsyncronous, cpp:109-134): rebuild the world transform from the
   * parent (the Carbon row-vector m_localTransform * parentTransform
   * composition lives in EveChildTransform.UpdateTransform as
   * mat4.multiply(world, parent, local)), fold the transform modifiers, then
   * fan out to the selected child and the selection method.
   *
   * @implemented
   * @param {Object} updateContext - frame context (EveUpdateContext)
   * @param {EveChildUpdateParams} params - localToWorldTransform + boneCount/bones
   * @returns {Float32Array} worldTransform
   * @carbon
   */

  UpdateAsyncronous(updateContext, params)
  {
    const parentTransform = params?.localToWorldTransform;

    if (parentTransform && parentTransform.length === 16)
    {
      this.UpdateTransform(parentTransform);
    }

    applyTransformModifiers(this, params?.boneCount ?? 0, params?.bones ?? null);

    const newParams = EveChildProceduralContainer._DeriveChildParams(params);
    newParams.isVisible = (params?.isVisible !== false) && this.display;
    newParams.childParent = this;
    mat4.copy(newParams.localToWorldTransform, this.worldTransform);

    this.selectedObject?.UpdateAsyncronous(updateContext, newParams);

    if (this.selectionMethod) this.selectionMethod.UpdateAsyncronous(updateContext, newParams);

    return this.worldTransform;
  }

  /**
   * Carbon EveChildProceduralContainer::UpdateVisibility (cpp:38-49): gate on
   * display, then forward the unchanged parent transform/LOD to the selected
   * child.
   *
   * @implemented
   * @carbon
   */

  UpdateVisibility(updateContext, parentTransform = null, parentLod = Tr2Lod.TR2_LOD_HIGH)
  {
    if (!this.display)
    {
      return;
    }

    this.selectedObject?.UpdateVisibility(updateContext, parentTransform, parentLod);
  }

  /**
   * Carbon EveChildProceduralContainer::GetRenderables (cpp:51-57).
   *
   * @implemented
   * @carbon
   */

  GetRenderables(out)
  {
    if (this.display && this.selectedObject)
    {
      this.selectedObject.GetRenderables(out);
    }
    return out;
  }

  /**
   * Carbon EveChildProceduralContainer::GetBoundingSphere (cpp:59-69): the
   * selected child's sphere or nothing. The child sphere is a per-call local
   * rather than module scratch because procedural containers nest through
   * their selected children; this is a bounds query, not the per-frame hot
   * path.
   *
   * @implemented
   * @carbon
   */

  GetBoundingSphere(out, _query = 0)
  {
    const childSphere = vec4.create();
    if (this.selectedObject && this.selectedObject.GetBoundingSphere(childSphere, 0))
    {
      vec4.copy(out, childSphere);
      return true;
    }
    return false;
  }

  /**
   * Carbon GetLocalToWorldTransform( Matrix& ) (EveChildProceduralContainer.cpp:181-184): copies the world transform into out, and returns out.
   *
   * @implemented
   * @param {mat4} out - receives the transform
   * @returns {mat4} out
   * @carbon
   */

  GetLocalToWorldTransform(out)
  {
    return mat4.copy(out, this.worldTransform);
  }

  /**
   * Carbon EveChildProceduralContainer::ChangeLOD (cpp:186-192).
   *
   * @implemented
   * @carbon
   */

  ChangeLOD(lod)
  {
    if (this.selectedObject) this.selectedObject.ChangeLOD(lod);
  }

  /**
   * Carbon EveChildProceduralContainer::PlayCurveSet (cpp:187-193): the selected child, when it owns curve sets.
   *
   * @implemented
   * @carbon
   */

  PlayCurveSet(name, rangeName = "")
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2CurveSetOwner);
    if (owner) owner.PlayCurveSet(name, rangeName);
  }

  /**
   * Carbon EveChildProceduralContainer::StopCurveSet (cpp:218-224).
   *
   * @implemented
   * @carbon
   */

  StopCurveSet(name)
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2CurveSetOwner);
    if (owner) owner.StopCurveSet(name);
  }

  /**
   * Carbon EveChildProceduralContainer::UpdateCurveSet (cpp:226-232).
   *
   * @implemented
   * @carbon
   */

  UpdateCurveSet(name, time)
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2CurveSetOwner);
    if (owner) owner.UpdateCurveSet(name, time);
  }

  /**
   * Carbon EveChildProceduralContainer::GetCurveSetDuration (cpp:234-244).
   *
   * @implemented
   * @carbon
   */

  GetCurveSetDuration(name)
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2CurveSetOwner);
    return owner ? Math.max(0, owner.GetCurveSetDuration(name)) : 0;
  }

  /**
   * Carbon EveChildProceduralContainer::GetRangeDuration (cpp:246-256).
   *
   * @implemented
   * @carbon
   */

  GetRangeDuration(name, rangeName)
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2CurveSetOwner);
    return owner ? Math.max(0, owner.GetRangeDuration(name, rangeName)) : 0;
  }

  /**
   * Carbon EveChildProceduralContainer::PlayAllCurveSets (cpp:202-208).
   *
   * @implemented
   * @carbon
   */

  PlayAllCurveSets()
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2CurveSetOwner);
    if (owner) owner.PlayAllCurveSets();
  }

  /**
   * Carbon EveChildProceduralContainer::StopAllCurveSets (cpp:210-216).
   *
   * @implemented
   * @carbon
   */

  StopAllCurveSets()
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2CurveSetOwner);
    if (owner) owner.StopAllCurveSets();
  }

  /**
   * Carbon EveChildProceduralContainer::Setup (EveChildProceduralContainer.cpp:251-254): applies the SRT values
   * through EveChildTransform's Setup, qualified.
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
   * Carbon EveChildProceduralContainer::FindSoundEmitter (cpp:287-298): the
   * selected child through Carbon's ITr2SoundEmitterOwner dynamic_cast.
   *
   * @implemented
   * @carbon
   */

  FindSoundEmitter(name)
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2SoundEmitterOwner);
    return owner ? owner.FindSoundEmitter(name) : null;
  }

  /**
   * Carbon EveChildProceduralContainer::AddTransformModifier
   * (cpp:300-303).
   *
   * @implemented
   * @carbon
   */

  AddTransformModifier(modifier)
  {
    this.transformModifiers.push(modifier);
  }

  /**
   * Carbon EveChildProceduralContainer::SetShaderOption (cpp:305-311).
   *
   * @implemented
   * @carbon
   */

  SetShaderOption(name, value)
  {
    if (this.selectedObject) this.selectedObject.SetShaderOption(name, value);
  }

  /**
   * Carbon EveChildProceduralContainer::SetInheritProperties (cpp:346-356):
   * the IEveInheritPropertiesOwner BlueCast is the instanceof gate.
   *
   * @implemented
   * @carbon
   */

  SetInheritProperties(colorSet)
  {
    if (BeClasses.DynamicCast(this.selectedObject, IEveInheritPropertiesOwner)) this.selectedObject.SetInheritProperties(colorSet);
  }

  /**
   * Carbon EveChildProceduralContainer::RegisterComponents (cpp:315-326):
   * forward-only to the selected object, through Carbon's BlueCastPtr<EveEntity>
   * (cpp:321), a silent QueryThisInterface that answers null for no selection.
   * Gate m_display.
   *
   * @implemented
   * @carbon
   */

  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.display)
    {
      const entity = this.selectedObject && BeClasses.QueryThisInterface(this.selectedObject, EveEntity, this.selectedObject.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.Register(registry);
    }
  }

  /**
   * Carbon EveChildProceduralContainer::UnRegisterComponents (cpp:327-337):
   * forwards to the selected object, through Carbon's BlueCastPtr<EveEntity>
   * (cpp:332); no display re-check.
   *
   * @implemented
   * @carbon
   */

  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      const entity = this.selectedObject && BeClasses.QueryThisInterface(this.selectedObject, EveEntity, this.selectedObject.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.UnRegister(registry);
    }
  }

  // Copies the caller's params into a fresh child-facing record (Carbon copies
  // EveChildUpdateParams by value, cpp:93/120). Allocated per call like
  // EveChildContainer's fan-out - selected children can nest further
  // containers, making a module scratch record unsafe.

  /**
   * Copies the caller's update params into a fresh child-facing record (Carbon
   * passes EveChildUpdateParams by value, cpp:93/120); allocated per call
   * because a selected child can itself nest further containers, making a shared
   * module scratch record unsafe.
   */
  static _DeriveChildParams(params)
  {
    const next = new EveChildUpdateParams();
    if (params)
    {
      next.spaceObjectParent = params.spaceObjectParent ?? null;
      next.childParent = params.childParent ?? null;
      next.boneCount = params.boneCount ?? 0;
      next.bones = params.bones ?? null;
      next.ownerMaxSpeed = Number(params.ownerMaxSpeed) || 0;
      next.activationStrength = Number(params.activationStrength ?? 1);
      next.controllerUpdateFrequency = Number(params.controllerUpdateFrequency ?? 0.5);
      next.isVisible = params.isVisible !== false;
      if (params.localToWorldTransform?.length === 16)
      {
        mat4.copy(next.localToWorldTransform, params.localToWorldTransform);
      }
      if (params.worldVelocity)
      {
        vec3.copy(next.worldVelocity, params.worldVelocity);
      }
    }
    return next;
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
   * Collects the referenced child's debug options. Adds the procedural-volume option.
   *
   * Carbon: EveChildProceduralContainer::GetDebugOptions (trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/EveChildProceduralContainer.cpp:351-358).
   *
   * @adapted BeClasses.DynamicCast supplies the native dynamic_cast; options use the existing JavaScript Set.
   * @param {Set<string>} options Caller-owned debug options.
   * @returns {void}
   * @carbon
   */
  GetDebugOptions(options)
  {
    const renderable = BeClasses.DynamicCast(this.selectedObject, ITr2DebugRenderable);
    if (renderable) renderable.GetDebugOptions(options);
    options.add("ProceduralVolumes");
  }

  /**
   * Draws the referenced child's debug information while this container is displayed. Draws enabled selection volumes afterwards.
   *
   * Carbon: EveChildProceduralContainer::RenderDebugInfo (trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/EveChildProceduralContainer.cpp:360-384).
   *
   * @adapted BeClasses.DynamicCast supplies Carbon's dynamic_cast.
   * @param {ITr2DebugRenderer2} renderer Debug renderer.
   * @returns {void}
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (!this.display) return;
    const renderable = BeClasses.DynamicCast(this.selectedObject, ITr2DebugRenderable);
    if (renderable) renderable.RenderDebugInfo(renderer);
    if (renderer.HasOption(this, "ProceduralVolumes") && this.selectionMethod)
    {
      for (const volume of this.selectionMethod.GetDebugVolumes())
      {
        volume.RenderDebugInfo(renderer, this.worldTransform);
      }
    }
  }

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveChildProceduralContainer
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
   * the SRT values when useSRT is set. EveChildProceduralContainer inherits it unchanged.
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
   * sets up. EveChildProceduralContainer inherits it unchanged.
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
   * sets up. EveChildProceduralContainer inherits it unchanged.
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
   * parent's for this frame. EveChildProceduralContainer inherits it unchanged.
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

// EveChildProceduralContainer_Blue.cpp: native exposure; unported contracts: IShaderConfigurer.
