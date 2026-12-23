import { BlueList, IListNotify } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import * as CcpLog from "../../global/logging/ccpLog.js";
import { EveEntity } from "../../trinity/eve/EveEntity.js";
import { IEveSpaceObject2 } from "../../trinity/eve/IEveSpaceObject2.js";
import { ITr2InteriorDynamic } from "../trinity/interior/ITr2InteriorDynamic.js";
import { CjsSpaceInteriorCell } from "./CjsSpaceInteriorCell.js";
import { CjsSpaceInteriorDynamic } from "./CjsSpaceInteriorDynamic.js";

/**
 * Characters and Incarna cells in a space scene: an `IEveSpaceObject2` that sits in `EveSpaceScene.objects` and holds
 * dynamics (avatars) and cells as `Tr2InteriorScene` holds them. It updates them in the interior scene's order, culls
 * them against the space scene's frustum, and hands the visible statics and dynamics to the scene as its renderables,
 * so their batches join the space scene's own lists. It sits at the origin: its local-to-world transform is the
 * identity, and its members are placed in space coordinates.
 *
 * Its dynamics are avatars (`Tr2IntSkinnedObject`). For each it keeps a `CjsSpaceInteriorDynamic`, set up as the avatar
 * joins the list and torn down as it leaves (`OnListModified`), which gives the avatar its space per-object data, last
 * frame's joints and this interior's SH lighting (`GetShLighting`) in it, and casts its shadow into the sun cascades.
 * It is an `EveEntity`, as `EveSwarm` is, so the scene registers it, and it registers those casters.
 *
 * It is no `ITr2ShLightingReceiver`: whoever lights it writes its coefficients. Its cells' statics draw with their
 * interior per-object data. Everything else is `IEveSpaceObject2`'s default.
 *
 * Ours: Carbon has no interior in space.
 *
 * Modelled on: EveTransform (trinity/trinity/Eve/EveTransform.h:33-42)
 * Modelled on: Tr2InteriorScene (trinity/trinity/Interior/Tr2InteriorScene.h:45-53)
 * Modelled on: EveSwarm (trinity/trinity/Eve/SpaceObject/EveSwarm.h:118-119)
 */
@meta.define({
  name: "CjsSpaceInterior",
  inherit: [ IEveSpaceObject2, IListNotify, EveEntity ],
  interfaces: [ IEveSpaceObject2, IListNotify, EveEntity ],
  members: [
    [ meta.ATTR, "dynamics", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "cells", meta.READWRITE | meta.PERSIST ],
    [ meta.METHOD, "AddDynamic", meta.WRAP ],
    [ meta.METHOD, "RemoveDynamic", meta.WRAP ]
  ]
})
export class CjsSpaceInterior extends IEveSpaceObject2
{
  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41)

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /** The dynamic objects (avatars) it holds, as `Tr2InteriorScene.dynamics` (Tr2InteriorScene_Blue.cpp:337). */
  @type.list("ITr2InteriorDynamic")
  dynamics = new BlueList();

  /** The cells it holds, as `Tr2InteriorScene.cells`; placeholders until our own cell class exists. */
  @type.list("CjsSpaceInteriorCell")
  cells = new BlueList();

  /** The statics and dynamics `UpdateVisibility` found in the frustum, which `GetRenderables__Impostors` hands out. */
  _visibleObjects = [];

  /**
   * What it keeps for each of its dynamics (`CjsSpaceInteriorDynamic`), by dynamic.
   * @type {Map<object, CjsSpaceInteriorDynamic>}
   */
  _dynamicHosts = new Map();

  /** Its SH lighting coefficients, seven packed vec4s, as `EveSpaceObject2`'s `m_psData.shLightingCoefficients`. */
  _shLightingCoefficients = new Float32Array(7 * 4); // alloc: retained coefficients, handed out by reference

  /** Hears its dynamics list, as `Tr2InteriorScene` hears its own (Tr2InteriorScene.cpp:225-281). */
  constructor()
  {
    super();
    this.dynamics.SetNotify(this);
  }

  /**
   * Adds a dynamic once. Modelled on: Tr2InteriorScene::AddDynamic (Tr2InteriorScene.cpp:995-1015).
   *
   * @adapted there is no physics scene in space, so the dynamic is not added to one (`AddToScene`) and there is no
   *   pending-load list.
   * @param {ITr2InteriorDynamic|null} dynamic The dynamic to add.
   * @returns {void}
   */
  AddDynamic(dynamic)
  {
    if (!dynamic)
    {
      CcpLog.CCP_LOGERR("Attempt to add NULL dynamic to space interior!");
      return;
    }

    if (this.dynamics.FindKey(dynamic) === -1) this.dynamics.Insert(-1, dynamic);
  }

  /**
   * Removes a dynamic it holds. Modelled on: Tr2InteriorScene::RemoveDynamic (Tr2InteriorScene.cpp:1026-1046).
   *
   * @adapted there is no physics scene in space, so the dynamic leaves none (`RemoveFromScene`) and there is no
   *   pending-load list.
   * @param {ITr2InteriorDynamic|null} dynamic The dynamic to remove.
   * @returns {void}
   */
  RemoveDynamic(dynamic)
  {
    const index = this.dynamics.FindKey(dynamic);
    if (index === -1)
    {
      CcpLog.CCP_LOG("CjsSpaceInterior::RemoveDynamic() - interiorDynamic not found in the space interior!");
      return;
    }

    this.dynamics.Remove(index);
  }

  /**
   * Sets up each dynamic that joins `dynamics` and tears down each that leaves, one at a time (INSERTED, REMOVED) or the
   * whole list (LOADFINISHED after a read, UNLOADSTART before a clear), and skips events sent while loading, as
   * `Tr2InteriorScene::OnListModified` adds and removes its dynamics (Tr2InteriorScene.cpp:225-281) and
   * `EveChildCloud2::OnListModified` handles UNLOADSTART (EveChildCloud2.cpp:124-145).
   *
   * @param {number} event The BLUELISTEVENT.
   * @param {number} _key Unused.
   * @param {number} _key2 Unused.
   * @param {object|null} value The inserted or removed dynamic.
   * @param {object|null} list The list that changed.
   * @returns {void}
   */
  OnListModified(event, _key, _key2, value, list)
  {
    if ((event & BLUELISTEVENT.BELIST_LOADING) !== 0 || list !== this.dynamics) return;

    const masked = event & BLUELISTEVENT.BELIST_EVENTMASK, dynamics = this.dynamics;
    if (masked === BLUELISTEVENT.BELIST_INSERTED) CjsSpaceInterior._addHost(this, value);
    else if (masked === BLUELISTEVENT.BELIST_REMOVED) CjsSpaceInterior._removeHost(this, value);
    else if (masked === BLUELISTEVENT.BELIST_LOADFINISHED)
    {
      for (let i = 0; i < dynamics.length; i++) CjsSpaceInterior._addHost(this, dynamics[i]);
    }
    else if (masked === BLUELISTEVENT.BELIST_UNLOADSTART)
    {
      for (let i = 0; i < dynamics.length; i++) CjsSpaceInterior._removeHost(this, dynamics[i]);
    }
  }

  /**
   * Updates the cells and dynamics in the Incarna `Tr2InteriorScene::Update`'s order (Interior/Tr2InteriorScene.cpp:
   * 309-442 at trinity 24d033fa~1): each cell's box (:357-364), each cell's statics and maps (:393-400), every
   * dynamic's pre-physics update (:402-410), then every dynamic's post-physics update (:418-427), with no physics scene
   * as `Tr2SkinnedObject::SetLOD` passes none (Tr2SkinnedObject.cpp:804). The time is the update context's, as
   * `EveTransform::UpdateAsyncronous` takes it (EveTransform.cpp:118).
   *
   * First each dynamic's frame advances (`CjsSpaceInteriorDynamic.AdvanceFrame`), as a space object advances its bone
   * ring offsets at the start of its update (EveSpaceObject2.cpp:627).
   *
   * @adapted writes none of the interior scene's globals (sun, ambient, eye position), as the space scene owns the
   *   frame; there are no curve sets, lights, pending loads or cell membership tests, and no once-per-time guard
   *   (Tr2InteriorScene.cpp:405-409), as the space scene updates each object once a frame.
   * @param {object} updateContext The frame's EveUpdateContext.
   * @returns {void}
   */
  UpdateSyncronous(updateContext)
  {
    const simTime = updateContext.GetTime();
    const cells = this.cells, dynamics = this.dynamics;

    for (const host of this._dynamicHosts.values()) host.AdvanceFrame();

    for (let i = 0; i < cells.length; i++) cells[i].UpdateBoundingBox();
    for (let i = 0; i < cells.length; i++) cells[i].Update(simTime);

    for (let i = 0; i < dynamics.length; i++) dynamics[i].PrePhysicsUpdate(simTime);
    for (let i = 0; i < dynamics.length; i++) dynamics[i].PostPhysicsUpdate(simTime, null);
  }

  /**
   * Does nothing: all of its update is synchronous.
   *
   * @param {object} _updateContext The frame's EveUpdateContext.
   * @returns {void}
   */
  UpdateAsyncronous(_updateContext)
  {
  }

  /**
   * Picks each dynamic's model for the frame, then keeps what is in the frustum: each cell's statics, then each
   * dynamic, as `Tr2InteriorScene::VisibilityQuery` and `ResolveVisibility` do (Tr2InteriorScene.cpp:507-581; the
   * statics first at trinity 24d033fa~1, Interior/Tr2InteriorScene.cpp:576-626). The frustum is the update context's,
   * as `EveTransform::UpdateVisibility` takes it (EveTransform.cpp:302-368).
   *
   * @adapted one frustum, the space scene's, serves the LOD choice and the test; the interior scene derives each from
   *   the renderer's view and projection.
   * @param {object} updateContext The frame's EveUpdateContext.
   * @param {mat4} _parentTransform The parent's world transform; unused, as the interior sits at the origin.
   * @returns {void}
   */
  UpdateVisibility(updateContext, _parentTransform)
  {
    const frustum = updateContext.GetFrustum();
    const cells = this.cells, dynamics = this.dynamics, visible = this._visibleObjects;
    const mat4_0 = CjsSpaceInterior.scratch.mat4_0;

    for (let i = 0; i < dynamics.length; i++) dynamics[i].SetLOD(frustum);

    visible.length = 0;
    for (let i = 0; i < cells.length; i++)
    {
      const statics = cells[i].statics;
      for (let j = 0; j < statics.length; j++)
      {
        if (statics[j].IsInFrustum(frustum, mat4_0)) visible.push(statics[j]);
      }
    }
    for (let i = 0; i < dynamics.length; i++)
    {
      if (dynamics[i].IsInFrustum(frustum, mat4_0)) visible.push(dynamics[i]);
    }
  }

  /**
   * Appends the statics and dynamics `UpdateVisibility` kept, as `EveTransform::GetRenderables` pushes what it draws
   * (EveTransform.cpp:272-300).
   *
   * @param {Array} out Collected renderables.
   * @param {object|null} _impostors The impostor manager; unused, as nothing here is impostored.
   * @returns {Array} out
   */
  GetRenderables__Impostors(out, _impostors)
  {
    const visible = this._visibleObjects;
    for (let i = 0; i < visible.length; i++) out.push(visible[i]);
    return out;
  }

  /**
   * Writes the union of its members' world boxes: each cell's box (the union of its statics', in world space as a
   * cell has no transform) and each dynamic's world box. Local and world space are the same, the transform being
   * the identity. Modelled on: EveTransform::GetLocalBoundingBox (EveTransform.cpp:375-383).
   *
   * @param {vec3} min Receives the minimum corner.
   * @param {vec3} max Receives the maximum corner.
   * @returns {boolean} Whether any member has a box.
   */
  GetLocalBoundingBox(min, max)
  {
    const scratch = CjsSpaceInterior.scratch;
    const vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1, vec3_2 = scratch.vec3_2, vec3_3 = scratch.vec3_3;
    const cells = this.cells, dynamics = this.dynamics;
    let valid = false;

    vec3.set(vec3_2, Infinity, Infinity, Infinity);
    vec3.set(vec3_3, -Infinity, -Infinity, -Infinity);
    for (let i = 0; i < cells.length; i++)
    {
      if (!cells[i].GetBoundingBox(vec3_0, vec3_1)) continue;
      vec3.min(vec3_2, vec3_2, vec3_0);
      vec3.max(vec3_3, vec3_3, vec3_1);
      valid = true;
    }
    for (let i = 0; i < dynamics.length; i++)
    {
      if (!dynamics[i].GetWorldBoundingBox(vec3_0, vec3_1)) continue;
      vec3.min(vec3_2, vec3_2, vec3_0);
      vec3.max(vec3_3, vec3_3, vec3_1);
      valid = true;
    }

    if (!valid) return false;
    vec3.copy(min, vec3_2);
    vec3.copy(max, vec3_3);
    return true;
  }

  /**
   * Writes the sphere around its members' box, as `EveTransform::GetBoundingSphere` makes one from its box
   * (EveTransform.cpp:402-433, `BoundingSphereFromBox`, Utilities/BoundingSphere.cpp:182-197); the query changes
   * nothing, as every member is in the box.
   *
   * @param {vec4} sphere Receives centre xyz and radius w.
   * @param {number} [_query] A BoundingSphereQuery.
   * @returns {boolean} Whether any member has a box.
   */
  GetBoundingSphere(sphere, _query)
  {
    const scratch = CjsSpaceInterior.scratch, vec3_4 = scratch.vec3_4, vec3_5 = scratch.vec3_5;
    if (!this.GetLocalBoundingBox(vec3_4, vec3_5)) return false;
    sph3.fromBounds(sphere, vec3_4, vec3_5);
    return true;
  }

  /**
   * Writes the model centre: the centre of its members' box, or the origin when no member has one. Modelled on:
   * EveEffectRoot2::UpdateModelCenterWorldPosition (EveEffectRoot2.cpp:403-412), its bounds' centre.
   *
   * @adapted nothing is updated: the interior has no ball or curves to move it.
   * @param {vec3} position Receives the position.
   * @param {number} _time Blue time in ticks.
   * @returns {void}
   */
  UpdateModelCenterWorldPosition(position, _time)
  {
    this.GetModelCenterWorldPosition(position);
  }

  /**
   * Writes the model centre: the centre of its members' box, or the origin, the identity transform's translation,
   * when no member has one. Modelled on: EveEffectRoot2::GetModelCenterWorldPosition
   * (EveEffectRoot2.cpp:414-418), its bounds' centre.
   *
   * @param {vec3} position Receives the position.
   * @returns {void}
   */
  GetModelCenterWorldPosition(position)
  {
    const scratch = CjsSpaceInterior.scratch, vec3_4 = scratch.vec3_4, vec3_5 = scratch.vec3_5;
    if (!this.GetLocalBoundingBox(vec3_4, vec3_5))
    {
      vec3.set(position, 0, 0, 0);
      return;
    }
    vec3.add(vec3_4, vec3_4, vec3_5);
    vec3.scale(position, vec3_4, 0.5);
  }

  /**
   * Writes the identity: the interior sits at the origin. Modelled on: EveTransform::GetLocalToWorldTransform
   * (EveTransform.h:65-68).
   *
   * @param {mat4} transform Receives the matrix.
   * @returns {void}
   */
  GetLocalToWorldTransform(transform)
  {
    mat4.identity(transform);
  }

  /**
   * Its SH lighting coefficients, seven packed vec4s its avatars draw with, by reference: whoever lights the interior
   * writes them.
   *
   * @returns {Float32Array}
   */
  GetShLighting()
  {
    return this._shLightingCoefficients;
  }

  /**
   * Registers its dynamics' casters, as `EveSwarm::RegisterComponents` registers its renderables (EveSwarm.cpp:1000-1017).
   *
   * @adapted no `EveShip2::RegisterComponents` and no `UnRegisterAllComponents( this )`, as the interior is no ship and registers no component of its own
   * @returns {void}
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry) for (const host of this._dynamicHosts.values()) host.Register(registry);
  }

  /**
   * Unregisters its dynamics' casters, as `EveSwarm::UnRegisterComponents` unregisters its renderables
   * (EveSwarm.cpp:1019-1030).
   *
   * @adapted no `EveShip2::UnRegisterComponents`, as the interior is no ship
   * @returns {void}
   */
  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry) for (const host of this._dynamicHosts.values()) host.UnRegister(registry);
  }

  /**
   * Whether this entity currently belongs to a component registry.
   *
   * @implemented
   * @returns {boolean} True while registered.
   * @delegates EveEntity#IsInRegistry
   */
  IsInRegistry()
  {
    return EveEntity.prototype.IsInRegistry.call(this);
  }

  /**
   * Joins a component registry, leaving the previous one first.
   *
   * @implemented
   * @param {object|null} registry The EveComponentRegistry to join.
   * @returns {void}
   * @delegates EveEntity#Register
   */
  Register(registry)
  {
    return EveEntity.prototype.Register.call(this, registry);
  }

  /**
   * Leaves the given registry when it is the one this entity is in.
   *
   * @implemented
   * @param {object|null} registry The EveComponentRegistry to leave.
   * @returns {void}
   * @delegates EveEntity#UnRegister
   */
  UnRegister(registry)
  {
    return EveEntity.prototype.UnRegister.call(this, registry);
  }

  /**
   * Asks the current registry to re-evaluate this entity's components.
   *
   * @implemented
   * @returns {void}
   * @delegates EveEntity#ReRegister
   */
  ReRegister()
  {
    return EveEntity.prototype.ReRegister.call(this);
  }

  /**
   * The registry this entity belongs to, or null.
   *
   * @implemented
   * @returns {object|null} The EveComponentRegistry.
   * @delegates EveEntity#GetComponentRegistry
   */
  GetComponentRegistry()
  {
    return EveEntity.prototype.GetComponentRegistry.call(this);
  }

  /**
   * The registry slot index recorded for a component bit.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {number|undefined} The slot index, or undefined.
   * @delegates EveEntity#GetComponentIndex
   */
  GetComponentIndex(componentBit)
  {
    return EveEntity.prototype.GetComponentIndex.call(this, componentBit);
  }

  /**
   * Records the slot index a registry assigned for a component bit.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @param {number} index The slot index.
   * @returns {void}
   * @delegates EveEntity#SetComponentState
   */
  SetComponentState(componentBit, index)
  {
    return EveEntity.prototype.SetComponentState.call(this, componentBit, index);
  }

  /**
   * Drops the recorded slot index for a component bit.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {void}
   * @delegates EveEntity#RemoveComponentState
   */
  RemoveComponentState(componentBit)
  {
    return EveEntity.prototype.RemoveComponentState.call(this, componentBit);
  }

  /** Scratch slots, written before they are read. */
  static scratch = {
    mat4_0: mat4.create(),
    vec3_0: vec3.create(),
    vec3_1: vec3.create(),
    vec3_2: vec3.create(),
    vec3_3: vec3.create(),
    vec3_4: vec3.create(),
    vec3_5: vec3.create()
  };

  /**
   * Makes a dynamic's host, which joins the interior's registry while the interior is in one, as `EveSwarm::AddSwarmer`
   * initializes a renderable with its owner, then registers it (EveSwarm.cpp:914-924).
   *
   * @param {CjsSpaceInterior} interior The interior.
   * @param {object} dynamic The dynamic.
   * @returns {void}
   */
  static _addHost(interior, dynamic)
  {
    if (interior._dynamicHosts.has(dynamic)) return;
    const host = new CjsSpaceInteriorDynamic();
    host.InitializeDynamic(interior, dynamic);
    interior._dynamicHosts.set(dynamic, host);
    const registry = interior.GetComponentRegistry();
    if (registry) host.Register(registry);
  }

  /**
   * Lets a dynamic's host go: it leaves the interior's registry, and the dynamic draws with its own data again, as
   * `EveSwarm::RemoveSwarmer` clears a renderable's owner and unregisters it (EveSwarm.cpp:957-963).
   *
   * @param {CjsSpaceInterior} interior The interior.
   * @param {object} dynamic The dynamic.
   * @returns {void}
   */
  static _removeHost(interior, dynamic)
  {
    const host = interior._dynamicHosts.get(dynamic);
    if (!host) return;
    const registry = interior.GetComponentRegistry();
    if (registry) host.UnRegister(registry);
    host.InitializeDynamic(null, null);
    interior._dynamicHosts.delete(dynamic);
  }
}
