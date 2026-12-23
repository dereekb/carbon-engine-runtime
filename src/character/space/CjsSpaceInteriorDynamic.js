import { meta } from "#schema";
import { mat4 } from "#math/mat4";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { TriBatchType } from "#consts/graphics";
import { Tr2Renderer } from "../../trinity/core/Tr2Renderer.js";
import { EveEntity } from "../../trinity/eve/EveEntity.js";
import { EveComponentType } from "../../trinity/eve/EntityComponents.js";
import { IEveShadowCaster } from "../../trinity/eve/IEveShadowCaster.js";
import { Tr2RenderReason } from "../../trinity/generated/trinityCore/enums.js";
import { CjsSpacePerObjectDataSkinned } from "./CjsSpacePerObjectDataSkinned.js";

/**
 * What a `CjsSpaceInterior` keeps for each dynamic it holds, so the avatar itself knows nothing of space:
 *
 * - The space per-object data the avatar draws with (`CjsSpacePerObjectDataSkinned`), as its draw host
 *   (`Tr2IntSkinnedObject.SetDrawHost`): this frame's palette and world transform, last frame's for the velocity
 *   output, and the interior's SH lighting. Its sort value among transparents is its distance from the camera.
 * - Its shadow in the sun cascades: an `EveEntity` and `IEveShadowCaster`, as a swarm's `EveSwarmRenderable` is
 *   (EveSwarm.h:19-24), which the interior registers in the scene's registry.
 *
 * The scene's renderable, and what a pick answers, stays the avatar.
 *
 * Ours: Carbon draws no interior object in a space scene.
 *
 * Modelled on: EveSwarmRenderable (trinity/trinity/Eve/SpaceObject/EveSwarm.h:20-95)
 * Modelled on: Tr2RingBufferOffsets (trinity/trinity/Tr2RingBuffer.h:60-104)
 */
@meta.define({
  name: "CjsSpaceInteriorDynamic",
  inherit: [ EveEntity, IEveShadowCaster ],
  interfaces: [ EveEntity, IEveShadowCaster ],
  members: []
})
export class CjsSpaceInteriorDynamic extends EveEntity
{
  /** The interior that holds the dynamic, whose SH lighting it draws with. */
  _interior = null;

  /** The dynamic (`Tr2IntSkinnedObject`). */
  _dynamic = null;

  /**
   * This frame's palette, copied at the frame's first fill: a rig binding rewrites its one palette in place
   * (`CjsCharacterRigBinding.GetPalette`), so a borrowed one would be this frame's by the next.
   */
  _currentPalette = new Float32Array(0); // alloc: retained palette copy, sized to the rig at its first fill

  /** Last frame's palette, swapped with `_currentPalette` as the frame advances. */
  _previousPalette = new Float32Array(0); // alloc: retained palette copy, sized to the rig at its first fill

  /** The palette `_currentPalette` was copied from: another one mid-frame is a new rig binding. */
  _source = null;

  /** This frame's world transform, taken with `_currentPalette`. */
  _currentTransform = mat4.create();

  /** Last frame's world transform, kept with `_previousPalette`. */
  _previousTransform = mat4.create();

  /** Whether this frame's palette and transform are taken. */
  _hasCurrent = false;

  /** Whether last frame took a palette and transform. */
  _hasPrevious = false;

  /**
   * Binds it to the interior and the dynamic, and makes it the dynamic's draw host; null for both lets the dynamic go,
   * as `EveSwarmRenderable::InitializeRenderable` takes its owner and mesh (EveSwarm.cpp:109-113).
   *
   * @param {import("./CjsSpaceInterior.js").CjsSpaceInterior|null} interior The interior.
   * @param {import("../trinity/interior/Tr2IntSkinnedObject.js").Tr2IntSkinnedObject|null} dynamic The dynamic.
   * @returns {void}
   */
  InitializeDynamic(interior, dynamic)
  {
    if (this._dynamic !== null) this._dynamic.SetDrawHost(null);
    this._interior = interior;
    this._dynamic = dynamic;
    this._source = null;
    this._hasCurrent = false;
    this._hasPrevious = false;
    if (dynamic !== null) dynamic.SetDrawHost(this);
  }

  /**
   * The dynamic it draws, or null.
   *
   * @returns {import("../trinity/interior/Tr2IntSkinnedObject.js").Tr2IntSkinnedObject|null}
   */
  GetDynamic()
  {
    return this._dynamic;
  }

  /**
   * Makes this frame's palette and world transform last frame's; the next fill takes this frame's.
   * `CjsSpaceInterior.UpdateSyncronous` calls it once a frame, before its dynamics update.
   *
   * Modelled on: Tr2RingBufferOffsets::AdvanceFrame (trinity/trinity/Tr2RingBuffer.cpp:190-194)
   * @returns {void}
   */
  AdvanceFrame()
  {
    const palette = this._previousPalette, transform = this._previousTransform;
    this._previousPalette = this._currentPalette;
    this._previousTransform = this._currentTransform;
    this._currentPalette = palette;
    this._currentTransform = transform;
    this._hasPrevious = this._hasCurrent;
    this._hasCurrent = false;
  }

  /**
   * The space per-object data the dynamic draws with, or null with no model or display, as
   * `Tr2IntSkinnedObject::GetPerObjectData` gates it (Tr2IntSkinnedObject.cpp:184-191).
   *
   * @param {object} _accumulator The batch accumulator; unused, as nothing is leased from its pool.
   * @returns {CjsSpacePerObjectDataSkinned|null}
   */
  GetPerObjectData(_accumulator)
  {
    const dynamic = this._dynamic;
    if (!dynamic || !dynamic.visualModel || !dynamic.DoDisplay()) return null;

    dynamic.UpdatePerObjectData();
    CjsSpaceInteriorDynamic._takeFrame(this);

    const data = new CjsSpacePerObjectDataSkinned();
    data.SetSkinningMatrices(dynamic.skinningMatrixCount, this._currentPalette);
    data.SetLastSkinningMatrices(this._previousPalette);
    data.SetWorldMatrix(this._currentTransform);
    data.SetLastWorldMatrix(this._previousTransform);
    data.SetShLighting(this._interior.GetShLighting());
    data.SetHasSkeleton(dynamic.visualModel.GetSkeleton() !== null);
    return data;
  }

  /**
   * Where the dynamic sorts among transparent renderables: the distance from the view position to its world
   * translation, as `EveSpaceObject2::GetSortValue` (EveSpaceObject2.cpp:1219-1224), so it sorts among ships and
   * effects by its distance from the camera.
   *
   * @returns {number} The sort value.
   */
  GetSortValue()
  {
    const viewPosition = Tr2Renderer.GetViewPosition(), transform = this._dynamic.transform;
    return Math.hypot(viewPosition[0] - transform[12], viewPosition[1] - transform[13], viewPosition[2] - transform[14]);
  }

  /**
   * Whether it casts into a sun cascade: not for a reflection; otherwise when its sphere is in the cascade's shadow
   * frustum and covers more than 15 of its pixels, which it writes as its size in the shadow.
   * Carbon: EveSwarmRenderable::IsCastingShadow (trinity/trinity/Eve/SpaceObject/EveSwarm.cpp:242-267).
   *
   * @adapted the sphere is the dynamic's own world box's, where a swarmer takes its owner's radius at its translation; a length-one array is Carbon's float& sizeInShadow
   * @param {object} cameraFrustum The cascade's slice of the camera frustum (TriFrustum).
   * @param {object} shadowFrustum The cascade's shadow frustum (IEveShadowFrustum).
   * @param {number} renderReason A Tr2RenderReason.
   * @param {number[]} sizeInShadow Receives its size in the shadow map, in pixels, at index 0.
   * @returns {boolean} Whether it casts.
   */
  IsCastingShadow__ShadowFrustum(cameraFrustum, shadowFrustum, renderReason, sizeInShadow)
  {
    if (renderReason === Tr2RenderReason.TR2RENDERREASON_REFLECTION) return false;

    const scratch = CjsSpaceInteriorDynamic.scratch, vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1, vec4_0 = scratch.vec4_0;
    if (!this._dynamic || !this._dynamic.GetWorldBoundingBox(vec3_0, vec3_1)) return false;
    sph3.fromBounds(vec4_0, vec3_0, vec3_1);

    sizeInShadow[0] = 0;
    if (shadowFrustum.IsVisible(cameraFrustum, vec4_0)) sizeInShadow[0] = shadowFrustum.GetSizeInShadow(vec4_0);
    return sizeInShadow[0] > 15;
  }

  /**
   * Commits what casts into a cascade's list, whose effects the cascades draw with their `Shadow` technique: the opaque
   * areas, the decal areas (the head is one) and the transparent areas that are hair. Brows, lashes, eye shadow and the
   * wet eye lie on the skin and cast nothing.
   * Carbon: EveSwarmRenderable::GetShadowBatches (trinity/trinity/Eve/SpaceObject/EveSwarm.cpp:269-298).
   *
   * @adapted the dynamic's batches as `GetBatches` makes them, where a swarmer commits its mesh's displayed opaque areas at the LOD for the shadow's pixel size; the avatar's model has no LOD
   * @param {object} batches The cascade's accumulator.
   * @param {object|null} perObjectData What `GetShadowPerObjectData` gave.
   * @param {number} _shadowPixelSize Its size in the shadow; unused.
   * @returns {void}
   */
  GetShadowBatches(batches, perObjectData, _shadowPixelSize)
  {
    if (!perObjectData) return;

    const dynamic = this._dynamic;
    dynamic.GetBatches(batches, TriBatchType.TRIBATCHTYPE_OPAQUE, perObjectData);
    dynamic.GetBatches(batches, TriBatchType.TRIBATCHTYPE_DECAL, perObjectData);
    dynamic.GetBatches({
      Commit: batch => CjsSpaceInteriorDynamic._isHair(batch.material) && batches.Commit(batch)
    }, TriBatchType.TRIBATCHTYPE_TRANSPARENT, perObjectData);
  }

  /**
   * Its per-object data for a cascade: what it draws with.
   * Carbon: EveSwarmRenderable::GetShadowPerObjectData (trinity/trinity/Eve/SpaceObject/EveSwarm.cpp:300-303).
   *
   * @implemented
   * @param {object} accumulator The cascade's accumulator.
   * @returns {CjsSpacePerObjectDataSkinned|null} The per-object data, or null with no model or display.
   */
  GetShadowPerObjectData(accumulator)
  {
    return this.GetPerObjectData(accumulator);
  }

  /**
   * Registers itself as a shadow caster in its registry.
   * Carbon: EveSwarmRenderable::RegisterComponents (trinity/trinity/Eve/SpaceObject/EveSwarm.cpp:306-313).
   *
   * @implemented
   * @returns {void}
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry) registry.RegisterComponent(EveComponentType.ShadowCaster, this);
  }

  /**
   * Carbon's bare IsCastingShadow, for literal ports: routes on the second argument to IsCastingShadow__PositionRadius
   * or IsCastingShadow__ShadowFrustum (IEveShadowCaster.h:144-145).
   *
   * @adapted JavaScript overload dispatch selects the named shadow-frustum or position/radius form.
   * @param {object} cameraFrustum Camera frustum.
   * @param {vec3|object} second Position or shadow frustum selecting the overload.
   * @param {number} third Radius or render reason for the selected overload.
   * @param {number|number[]} fourth Render reason or shadow-size output for the selected overload.
   * @returns {boolean}
   * @delegates IEveShadowCaster#IsCastingShadow
   */
  IsCastingShadow(cameraFrustum, second, third, fourth)
  {
    return IEveShadowCaster.prototype.IsCastingShadow.call(this, cameraFrustum, second, third, fourth);
  }

  /**
   * Carbon's IsCastingShadow( cameraFrustum, position, radius, renderReason ) (IEveShadowCaster.h:145): false.
   *
   * @implemented
   * @param {object} cameraFrustum Camera frustum.
   * @param {vec3} position Light position.
   * @param {number} radius Light radius.
   * @param {number} renderReason Tr2RenderReason.
   * @returns {boolean}
   * @delegates IEveShadowCaster#IsCastingShadow__PositionRadius
   */
  IsCastingShadow__PositionRadius(cameraFrustum, position, radius, renderReason)
  {
    return IEveShadowCaster.prototype.IsCastingShadow__PositionRadius.call(this, cameraFrustum, position, radius, renderReason);
  }

  /**
   * Carbon's PushRtGeometry (IEveShadowCaster.h:152): raytraced shadows; empty.
   *
   * @implemented
   * @param {object} raytracingManager The Tr2RaytracingManager.
   * @returns {void}
   * @delegates IEveShadowCaster#PushRtGeometry
   */
  PushRtGeometry(raytracingManager)
  {
    return IEveShadowCaster.prototype.PushRtGeometry.call(this, raytracingManager);
  }

  /**
   * Carbon's MarkRtDirty (IEveShadowCaster.h:155): empty.
   *
   * @implemented
   * @returns {void}
   * @delegates IEveShadowCaster#MarkRtDirty
   */
  MarkRtDirty()
  {
    return IEveShadowCaster.prototype.MarkRtDirty.call(this);
  }

  /**
   * Carbon's IsShadowCastingDirty (IEveShadowCaster.h:158): false.
   *
   * @implemented
   * @returns {boolean}
   * @delegates IEveShadowCaster#IsShadowCastingDirty
   */
  IsShadowCastingDirty()
  {
    return IEveShadowCaster.prototype.IsShadowCastingDirty.call(this);
  }

  /** Scratch slots, written before they are read. */
  static scratch = {
    vec3_0: vec3.create(),
    vec3_1: vec3.create(),
    vec4_0: vec4.create()
  };

  /**
   * Takes this frame's palette and world transform at the frame's first fill, after everything that places the dynamic,
   * and again when a new rig binding replaced the palette since. Last frame's are the same where last frame took none
   * or had another rig, as `Tr2RingBufferOffsets::UploadTransforms` fills its offsets (Tr2RingBuffer.cpp:177-188).
   *
   * @param {CjsSpaceInteriorDynamic} self The instance.
   * @returns {void}
   */
  static _takeFrame(self)
  {
    const palette = self._dynamic.GetSkinningMatrices();
    if (self._hasCurrent && self._source === palette) return;

    const size = palette.length;
    if (self._currentPalette.length !== size) self._currentPalette = new Float32Array(size); // alloc: once per rig size
    self._currentPalette.set(palette);
    mat4.copy(self._currentTransform, self._dynamic.GetSkinningTransform());
    self._source = palette;
    self._hasCurrent = true;

    if (self._hasPrevious && self._previousPalette.length === size) return;
    if (self._previousPalette.length !== size) self._previousPalette = new Float32Array(size); // alloc: once per rig size
    self._previousPalette.set(self._currentPalette);
    mat4.copy(self._previousTransform, self._currentTransform);
    self._hasPrevious = true;
  }

  /**
   * Whether an area's effect is one of the avatar hair effects.
   *
   * @param {object} material The batch's material (Tr2Effect).
   * @returns {boolean}
   */
  static _isHair(material)
  {
    return material.effectFilePath.toLowerCase().includes("/skinnedavatarhair");
  }
}
