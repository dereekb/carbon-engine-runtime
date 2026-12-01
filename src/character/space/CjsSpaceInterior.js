import { BlueList, IListNotify } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import * as CcpLog from "../../global/logging/ccpLog.js";
import { EveEntity } from "../../trinity/eve/EveEntity.js";
import { IEveSpaceObject2 } from "../../trinity/eve/IEveSpaceObject2.js";
import { EveSpaceObject2 } from "../../trinity/eve/spaceObject/EveSpaceObject2.js";
import { ITr2ShLightingReceiver } from "../../trinity/core/lighting/ITr2ShLightingReceiver.js";
import { Tr2VariableStore } from "../../trinity/core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../../trinity/generated/trinityCore/enums.js";
import { ITr2InteriorDynamic } from "../trinity/interior/ITr2InteriorDynamic.js";
import { Tr2InteriorCell } from "../incarna/interior/Tr2InteriorCell.js";

/**
 * @typedef {import("../avatar/CjsAvatar.js").CjsAvatar} CjsAvatar
 */

/**
 * Characters and Incarna cells in a space scene: an `IEveSpaceObject2` that sits in `EveSpaceScene.objects` and holds
 * dynamics and cells as `Tr2InteriorScene` holds them. Its dynamics are avatars (`CjsAvatar`): it calls their
 * `SetSpaceObjectParent` and `AdvanceFrame`, which no other `ITr2InteriorDynamic` has. It updates them in the interior
 * scene's order, culls them against the space scene's frustum, and hands the visible statics and dynamics to the scene
 * as its renderables, so their batches join the space scene's own lists. It sits at the origin: its local-to-world transform is the
 * identity, and its members are placed in space coordinates.
 *
 * It receives SH lighting as a space object does and hands it to the avatars it holds (`GetParentData`), which draw
 * with the space per-object data while it holds them (`CjsAvatar.GetPerObjectData`). Per-interior shader inputs reach
 * its members' effects through its variable store, which holds `CharacterSpaceSceneData` and is the parent of each held
 * avatar's and cell's store. Each list's members are set up as they join and torn down as they leave
 * (`OnListModified`). Everything else is `IEveSpaceObject2`'s default.
 *
 * It is an `EveEntity`, as `EveSwarm` is, so the scene registers it, and it registers the avatars it holds, which cast
 * into the sun cascades (`CjsAvatar.RegisterComponents`): all of them as it joins a registry, and each one that joins or
 * leaves it while it is in one (EveSwarm.cpp:923, :962, :1000-1030). It picks each avatar's model in its update
 * (`UpdateSyncronous`), so a pick, which runs only its visibility, changes none.
 *
 * Ours: Carbon has no interior in space; registered in non-carbon-extensions (`CjsSpaceInterior`), plan item 6.5.
 *
 * Modelled on: EveTransform (trinity/trinity/Eve/EveTransform.h:33-42)
 * Modelled on: Tr2InteriorScene (trinity/trinity/Interior/Tr2InteriorScene.h:45-53)
 * Modelled on: EveChildCloud2 (trinity/trinity/Eve/SpaceObject/Children/EveChildCloud2.cpp:107-174)
 * Modelled on: EveSwarm (trinity/trinity/Eve/SpaceObject/EveSwarm.h:118-119)
 */
@meta.define({
  name: "CjsSpaceInterior",
  inherit: [ IEveSpaceObject2, ITr2ShLightingReceiver, IListNotify, EveEntity ],
  interfaces: [ IEveSpaceObject2, ITr2ShLightingReceiver, IListNotify, EveEntity ],
  members: [
    [ meta.ATTR, "dynamics", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "cells", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "variableStore", meta.READ ],
    [ meta.ATTR, "characterSpaceSceneData", meta.READWRITE | meta.PERSIST ],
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

  /**
   * The avatars it holds, as `Tr2InteriorScene.dynamics` holds its dynamics (Tr2InteriorScene_Blue.cpp:337).
   * @type {BlueList<CjsAvatar>}
   */
  @type.list("ITr2InteriorDynamic")
  dynamics = new BlueList(ITr2InteriorDynamic);

  /** The Incarna cells it holds, each a room of statics, as `Tr2InteriorScene.cells`. */
  @type.list("Tr2InteriorCell")
  cells = new BlueList(Tr2InteriorCell, { className: "Tr2InteriorCell" });

  /**
   * Its own store, parented to the global store as `EveChildCloud2` makes one (EveChildCloud2.cpp:107-109): the parent
   * of each held avatar's and cell's store, so their effects find what it registers before the global store.
   */
  @type.object.ref("Tr2VariableStore")
  variableStore = null;

  /**
   * What it registers in its store as `CharacterSpaceSceneData` each update: x the cull direction (1, or -1 where the
   * view is mirrored), y unused, z the sun scale. The default is the shaders' (`custom/character/CharacterSpaceSceneData.fxh`).
   */
  @type.vec4
  characterSpaceSceneData = vec4.fromValues(1, 1, 1, 0);

  /**
   * Its SH lighting coefficients, seven packed vec4s, which the scene's manager writes (`UpdateShLighting`) and it hands
   * to its avatars (`GetParentData`); `EveSpaceObject2`'s `m_psData.shLightingCoefficients`.
   */
  _shLightingCoefficients = new Float32Array(7 * 4); // alloc: retained coefficients, handed out by reference

  /** The statics and dynamics `UpdateVisibility` found in the frustum, which `GetRenderables__Impostors` hands out. */
  _visibleObjects = [];

  /**
   * Hears its dynamics and cells lists, as `Tr2InteriorScene` hears its dynamics (Tr2InteriorScene.cpp:225-281), and
   * makes its store with `CharacterSpaceSceneData` registered, as `Tr2IntSkinnedObject` makes and fills its own
   * (Tr2IntSkinnedObject.cpp:33-38).
   */
  constructor()
  {
    super();
    this.dynamics.SetNotify(this);
    this.cells.SetNotify(this);
    this.variableStore = new Tr2VariableStore();
    this.variableStore.RegisterVariableInternal("CharacterSpaceSceneData", TriVariableContentType.TRIVARIABLE_FLOAT4, this.characterSpaceSceneData);
  }

  /**
   * Adds an avatar once. Modelled on: Tr2InteriorScene::AddDynamic (Tr2InteriorScene.cpp:995-1015). The list's event
   * sets it up (`OnListModified`).
   *
   * @adapted there is no physics scene in space, so the avatar is not added to one (`AddToScene`) and there is no
   *   pending-load list.
   * @param {CjsAvatar|null} dynamic The avatar to add.
   * @returns {void}
   */
  AddDynamic(dynamic)
  {
    if (!dynamic)
    {
      CcpLog.CCP_LOGERR("Attempt to add NULL dynamic to space interior!");
      return;
    }

    if (this.dynamics.FindKey(dynamic) !== -1) return;

    this.dynamics.Insert(-1, dynamic);
  }

  /**
   * Removes an avatar it holds. Modelled on: Tr2InteriorScene::RemoveDynamic (Tr2InteriorScene.cpp:1026-1046). The
   * list's event tears it down (`OnListModified`).
   *
   * @adapted there is no physics scene in space, so the avatar leaves none (`RemoveFromScene`) and there is no
   *   pending-load list.
   * @param {CjsAvatar|null} dynamic The avatar to remove.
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
   * Sets up each member that joins `dynamics` or `cells` and tears down each that leaves, one at a time (INSERTED,
   * REMOVED) or the whole list (LOADFINISHED after a read, UNLOADSTART before a clear), and skips events sent while
   * loading: as `Tr2InteriorScene::OnListModified` adds and removes its dynamics (Tr2InteriorScene.cpp:225-281), the
   * Incarna cell its statics (Interior/Tr2InteriorCell.cpp:141-177 at trinity 24d033fa~1), and
   * `EveChildCloud2::OnListModified` handles UNLOADSTART (EveChildCloud2.cpp:124-145). An avatar takes its holder and
   * joins its registry (`_addDynamic`), or leaves both (`_removeDynamic`); a cell's store takes its parent
   * (`_setCellParentStore`).
   *
   * @param {number} event The BLUELISTEVENT.
   * @param {number} _key Unused.
   * @param {number} _key2 Unused.
   * @param {CjsAvatar|Tr2InteriorCell|null} value The inserted or removed member.
   * @param {object|null} list The list that changed.
   * @returns {void}
   */
  OnListModified(event, _key, _key2, value, list)
  {
    if ((event & BLUELISTEVENT.BELIST_LOADING) !== 0) return;

    const masked = event & BLUELISTEVENT.BELIST_EVENTMASK;
    if (list === this.dynamics)
    {
      const dynamics = this.dynamics;
      if (masked === BLUELISTEVENT.BELIST_INSERTED) CjsSpaceInterior._addDynamic(this, value);
      else if (masked === BLUELISTEVENT.BELIST_REMOVED) CjsSpaceInterior._removeDynamic(this, value);
      else if (masked === BLUELISTEVENT.BELIST_LOADFINISHED)
      {
        for (let i = 0; i < dynamics.length; i++) CjsSpaceInterior._addDynamic(this, dynamics[i]);
      }
      else if (masked === BLUELISTEVENT.BELIST_UNLOADSTART)
      {
        for (let i = 0; i < dynamics.length; i++) CjsSpaceInterior._removeDynamic(this, dynamics[i]);
      }
    }
    else if (list === this.cells)
    {
      const cells = this.cells, store = this.variableStore, global = Tr2VariableStore.globalStore();
      if (masked === BLUELISTEVENT.BELIST_INSERTED) CjsSpaceInterior._setCellParentStore(value, store);
      else if (masked === BLUELISTEVENT.BELIST_REMOVED) CjsSpaceInterior._setCellParentStore(value, global);
      else if (masked === BLUELISTEVENT.BELIST_LOADFINISHED)
      {
        for (let i = 0; i < cells.length; i++) CjsSpaceInterior._setCellParentStore(cells[i], store);
      }
      else if (masked === BLUELISTEVENT.BELIST_UNLOADSTART)
      {
        for (let i = 0; i < cells.length; i++) CjsSpaceInterior._setCellParentStore(cells[i], global);
      }
    }
  }

  /**
   * Updates the cells and dynamics in the Incarna `Tr2InteriorScene::Update`'s order (Interior/Tr2InteriorScene.cpp:
   * 309-442 at trinity 24d033fa~1): each cell's box (:357-364), each cell's statics and maps (:393-400), every
   * dynamic's pre-physics update (:402-410), then every dynamic's post-physics update (:418-427), with no physics scene
   * as `Tr2SkinnedObject::SetLOD` passes none (Tr2SkinnedObject.cpp:804). The time is the update context's, as
   * `EveTransform::UpdateAsyncronous` takes it (EveTransform.cpp:118).
   *
   * First each dynamic's frame advances (`CjsAvatar.AdvanceFrame`), as a space object advances its bone ring offsets
   * at the start of its update (EveSpaceObject2.cpp:627), and `CharacterSpaceSceneData` is registered again from its
   * member, as `Tr2IntSkinnedObject::PostPhysicsUpdate` registers its store's values each update
   * (Tr2IntSkinnedObject.cpp:78-81).
   *
   * Last, each dynamic picks its model against the update context's frustum, the frame's view, as
   * `Tr2InteriorScene::VisibilityQuery` asks each dynamic for the frame (Tr2InteriorScene.cpp:521-548).
   *
   * @adapted each dynamic's model is picked here, not in the visibility, as a space pick runs every object's visibility with its own frustum (EveSpaceScene.cpp:3811-3834) and Carbon's interior picks no model for a pick; so a paused scene (`update` false) holds edits, and they still commit when rendering is off (ours, extensions register: `CjsSpaceInterior`)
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

    for (let i = 0; i < dynamics.length; i++) dynamics[i].AdvanceFrame();
    this.variableStore.RegisterVariableInternal("CharacterSpaceSceneData", TriVariableContentType.TRIVARIABLE_FLOAT4, this.characterSpaceSceneData);

    for (let i = 0; i < cells.length; i++) cells[i].UpdateBoundingBox();
    for (let i = 0; i < cells.length; i++) cells[i].Update(simTime);

    for (let i = 0; i < dynamics.length; i++) dynamics[i].PrePhysicsUpdate(simTime);
    for (let i = 0; i < dynamics.length; i++) dynamics[i].PostPhysicsUpdate(simTime, null);

    const frustum = updateContext.GetFrustum();
    for (let i = 0; i < dynamics.length; i++) dynamics[i].SetLOD(frustum);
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
   * Keeps what is in the frustum: each cell's statics, then each dynamic, as `Tr2InteriorScene::ResolveVisibility`
   * does (Tr2InteriorScene.cpp:555-581; the statics first at trinity 24d033fa~1, Interior/Tr2InteriorScene.cpp:
   * 576-626). The frustum is the update context's, as `EveTransform::UpdateVisibility` takes it
   * (EveTransform.cpp:302-368): the frame's view, or a pick's (EveSpaceScene.cpp:3811-3834). The dynamics' models are
   * picked in the update (`UpdateSyncronous`).
   *
   * @adapted the space scene's frustum, where the interior scene derives one from the renderer's view and projection, as the interior is drawn and picked by the space scene
   * @param {object} updateContext The frame's or a pick's EveUpdateContext.
   * @param {mat4} _parentTransform The parent's world transform; unused, as the interior sits at the origin.
   * @returns {void}
   */
  UpdateVisibility(updateContext, _parentTransform)
  {
    const frustum = updateContext.GetFrustum();
    const cells = this.cells, dynamics = this.dynamics, visible = this._visibleObjects;
    const mat4_0 = CjsSpaceInterior.scratch.mat4_0;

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
   * Samples the scene's SH lighting for its members at the centre of their bounding sphere, as
   * `EveSpaceObject2::UpdateShLighting` samples at its position (EveSpaceObject2.cpp:1394-1404), skipping sources
   * smaller than the same fraction of its radius (`secondaryLightingRadiusCutoffFactor`). With no member it has no
   * sphere and keeps no lighting.
   *
   * @adapted samples at its members' sphere centre and cuts off by that sphere's radius, where Carbon uses its
   *   `m_worldPosition` and `m_boundingSphereRadius`, as the interior sits at the origin with no bounds of its own; full
   *   intensity, as there is no pixel-diameter estimate to fade it by, the avatars having no LOD.
   * @param {import("../../trinity/core/lighting/Tr2ShLightingManager.js").Tr2ShLightingManager} manager The scene's manager.
   * @param {object} _updateContext The frame's EveUpdateContext; unused, as nothing fades.
   * @returns {void}
   */
  UpdateShLighting(manager, _updateContext)
  {
    const scratch = CjsSpaceInterior.scratch, vec4_0 = scratch.vec4_0, vec3_0 = scratch.vec3_0;
    const coefficients = this._shLightingCoefficients;

    coefficients.fill(0);
    if (!this.GetBoundingSphere(vec4_0)) return;

    vec3.set(vec3_0, vec4_0[0], vec4_0[1], vec4_0[2]);
    manager.GetLighting(vec3_0, 1, vec4_0[3] * EveSpaceObject2.secondaryLightingRadiusCutoffFactor, coefficients);
  }

  /**
   * Drops its SH lighting, as `EveSpaceObject2::ClearShLighting` does (EveSpaceObject2.cpp:1406-1409).
   *
   * @returns {void}
   */
  ClearShLighting()
  {
    this._shLightingCoefficients.fill(0);
  }

  /**
   * Fills what it hands its avatars, as `EveSpaceObject2::GetParentData` does (EveSpaceObject2.cpp:1859-1873): the
   * record cleared, then its transform (the identity) and its SH lighting, handed by reference.
   *
   * @param {import("../../trinity/eve/spaceObject/IEveSpaceObject2ParentData.js").IEveSpaceObject2ParentData} out The record, refreshed in place.
   * @returns {import("../../trinity/eve/spaceObject/IEveSpaceObject2ParentData.js").IEveSpaceObject2ParentData} out
   */
  GetParentData(out)
  {
    this.GetLocalToWorldTransform(out.transform);
    out.killCount = 0;
    vec4.set(out.shipData, 0, 0, 0, 0);
    vec3.set(out.clipSphereCenter, 0, 0, 0);
    out.clipRadiusSq = 0;
    out.clipRadius2Sq = 0;
    out.clipFactor = 0;
    out.clipFactor2 = 0;
    out.shLighting = this._shLightingCoefficients;
    vec4.set(out.customData, 0, 0, 0, 0);
    return out;
  }

  /**
   * Registers each avatar it holds, as `EveSwarm::RegisterComponents` registers its renderables
   * (EveSwarm.cpp:1000-1017).
   *
   * @adapted no `EveShip2::RegisterComponents` and no `UnRegisterAllComponents( this )`, as the interior is no ship and registers no component of its own
   * @returns {void}
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      const dynamics = this.dynamics;
      for (let i = 0; i < dynamics.length; i++) dynamics[i].Register(registry);
    }
  }

  /**
   * Unregisters each avatar it holds, as `EveSwarm::UnRegisterComponents` unregisters its renderables
   * (EveSwarm.cpp:1019-1030).
   *
   * @adapted no `EveShip2::UnRegisterComponents`, as the interior is no ship
   * @returns {void}
   */
  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      const dynamics = this.dynamics;
      for (let i = 0; i < dynamics.length; i++) dynamics[i].UnRegister(registry);
    }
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
    vec4_0: vec4.create(),
    mat4_0: mat4.create(),
    vec3_0: vec3.create(),
    vec3_1: vec3.create(),
    vec3_2: vec3.create(),
    vec3_3: vec3.create(),
    vec3_4: vec3.create(),
    vec3_5: vec3.create()
  };

  /**
   * Hands an avatar its holder: its store's parent becomes the holder's store, it is told its holder
   * (`CjsAvatar.SetSpaceObjectParent`), and it joins the holder's registry while the holder is in one, as
   * `EveSwarm::AddSwarmer` initializes a renderable with its owner, then registers it (EveSwarm.cpp:914-924).
   *
   * @param {CjsSpaceInterior} interior The holder.
   * @param {CjsAvatar} dynamic The avatar.
   * @returns {void}
   */
  static _addDynamic(interior, dynamic)
  {
    dynamic.variableStore.SetParentVariableStore(interior.variableStore);
    dynamic.SetSpaceObjectParent(interior);
    const registry = interior.GetComponentRegistry();
    if (registry) dynamic.Register(registry);
  }

  /**
   * Takes an avatar's holder away: its store's parent is the global store again, it is told it has none, and it leaves
   * the holder's registry while the holder is in one, as `EveSwarm::RemoveSwarmer` clears a renderable's owner, then
   * unregisters it (EveSwarm.cpp:957-963).
   *
   * @param {CjsSpaceInterior} interior The holder.
   * @param {CjsAvatar} dynamic The avatar.
   * @returns {void}
   */
  static _removeDynamic(interior, dynamic)
  {
    dynamic.variableStore.SetParentVariableStore(Tr2VariableStore.globalStore());
    dynamic.SetSpaceObjectParent(null);
    const registry = interior.GetComponentRegistry();
    if (registry) dynamic.UnRegister(registry);
  }

  /**
   * Gives a cell's store its parent, then binds its statics' effects again so they find what the chain now holds, as a
   * cell binds a static that joins it (`Tr2InteriorStatic.BindLowLevelShaders`).
   *
   * @param {Tr2InteriorCell} cell The cell.
   * @param {Tr2VariableStore} store The interior's store, or the global store as it leaves.
   * @returns {void}
   */
  static _setCellParentStore(cell, store)
  {
    cell.variableStore.SetParentVariableStore(store);
    const statics = cell.statics;
    for (let i = 0; i < statics.length; i++) statics[i].BindLowLevelShaders();
  }
}

