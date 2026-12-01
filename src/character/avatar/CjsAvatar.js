import { meta, type } from "#schema";
import { blue } from "#blue";
import * as CcpLog from "../../global/logging/ccpLog.js";
import { BeClasses } from "../../global/blueexposure/registry.js";
import { Tr2IntSkinnedObject } from "../trinity/interior/Tr2IntSkinnedObject.js";
import { Tr2Renderer } from "../../trinity/core/Tr2Renderer.js";
import { ITr2GrannyAnimationOwner } from "../../trinity/core/animation/ITr2GrannyAnimationOwner.js";
import { ITr2ControllerOwner } from "../../trinity/controllers/ITr2ControllerOwner.js";
import { Tr2TimelineController } from "../../trinity/controllers/timeline/Tr2TimelineController.js";
import { IEveSpaceObject2ParentData } from "../../trinity/eve/spaceObject/IEveSpaceObject2ParentData.js";
import { EveEntity } from "../../trinity/eve/EveEntity.js";
import { EveComponentType } from "../../trinity/eve/EntityComponents.js";
import { IEveShadowCaster } from "../../trinity/eve/IEveShadowCaster.js";
import { Tr2RenderReason } from "../../trinity/generated/trinityCore/enums.js";
import { TriBatchType } from "#consts/graphics";
import { mat4 } from "#math/mat4";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { CjsSpacePerObjectDataSkinned } from "../space/CjsSpacePerObjectDataSkinned.js";
import "./CjsAvatarSculptOverlay.js";
import "./animation/CjsAvatarPoseModifier.js";

/**
 * @typedef {import("./CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("./CjsAvatarSculptOverlay.js").CjsAvatarSculptOverlay} CjsAvatarSculptOverlay
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarAnimationLayer} CjsAvatarAnimationLayer
 * @typedef {import("../../blue/resman/BlueAsyncRes.js").BlueAsyncRes} BlueAsyncRes
 * @typedef {import("../trinity/trinityCore/Tr2GStateAnimation.js").Tr2GStateAnimation} Tr2GStateAnimation
 * @typedef {import("../trinity/trinityCore/Tr2GStateParameter.js").Tr2GStateParameter} Tr2GStateParameter
 * @typedef {import("./animation/CjsAvatarPoseModifier.js").CjsAvatarPoseModifier} CjsAvatarPoseModifier
 * @typedef {import("../../trinity/core/animation/ITr2PoseModifier.js").ITr2PoseModifier} ITr2PoseModifier
 * @typedef {import("../../trinity/core/ITr2Updateable.js").ITr2Updateable} ITr2Updateable
 */

/**
 * A named layer whose weight a graph parameter gives (`SetAnimationLayers`): the layer's name, the graph instance that
 * holds the parameter, and the parameter object.
 * @typedef {{ layer: string, animation: Tr2GStateAnimation, parameter: Tr2GStateParameter }} CjsAvatarLayerParameter
 */


/**
 * What was built for one character: a `Tr2IntSkinnedObject` in the interior scene, with Carbon's transform,
 * animation updater and visual model, plus the one doll it shows, which an edit updates in place.
 *
 * It holds members, hands each frame to its doll and puts a finished edit in. It never reads a definition, holds no
 * part rules and never loops over parts. The scene adds and updates it (`Tr2InteriorScene::AddDynamic`, `Update`), and
 * its visibility query asks it for its model (`SetLOD`), where the doll's slots not good at this frame's ask are held
 * out (`CjsAvatarDoll.UpdateDrawnSlots`), an edit whose slots are good and composed is put in
 * (`CjsAvatarDoll.CommitUpdate`), and its model posed at once.
 *
 * Carbon calls the interior dynamic "the avatar" (`Tr2InteriorScene_Blue.cpp:452,458`). Showing a doll and putting an
 * edit in follow `Tr2SkinnedObject::SetLOD` (`Tr2SkinnedObject.cpp:792-805`) and live here because `UpdateBones` is
 * protected. Like `SetLOD`, it writes `visualModel` directly and does not notify, so the LOD helper never hears of a
 * doll's model (characters don't use LOD). The animation updater stays: the rebind (`skinningMatrixCount` 0, then
 * `UpdateBones`) binds the model's meshes to its rig (`Tr2SkinnedObject.cpp:145-152, 195-213`). The doll and the
 * in-place edit are ours (extensions register).
 *
 * The avatar owns the doll it holds, which is handed to it. It owns its animation
 * updater too, which the avatar factory makes and hands it with the animation layer rows it sets up from
 * (`CjsAvatarFactory.SetupAnimation`, `SetAnimationLayers`), its graph instances (`gStateAnimations`), whose parameters
 * give the paired layers their weights each frame (`PrePhysicsUpdate`), and the sculpt zone highlight the controller
 * hands it (`SetSculptOverlay`), which it shows on the doll and hides before an edit is put in (`SetLOD`).
 * Holding the graph instances and applying a parameter to a layer weight are ours (extensions register).
 *
 * A host's plugins reach the avatar through two lists it does not own: the pose producers its pose modifier runs
 * (`poseModifier`, filled by `AddPoseModifier` in pose order), and the updateables it steps each frame
 * (`RegisterUpdateable`). A plugin implements Carbon's `ITr2PoseModifier`, `ITr2Updateable` or both, adds itself
 * and removes itself; the avatar empties both lists when it ends. Holding the pose modifier and stepping updateables
 * are ours (extensions register).
 *
 * Its debug draw (`debugMode`) is read each frame and handed to the doll, which binds each drawn area's own effect to
 * flat maps while it is on and puts back what each bound when it goes off (`CjsAvatarDoll.SetDebugMode`). Ours
 * (extensions register: the avatar's debug draw).
 *
 * It owns controllers as a space object does (`controllers`, `AddController`): the movement states'
 * `Tr2Controller` and a `Tr2TimelineController` per movement sequence, which the movement build adds
 * (`CjsAvatarBuildMovement`). It links them to itself, updates them each frame and hands them its variables
 * (`ITr2ControllerOwner`), and their actions find its updater through Carbon's `ITr2GrannyAnimationOwner`
 * (`GetAnimationController`). Its animation pauses as Carbon's updater does (`TogglePauseAnimations`), its updater and
 * timelines with it, and its actions read its animation time (`GetAnimationTime`). Ours (extensions register: movement
 * on Carbon's controllers).
 *
 * A `CjsSpaceInterior` can hold it in a space scene (`SetSpaceObjectParent`). While held it draws with the space
 * per-object data, last frame's palette and world transform kept for velocity (`AdvanceFrame`) and the holder's SH
 * lighting, it sorts among transparents by its distance from the camera (`GetSortValue`), and its doll's area effects
 * resolve through its store, which the holder parents to its own.
 *
 * It is an `EveEntity` and an `IEveShadowCaster`, as a swarm's `EveSwarmRenderable` is (EveSwarm.h:19-24,
 * EveSwarm_Blue.cpp:7-12): the holder registers it in the space scene's registry, where it is a shadow caster
 * (`RegisterComponents`) and its opaque batches draw into the sun cascades with their `Shadow` technique and the space
 * per-object data (`GetShadowBatches`, `GetShadowPerObjectData`). Ours (extensions register: `CjsSpaceInterior`).
 */
@meta.define({
    name: "CjsAvatar",
    inherit: [ ITr2ControllerOwner, ITr2GrannyAnimationOwner, IEveShadowCaster, EveEntity ],
    interfaces: [ EveEntity, IEveShadowCaster ],
    chainTo: Tr2IntSkinnedObject
})
export class CjsAvatar extends Tr2IntSkinnedObject
{
    // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41)

    /** m_registry (EveComponentRegistry*) - runtime-only. */
    registry = null;

    /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
    _componentIndexLookup = new Map();

    /** m_indexInRegistry (size_t) - runtime-only. */
    indexInRegistry = -1;

    /** @type {CjsAvatarDoll|null} The doll whose model is `visualModel`. */
    _front = null;

    /**
     * The animation layer rows the avatar's updater is set up from (`SetAnimationLayers`), again after each rig build;
     * empty for none.
     * @type {CjsAvatarAnimationLayer[]}
     */
    _animationLayers = [];

    /**
     * Each row's clip and base animation names, resolved once when the layers are set (`SetAnimationLayers`), and
     * played again after each rig build. The updater names a secondary's clips only once the resource has loaded, so it
     * answers "" while one reloads (`GetSecondaryAnimationName`, which asks the reloading resource as Carbon's does,
     * `Tr2GrannyAnimation.cpp:1288-1297`), while a play by name made then queues until the clip loads (cpp:1482-1495).
     * @type {Array<{ clip: string, base: string }>}
     */
    _animationNames = [];

    /**
     * The animation's graph instances, one per graph the layer rows name, each holding its graph's parameter objects
     * (`CjsAvatarFactory.SetupAnimation`), in the order the rows first name them; empty for none. A described member,
     * so a walk over the avatar reaches the parameters a curve set binds. A host that drives a graph's layers itself
     * sets that instance's `animationEnabled` to false.
     * @type {Tr2GStateAnimation[]}
     */
    @type.list("Tr2GStateAnimation")
    gStateAnimations = [];

    /**
     * Each named layer whose row names a parameter, with that parameter's object, found once when the layers are set
     * (`SetAnimationLayers`); `PrePhysicsUpdate` gives the layer the parameter's value as its weight.
     * @type {CjsAvatarLayerParameter[]}
     */
    _layerParameters = [];

    /**
     * The pose modifier that runs the host's pose producers on the updater's sampled pose, which the avatar factory
     * makes (`CjsAvatarFactory.SetupAnimation`) and the avatar ends; null before. It becomes the updater's modifier at
     * the first producer (`AddPoseModifier`) and stays hooked until the avatar ends, so an avatar that never had one
     * samples as an updater with no modifier does. A described member, so a walk over the avatar reaches it.
     * @type {CjsAvatarPoseModifier|null}
     */
    @type.object.ref("CjsAvatarPoseModifier")
    poseModifier = null;

    /**
     * The updateables the avatar steps each frame, in the order they were registered (`RegisterUpdateable`); the
     * avatar does not own them. Carbon's `Tr2TimelineController::m_updateables` (`Tr2TimelineController.h:104`).
     * @type {ITr2Updateable[]}
     */
    _updateables = [];

    /**
     * The controllers the avatar owns, linked to it as they are added (`AddController`) and updated each frame
     * (`PrePhysicsUpdate`): the movement states' `Tr2Controller` and its sequences' `Tr2TimelineController`s. Carbon's
     * `EveSpaceObject2::m_controllers` (`EveSpaceObject2.cpp:296-312, 654-657`). Empty for none.
     * @type {import("../../trinity/controllers/ITr2Controller/ITr2Controller.js").ITr2Controller[]}
     */
    @type.list("ITr2Controller")
    controllers = [];

    /**
     * The place the character stood at its first movement request: x, z and its heading in degrees
     * (`CjsAvatarActionCarry.readPlace`), which a movement sequence that starts at home starts from
     * (`CjsAvatarController.PlayMovementSequence`); null before. Ours (extensions register: movement on Carbon's controllers).
     * @type {import("#math/vec3").vec3|null}
     */
    movementHome = null;

    /** Whether the avatar's animation is paused (`TogglePauseAnimations`); Carbon's `m_paused` (`Tr2GrannyAnimation.h:238`). */
    _paused = false;

    /** The animation time pausing held, in seconds; Carbon's `m_pauseTime` (`Tr2GrannyAnimation.h:239`). */
    _pauseTime = 0;

    /** Seconds of renderer animation time spent paused; Carbon's `m_totalPauseOffset` (`Tr2GrannyAnimation.h:240`). */
    _totalPauseOffset = 0;

    /**
     * The sculpt zone highlight, shown on the doll (`ShowSculptZone`), which the controller hands the avatar
     * (`SetSculptOverlay`); null for none. A described member, so a walk over the avatar reaches its effects.
     * @type {CjsAvatarSculptOverlay|null}
     */
    @type.object.ref("CjsAvatarSculptOverlay")
    _sculptOverlay = null;

    /**
     * What the avatar's debug draw shows (`debugMode`): nothing, so the avatar draws as built, or each slot in one flat
     * colour (`DEBUG_FLAT`). The names and labels a menu lists are data (the generic's `debugModes`, `debugModeLabels`).
     * Ours (extensions register: the avatar's debug draw), typed as Carbon types `m_bloomDebugMode`
     * (`Tr2PostProcessRenderer.h:112-122, 170`).
     */
    static DebugMode = {
        DEBUG_NONE: 0,
        DEBUG_FLAT: 1
    };

    /**
     * The debug draw's mode (`DebugMode`); `DEBUG_NONE` by default. Read each frame, as Carbon reads
     * `m_bloomDebugMode` each frame (`Tr2PostProcessRenderer.cpp:1053, 1154, 1178`), and handed to the doll
     * (`PrePhysicsUpdate`). Ours (extensions register: the avatar's debug draw).
     * @type {number}
     */
    @type.int32
    @type.enum("DebugMode")
    debugMode = CjsAvatar.DebugMode.DEBUG_NONE;

    /**
     * The space object that holds the avatar (`CjsSpaceInterior.AddDynamic`), or null outside one: Carbon's parent link,
     * as a space object's children are handed theirs (`EveChildUpdateParams::spaceObjectParent`,
     * `IEveSpaceObjectChild.h:36`). While it is set the avatar draws with the space per-object data (`GetPerObjectData`).
     * Ours (extensions register: `CjsSpaceInterior`).
     * @type {import("../../trinity/eve/IEveSpaceObject2.js").IEveSpaceObject2|null}
     */
    _spaceObjectParent = null;

    /**
     * What the holder hands down (`GetParentData`), refreshed for each space per-object fill, as `EveChildMesh` keeps its
     * parent's (`m_parentData`, `EveChildMesh.cpp:996-999`).
     * @type {IEveSpaceObject2ParentData}
     */
    _parentData = new IEveSpaceObject2ParentData();

    /**
     * This frame's palette, taken at its first space per-object fill, or null before it (`AdvanceFrame`); the current
     * frame offset of Carbon's `Tr2RingBufferOffsets` (`Tr2RingBuffer.h:101`).
     * @type {Float32Array|null}
     */
    _currentSkinningMatrices = null;

    /**
     * Last frame's palette, or null when last frame took none; the previous frame offset (`Tr2RingBuffer.h:102`).
     * @type {Float32Array|null}
     */
    _previousSkinningMatrices = null;

    /** This frame's world transform, taken with `_currentSkinningMatrices`. */
    _currentTransform = mat4.create();

    /** Last frame's world transform, kept with `_previousSkinningMatrices`. */
    _previousTransform = mat4.create();

    /**
     * Shows a doll's model: writes it as `visualModel` and poses it the same frame, as `SetLOD` does
     * (`Tr2SkinnedObject.cpp:792-805`): a changed model invalidates the rig bindings, and the bones are posed now so
     * no frame draws the model in its rest pose. While a space object holds the avatar, the doll it shows resolves its
     * area effects through the avatar's store and the doll it showed through the global store again
     * (`CjsAvatarDoll.SetVariableStore`, as `SetSpaceObjectParent` binds them).
     *
     * @adapted the model comes from a doll, not the LOD helper; a doll with no model yet shows none
     * @param {CjsAvatarDoll} doll The doll to show.
     * @returns {void}
     */
    SetFrontDoll(doll)
    {
        const old = this._front;
        this._front = doll;
        if (this._spaceObjectParent !== null && doll !== old)
        {
            if (old !== null) old.SetVariableStore(null);
            doll.SetVariableStore(this.variableStore);
        }

        if (doll.model !== this.visualModel)
        {
            this.visualModel = doll.model;
            this.skinningMatrixCount = 0;
            this.UpdateBones(this._lastUpdateTime, null);
        }
    }

    /**
     * Carbon's LOD choice, which the interior scene's visibility query asks of each dynamic before it culls
     * (`Tr2InteriorScene.cpp:521-548`): here what the doll's model draws is chosen. First each drawn slot's meshes are
     * held out or put back by the slot's answer at this frame's ask (`CjsAvatarDoll.UpdateDrawnSlots`, recorded by
     * `PrePhysicsUpdate`), so the scene collects only good parts and collection asks nothing. Then an edit of the doll,
     * once its pending slots are good and its outputs composed (`CjsAvatarDoll.IsUpdatePending`, `IsUpdateGood`,
     * `IsComposed`), is put in (`CjsAvatarDoll.CommitUpdate`): the sculpt zone highlight leaves first
     * (`HideSculptZone`), as its copies sit in the doll's meshes. Where the model's meshes changed, the rig bindings are
     * reset and the bones posed now, as `SetLOD` does for a model it swaps (`Tr2SkinnedObject.cpp:795-805`), so no frame
     * draws a new mesh in its rest pose.
     *
     * @adapted the model is the doll's, and its good slots and an edit are put in here in place of the LOD helper's choice; Carbon's pixel-diameter estimate from the bounding sphere (cpp:782-790) is not made, as characters have no LOD
     * @param {import("../../trinity/core/view/TriFrustum.js").TriFrustum|null} frustum The view frustum.
     * @returns {void}
     */
    SetLOD(frustum)
    {
        if (!frustum) return;
        const doll = this._front;
        if (doll === null) return;

        let changed = doll.UpdateDrawnSlots();
        if (doll.IsUpdatePending() && doll.IsUpdateGood() && doll.IsComposed())
        {
            this.HideSculptZone();
            if (doll.CommitUpdate()) changed = true;
        }
        if (!changed) return;
        this.ResetAnimationBindings();
        this.skinningMatrixCount = 0;
        this.UpdateBones(this._lastUpdateTime, null);
    }

    /**
     * The doll the avatar shows (`SetFrontDoll`).
     * @returns {CjsAvatarDoll|null}
     */
    GetFrontDoll()
    {
        return this._front;
    }

    /**
     * Sets or clears the space object that holds the avatar (`_spaceObjectParent`), which `CjsSpaceInterior.AddDynamic`
     * and `RemoveDynamic` call once they have parented the avatar's store. While held, the doll's area effects resolve
     * through the avatar's store (`CjsAvatarDoll.SetVariableStore`), so they find what the holder's store holds before
     * the global store; outside one they resolve against the global store, as Carbon's, which never attaches the
     * avatar's store (`Tr2IntSkinnedObject.cpp:33-38`). Ours (extensions register: `CjsSpaceInterior`).
     * @param {import("../../trinity/eve/IEveSpaceObject2.js").IEveSpaceObject2|null} parent The holder, or null.
     * @returns {void}
     */
    SetSpaceObjectParent(parent)
    {
        this._spaceObjectParent = parent;
        this._front.SetVariableStore(parent === null ? null : this.variableStore);
    }

    /**
     * Makes this frame's palette and world transform last frame's, and clears this frame's, which the next space
     * per-object fill takes (`GetPerObjectData`). `CjsSpaceInterior.UpdateSyncronous` calls it once a frame, before its
     * dynamics update. Ours (extensions register: `CjsSpaceInterior`).
     *
     * Modelled on: Tr2RingBufferOffsets::AdvanceFrame (trinity/trinity/Tr2RingBuffer.cpp:190-194)
     * @returns {void}
     */
    AdvanceFrame()
    {
        this._previousSkinningMatrices = this._currentSkinningMatrices;
        mat4.copy(this._previousTransform, this._currentTransform);
        this._currentSkinningMatrices = null;
    }

    /**
     * The per-object data the avatar draws with. Outside a space object it is `Tr2IntSkinnedObject`'s, which interior
     * picking and sculpt picking read (`ITr2PickableScene::GetBatches`, ITr2PickableScene.cpp:225-250).
     *
     * While a `CjsSpaceInterior` holds it, it is the space layout (`CjsSpacePerObjectDataSkinned`): gated on a model and
     * display as `Tr2IntSkinnedObject::GetPerObjectData` is (Tr2IntSkinnedObject.cpp:184-191); this frame's palette and
     * world transform, taken at the frame's first fill, with last frame's the same when last frame took none, as
     * `Tr2RingBufferOffsets::UploadTransforms` fills its offsets (Tr2RingBuffer.cpp:177-188); the holder's SH
     * lighting (`GetParentData`); and whether the model has a skeleton, which decides each area's joints as
     * `GetBatches` decides them (`CjsSpacePerObjectDataSkinned.CreatePerAreaData`).
     *
     * @adapted the layout follows the holder: the space layout while a space object holds the avatar (ours, extensions register: `CjsSpaceInterior`)
     * @param {object} accumulator The batch accumulator.
     * @returns {object|null} The per-object data, or null with no model or display.
     */
    GetPerObjectData(accumulator)
    {
        // Ours: the space layout only while a space object holds the avatar; the interior's otherwise.
        const parent = this._spaceObjectParent;
        if (parent === null) return super.GetPerObjectData(accumulator);
        if (!this.visualModel || !this.DoDisplay()) return null;

        this.UpdatePerObjectData();
        if (this._currentSkinningMatrices === null)
        {
            this._currentSkinningMatrices = this.GetSkinningMatrices();
            mat4.copy(this._currentTransform, this.GetSkinningTransform());
            if (this._previousSkinningMatrices === null)
            {
                this._previousSkinningMatrices = this._currentSkinningMatrices;
                mat4.copy(this._previousTransform, this._currentTransform);
            }
        }

        const data = new CjsSpacePerObjectDataSkinned();
        data.SetSkinningMatrices(this.skinningMatrixCount, this._currentSkinningMatrices);
        data.SetLastSkinningMatrices(this._previousSkinningMatrices);
        data.SetWorldMatrix(this._currentTransform);
        data.SetLastWorldMatrix(this._previousTransform);
        data.SetShLighting(parent.GetParentData(this._parentData).shLighting);
        data.SetHasSkeleton(this.visualModel.GetSkeleton() !== null);
        return data;
    }

    /**
     * Where the avatar sorts among transparent renderables. Outside a space object it is `Tr2SkinnedObject`'s, 0. While
     * a `CjsSpaceInterior` holds it, it is the distance from the view position to its world translation, as
     * `EveSpaceObject2::GetSortValue` (EveSpaceObject2.cpp:1219-1224), so the space scene sorts it among ships by
     * distance from the camera. Its translation is the world one, as the holder sits at the origin.
     *
     * @adapted departs from Tr2SkinnedObject::GetSortValue (Tr2SkinnedObject.h:116-119) while held: characters in space sort by distance from the camera (plan avatar-shaders 6.5)
     * @returns {number} The sort value.
     */
    GetSortValue()
    {
        if (this._spaceObjectParent === null) return super.GetSortValue();

        const viewPosition = Tr2Renderer.GetViewPosition(), transform = this.transform;
        return Math.hypot(viewPosition[0] - transform[12], viewPosition[1] - transform[13], viewPosition[2] - transform[14]);
    }

    /**
     * Whether it casts into a sun cascade: not without a holder, nor for a reflection; otherwise when its sphere is in
     * the cascade's shadow frustum and covers more than 15 of its pixels, which it writes as its size in the shadow.
     * Carbon: EveSwarmRenderable::IsCastingShadow (trinity/trinity/Eve/SpaceObject/EveSwarm.cpp:242-267).
     *
     * @adapted the sphere is its own world box's, as each avatar draws its own model, where a swarmer takes its owner's radius at its translation, every swarmer drawing the owner's mesh; a length-one array is Carbon's float& sizeInShadow
     * @param {object} cameraFrustum The cascade's slice of the camera frustum (TriFrustum).
     * @param {object} shadowFrustum The cascade's shadow frustum (IEveShadowFrustum).
     * @param {number} renderReason A Tr2RenderReason.
     * @param {number[]} sizeInShadow Receives its size in the shadow map, in pixels, at index 0.
     * @returns {boolean} Whether it casts.
     */
    IsCastingShadow__ShadowFrustum(cameraFrustum, shadowFrustum, renderReason, sizeInShadow)
    {
        if (this._spaceObjectParent === null) return false;
        if (renderReason === Tr2RenderReason.TR2RENDERREASON_REFLECTION) return false;

        const scratch = CjsAvatar.scratch, vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1, vec4_0 = scratch.vec4_0;
        if (!this.GetWorldBoundingBox(vec3_0, vec3_1)) return false;
        sph3.fromBounds(vec4_0, vec3_0, vec3_1);

        sizeInShadow[0] = 0;
        if (shadowFrustum.IsVisible(cameraFrustum, vec4_0)) sizeInShadow[0] = shadowFrustum.GetSizeInShadow(vec4_0);
        return sizeInShadow[0] > 15;
    }

    /**
     * Commits its opaque batches into a cascade's list, whose effects the cascades draw with their `Shadow` technique.
     * Carbon: EveSwarmRenderable::GetShadowBatches (trinity/trinity/Eve/SpaceObject/EveSwarm.cpp:269-298).
     *
     * @adapted its opaque batches as `GetBatches` makes them, where a swarmer commits its mesh's displayed opaque areas at the LOD for the shadow's pixel size; the avatar's model has no LOD
     * @param {object} batches The cascade's accumulator.
     * @param {object|null} perObjectData What `GetShadowPerObjectData` gave.
     * @param {number} _shadowPixelSize Its size in the shadow; unused.
     * @returns {void}
     */
    GetShadowBatches(batches, perObjectData, _shadowPixelSize)
    {
        this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_OPAQUE, perObjectData);
    }

    /**
     * Its per-object data for a cascade: what it draws with (`GetPerObjectData`), the space layout while held.
     * Carbon: EveSwarmRenderable::GetShadowPerObjectData (trinity/trinity/Eve/SpaceObject/EveSwarm.cpp:300-303).
     *
     * @implemented
     * @param {object} accumulator The cascade's accumulator.
     * @returns {object|null} The per-object data, or null with no model or display.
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
     * Gives the avatar its sculpt zone highlight (`CjsAvatarFactory.CreateSculptOverlay`), which it keeps alive each
     * frame, hides before an edit is put in (`SetLOD`) and ends with it. One already held ends, hidden.
     * @param {CjsAvatarSculptOverlay} overlay The highlight.
     * @returns {void}
     */
    SetSculptOverlay(overlay)
    {
        if (this._sculptOverlay !== null && this._sculptOverlay !== overlay) this._sculptOverlay.Destruct();
        this._sculptOverlay = overlay;
    }

    /**
     * Shows one sculpt zone of a region of the doll, pressed at a point (`CjsAvatarSculptOverlay.Show`, which
     * hides the zone shown before).
     * @param {string} region The region's name, as the generic's `sculptZoneMaps` name it.
     * @param {number} zone The zone's value (`CjsAvatarDataMgr.GetSculptZoneData`).
     * @param {ArrayLike<number>} position The pressed point, in world space.
     * @returns {boolean} False, and nothing shown, while the region's effect is not good.
     */
    ShowSculptZone(region, zone, position)
    {
        return this._sculptOverlay.Show(this._front, region, zone, position);
    }

    /**
     * Hides the sculpt zone shown, if any (`CjsAvatarSculptOverlay.Hide`). An avatar with no highlight has none shown.
     * @returns {void}
     */
    HideSculptZone()
    {
        if (this._sculptOverlay !== null) this._sculptOverlay.Hide();
    }

    /**
     * Sets the avatar's animation updater up from the catalogue's layer rows (`CjsAvatarDataMgr.GetAnimationData`), and
     * again after each build of the updater's rig, as one of its notify targets (`Tr2GrannyAnimation::AddNotifyTarget`,
     * `Tr2GrannyAnimation.cpp:2389-2395`). `animationUpdater` must be the `Tr2GrannyAnimation` the avatar factory made,
     * each row's clips and base its secondary resources (`CjsAvatarFactory.SetupAnimation`), loaded, so the updater
     * names each row's clip and base now (`_animationNames`).
     *
     * Each row that names a parameter is paired once with that parameter's object (`_layerParameters`): the graph
     * instance whose `gStateResPath` is the row's graph, then the first of its `parameters` whose node name and name
     * are the row's `parameters` and `amount`, as Carbon's own lookup matches them (`GetParameterObjectByName`,
     * `Tr2GStateAnimation.cpp:118-128`, private there, so this reads the exposed `parameters` list). The graph
     * instances must be held first (`gStateAnimations`).
     * @param {CjsAvatarAnimationLayer[]} layers The rows, the base layer's (`""`) included.
     * @returns {void}
     */
    SetAnimationLayers(layers)
    {
        const updater = this.animationUpdater;
        this._animationLayers = layers;
        this._animationNames = layers.map(layer =>
        {
            const clip = layer.clips.find(value => value.name === layer.clip), base = layer.base;
            return {
                clip: updater.GetSecondaryAnimationName(clip.path, clip.index),
                base: base === null ? "" : updater.GetSecondaryAnimationName(base.path, base.index)
            };
        });

        this._layerParameters = [];
        for (const layer of layers)
        {
            if (layer.parameters === "") continue;
            const animation = this.gStateAnimations.find(value => value.gStateResPath === layer.graph);
            const parameter = animation.parameters.find(value => value.GetNodeName() === layer.parameters && value.GetName() === layer.amount);
            this._layerParameters.push({ layer: layer.layer, animation, parameter });
        }

        updater.AddNotifyTarget(this);
        this._SetupAnimationLayers();
    }

    /**
     * Carbon's IBlueAsyncResNotifyTarget (`BlueAsyncRes.h:24-28`), told by the updater once its rig is built again
     * (`Tr2GrannyAnimation.cpp:695-698, 838-841`). The cleanup before the rebuild stopped every clip (the layers'
     * sequencers are reset, `Tr2GrannyAnimationLayer.cpp:924`) and the rebuild set each named mask bone back to 0
     * (CE-170, `Tr2GrannyAnimationLayer.cpp:112-119`), so the avatar sets the layers up again as it did at build.
     * @param {BlueAsyncRes} resource The updater's skeleton.
     * @returns {void}
     */
    RebuildCachedData(resource)
    {
        this._SetupAnimationLayers();
    }

    /**
     * Carbon's IBlueAsyncResNotifyTarget (`BlueAsyncRes.h:24-28`), told by the updater as it cleans up its rig
     * (`Tr2GrannyAnimation.cpp:1883-1889`). The avatar derives nothing from the rig; `RebuildCachedData` sets the layers
     * up again.
     * @param {BlueAsyncRes} resource The updater's skeleton.
     * @returns {void}
     */
    ReleaseCachedData(resource)
    {
    }

    /**
     * Each row on its layer, through Carbon's doors (`Tr2GrannyAnimation.h:85-95`): the base layer's clip played with
     * `PlayAnimation`; a named layer added at its weight (once: Carbon's door keeps a layer it has), its mask bones
     * removed and added again, so the layer lists each once (the rig is built, so each takes weight 1, CE-170), its clip
     * played; then the row's control parameter, and its authored additive base
     * (`SetLayerBaseAnimation`, ours). Each clip and base is played by the name resolved when the layers were set
     * (`_animationNames`), so a setup while a secondary reloads queues its clip by name. A clip that cannot be played
     * is logged, and so is a base whose layer is missing, the one case the base door refuses; the other layers play.
     * @returns {void}
     */
    _SetupAnimationLayers()
    {
        const updater = this.animationUpdater;
        for (let i = 0; i < this._animationLayers.length; i++)
        {
            const layer = this._animationLayers[i], names = this._animationNames[i];

            if (layer.layer !== "")
            {
                updater.AddAnimationLayer(layer.layer, layer.weight);
                // A setup after a rig rebuild finds the layer holding its bones: Carbon's AddBone appends a name again,
                // and RemoveBone erases every copy of one (`Tr2GrannyAnimationLayer.cpp:929-1069`), so each goes first.
                for (const bone of layer.bones)
                {
                    updater.RemoveAnimationLayerBone(layer.layer, bone);
                    updater.AddAnimationLayerBone(layer.layer, bone);
                }
            }
            this._PlayAnimationLayerClip(i);

            if (layer.controlParamEnabled) updater.SetLayerControlParam(layer.layer, layer.controlParam);

            const base = layer.base;
            if (base !== null && !updater.SetLayerBaseAnimation(layer.layer, names.base, layer.baseControlParam))
            {
                CcpLog.CCP_LOGERR("Avatar animation: layer '%s' could not take its base %s (%s)", layer.layer, base.name, base.path);
            }
        }
    }

    /**
     * Plays one row's clip on its layer by the name resolved for it (`_animationNames`), replacing what the layer plays:
     * the base layer's with `PlayAnimation`, as its layer doors find no layer of that name (`Tr2GrannyAnimation.cpp:
     * 305-319`), a named layer's with `PlayLayerAnimation`, at the row's loop count, the clip's speed and the row's
     * `clearWhenDone`. A clip that cannot be played is logged.
     * @param {number} index The row's index in `_animationLayers`.
     * @returns {void}
     */
    _PlayAnimationLayerClip(index)
    {
        const updater = this.animationUpdater, layer = this._animationLayers[index], name = this._animationNames[index].clip;
        const clip = layer.clips.find(value => value.name === layer.clip);
        const played = layer.layer === ""
            ? updater.PlayAnimation(name, true, layer.loopCount, 0, clip.speed, layer.clearWhenDone)
            : updater.PlayLayerAnimation(layer.layer, name, true, layer.loopCount, 0, clip.speed, layer.clearWhenDone);
        if (!played) CcpLog.CCP_LOGERR("Avatar animation: layer '%s' could not play %s (%s)", layer.layer, clip.name, clip.path);
    }

    /**
     * Plays another of a layer's clip choices (its row's `clips`, by name) in place of the one it plays: the clip's file
     * becomes a secondary resource of the updater (`AddSecondaryResPath`, nothing when it is one), the row keeps the
     * choice, so a setup after a rig rebuild plays it again (`RebuildCachedData`), and the clip is played on the layer
     * (`_PlayAnimationLayerClip`). The clip must be loaded (`CjsAvatarFactory.LoadAnimationClip`), so the updater names
     * it now. A layer's weight, mask and base stay as they are.
     *
     * Ours (extensions register, the avatar's animation doors): Carbon's client plays a clip with the updater's doors
     * (`AddSecondaryResPath`, `PlayLayerAnimationByName`, `Tr2GrannyAnimation.h:51-52, 77`); the avatar holds the
     * layer rows those doors are called from.
     * @param {string} layerName The layer's name ("" for the base layer).
     * @param {string} clipName The clip's name among the layer's choices.
     * @returns {void}
     * @throws {Error} For a layer the avatar does not have, or a clip that is not one of its choices.
     */
    SetAnimationLayerClip(layerName, clipName)
    {
        const index = this._animationLayers.findIndex(layer => layer.layer === layerName);
        if (index < 0) throw new Error("Avatar animation: no layer '" + layerName + "'");
        const layer = this._animationLayers[index], clip = layer.clips.find(value => value.name === clipName);
        if (clip === undefined) throw new Error("Avatar animation: " + clipName + " is not one of layer '" + layerName + "''s clips");

        const updater = this.animationUpdater;
        updater.AddSecondaryResPath(clip.path);
        layer.clip = clip.name;
        this._animationNames[index].clip = updater.GetSecondaryAnimationName(clip.path, clip.index);
        this._PlayAnimationLayerClip(index);
    }

    /**
     * Reads the live selected clip kept for a layer, including picks made through the controller.
     * Ours: selection state for UI restoration; movement state-machine transitions are separate.
     * @param {string} layerName The layer name, empty for the base layer.
     * @returns {string} The selected catalogue clip name.
     * @throws {Error} For a layer the avatar does not have.
     */
    GetAnimationLayerClip(layerName)
    {
        const layer = this._animationLayers.find(value => value.layer === layerName);
        if (layer === undefined) throw new Error("Avatar animation: no layer '" + layerName + "'");
        return layer.clip;
    }

    /**
     * Adds a pose producer to the pose modifier's list, once, at its pose order (`CjsAvatarPoseModifier.AddProducer`),
     * and hooks the pose modifier into the avatar's updater (`CjsAvatarPoseModifier.InitializeAnimation`, nothing when
     * it is hooked already). The producer runs on the sampled pose each update, after the producers of a lower order and
     * those of the same order added before it, so the order never depends on when a producer joined. The modifier stays
     * hooked after its producers leave, as a turret keeps its modifier while it lives (`EveChildTurret.cpp:32-37,
     * 714-730`), so the updater keeps restoring the sampled pose and a bone a producer wrote does not keep its last
     * value. The avatar does not own the producer: it removes itself (`RemovePoseModifier`) before it ends. Not called
     * from inside a producer's `ModifyPose`: the list is walked in place (as `Tr2TimelineController.cpp:231-234`'s).
     *
     * Ours (extensions register, the avatar's plugin doors): Carbon's updater holds one modifier
     * (`Tr2GrannyAnimation.h:99-102`) and Carbon has no door that adds to a list of them; the add-once check is
     * `Tr2TimelineController::RegisterUpdateable`'s (`Tr2TimelineController.cpp:288-294`).
     * Carbon's updater holds one modifier, so the order among several producers is ours: a number each producer carries.
     * @param {ITr2PoseModifier} modifier The producer.
     * @param {number} [order=0] Its pose order: lower runs first; the same order runs in the order added.
     * @returns {void}
     */
    AddPoseModifier(modifier, order = 0)
    {
        if (!this.poseModifier.AddProducer(modifier, order)) return;

        this.poseModifier.InitializeAnimation(this.animationUpdater);
    }

    /**
     * Removes a pose producer from the pose modifier's list; the pose modifier stays hooked (`AddPoseModifier`). A
     * producer the list does not hold, or a removal after the avatar ended (no pose modifier), changes nothing. Not
     * called from inside a producer's `ModifyPose`.
     *
     * Ours (extensions register, the avatar's plugin doors); the removal is
     * `Tr2TimelineController::UnRegisterUpdateable`'s (`Tr2TimelineController.cpp:297-303`).
     * @param {ITr2PoseModifier} modifier The producer.
     * @returns {void}
     */
    RemovePoseModifier(modifier)
    {
        if (this.poseModifier === null) return;

        this.poseModifier.RemoveProducer(modifier);
    }

    /**
     * Adds an updateable to the end of the list the avatar steps each frame (`PrePhysicsUpdate`), once. The avatar does
     * not own it: the updateable unregisters itself before it ends. Not called from inside an updateable's `Update`: the
     * list is walked in place (as `Tr2TimelineController.cpp:231-234`'s).
     *
     * Carbon's `Tr2TimelineController::RegisterUpdateable` (`Tr2TimelineController.cpp:288-294`), whose list keeps
     * the registration order; the door is `ITr2Controller`'s (`ITr2Controller.h:67`). On the avatar it is ours
     * (extensions register, the avatar's plugin doors).
     * @param {ITr2Updateable} updateable The updateable.
     * @returns {void}
     */
    RegisterUpdateable(updateable)
    {
        if (!this._updateables.includes(updateable)) this._updateables.push(updateable);
    }

    /**
     * Removes an updateable from the list the avatar steps; one the list does not hold changes nothing. Not called from
     * inside an updateable's `Update`.
     *
     * Carbon's `Tr2TimelineController::UnRegisterUpdateable` (`Tr2TimelineController.cpp:297-303`; `ITr2Controller.h:69`).
     * @param {ITr2Updateable} updateable The updateable.
     * @returns {void}
     */
    UnRegisterUpdateable(updateable)
    {
        const index = this._updateables.indexOf(updateable);
        if (index >= 0) this._updateables.splice(index, 1);
    }

    /**
     * `ITr2GrannyAnimationOwner::GetAnimationController` (`Tr2GrannyAnimation.h:31-35`): the avatar's animation updater,
     * which a controller's play action and its clip finalizer drive (`Tr2ActionPlayMeshAnimation.cpp:46-58`,
     * `Tr2SyncToAnimation`), as a space object answers it (`EveSpaceObject2.h:454`).
     * @returns {import("../../trinity/core/animation/Tr2GrannyAnimation.js").Tr2GrannyAnimation|null}
     */
    GetAnimationController()
    {
        return this.animationUpdater;
    }

    /**
     * `ITr2ControllerOwner::AddController` (`ITr2ControllerOwner.h:33`): adds a controller to `controllers` and links
     * it to the avatar, as a space object's list does on an insert (`EveSpaceObject2.cpp:296-306`). It is not started:
     * its owner starts it.
     * @param {import("../../trinity/controllers/ITr2Controller/ITr2Controller.js").ITr2Controller} controller The controller.
     * @returns {void}
     */
    AddController(controller)
    {
        this.controllers.push(controller);
        controller.Link(this);
    }

    /**
     * `ITr2ControllerOwner::SetControllerVariable` (`ITr2ControllerOwner.h:12-14`): sets a variable on every controller the
     * avatar owns, each ignoring a name it lacks (`Tr2Controller.cpp:272-278`), as a space object hands its variables to
     * its controllers (`EveSpaceObject2.cpp:4284-4298`).
     * @param {string} name The variable's name.
     * @param {number} value Its value.
     * @returns {void}
     */
    SetControllerVariable(name, value)
    {
        for (let i = 0; i < this.controllers.length; i++) this.controllers[i].SetVariable(name, value);
    }

    /**
     * `ITr2ControllerOwner::HandleControllerEvent` (`ITr2ControllerOwner.h:21-23`): hands an event to every controller
     * the avatar owns, each running its handlers of that name while it plays (`Tr2Controller.cpp:280-293`), as a space
     * object hands its events to its controllers (`EveSpaceObject2.cpp:4310-4314`).
     * @param {string} name The event's name.
     * @returns {void}
     */
    HandleControllerEvent(name)
    {
        for (let i = 0; i < this.controllers.length; i++) this.controllers[i].HandleEvent(name);
    }

    /**
     * `ITr2ControllerOwner::GetBindingRoots` (`ITr2ControllerOwner.h:28-31`), Carbon's default: the avatar is the root
     * `Owner`, which a timeline's `Tr2ActionSetExternalControllerVariable` names to reach the avatar's variables.
     * @param {object} out The roots by name, written.
     * @returns {object} `out`.
     */
    GetBindingRoots(out)
    {
        out.Owner = this;
        return out;
    }

    /**
     * Pauses or resumes the avatar's animation: holds its animation time, as Carbon's updater holds its own
     * (`Tr2GrannyAnimation.cpp:2029-2046`), and hands the toggle on to its updater and to each timeline it owns
     * (`Tr2TimelineController::Pause`, `Resume`, `Tr2TimelineController.cpp:663-671`), as the updater hands it to its
     * layers. Resuming sets the offset to the time spent paused, as Carbon's does.
     *
     * Modelled on: Tr2GrannyAnimation::TogglePauseAnimations (trinity/trinity/Tr2GrannyAnimation.cpp:2029-2046)
     * @param {boolean} pause Whether to pause.
     * @returns {void}
     */
    TogglePauseAnimations(pause)
    {
        if (this._paused && !pause)
        {
            this._paused = false;
            this._totalPauseOffset = Tr2Renderer.GetAnimationTime() - this._pauseTime;
            this._pauseTime = 0;
        }
        else if (!this._paused && pause)
        {
            this._paused = true;
            this._pauseTime = Tr2Renderer.GetAnimationTime() - this._totalPauseOffset;
        }

        this.animationUpdater.TogglePauseAnimations(pause);
        for (let i = 0; i < this.controllers.length; i++)
        {
            const timeline = BeClasses.DynamicCast(this.controllers[i], Tr2TimelineController);
            if (timeline === null) continue;
            if (pause) timeline.Pause();
            else timeline.Resume();
        }
    }

    /**
     * The avatar's animation time, in seconds: the renderer's animation clock (`Tr2Renderer::GetAnimationTime`,
     * `Tr2Renderer.h:188`) less the time spent paused, or the time pausing held. Its movement actions keep time by it.
     *
     * Modelled on: Tr2GStateAnimation::GetAnimationTime (trinity/trinity/Tr2GStateAnimation.cpp:1255-1273)
     * Exposed there, private on `Tr2GrannyAnimation` (`Tr2GrannyAnimation.h:175, 237`).
     * @returns {number}
     */
    GetAnimationTime()
    {
        if (this._paused) return this._pauseTime;
        return Tr2Renderer.GetAnimationTime() - this._totalPauseOffset;
    }

    /**
     * Sets the value of the graph parameter a layer's weight is, by its parameters node and name (`Controls`,
     * `EmotionsAmount`): the `value` of that `Tr2GStateParameter` (`SetValue`), which `PrePhysicsUpdate` gives the layer
     * as its weight. Each layer's parameter is its own, so setting one leaves the others as they are. It does not write
     * the graph's own parameter set (`Tr2GStateAnimation.SetParameter`, `RequestParameterByName`), the other of
     * Carbon's two stores, which moves no layer weight here.
     *
     * Ours (extensions register: graph parameters give layer weights): Carbon finds a parameter object by its node and
     * name (`Tr2GStateAnimation::GetParameterObjectByName`, `Tr2GStateAnimation.cpp:118-128`, private) and sets it
     * (`Tr2GStateParameter::SetValue`, `Tr2GStateParameter.cpp:69-72`); this finds it among the parameters the layer
     * rows were paired with (`SetAnimationLayers`), so a node name two graphs share finds the layer's own.
     * @param {string} nodeName The parameters node's name.
     * @param {string} name The parameter's name.
     * @param {number} value The value.
     * @returns {void}
     * @throws {Error} For a node and name no layer's weight is.
     */
    SetParameterObjectValue(nodeName, name, value)
    {
        this._GetLayerParameter(nodeName, name).SetValue(value);
    }

    /**
     * The value of the graph parameter a layer's weight is, by its parameters node and name
     * (`SetParameterObjectValue`; `Tr2GStateParameter::GetValue`, `Tr2GStateParameter.cpp:34-37`).
     * @param {string} nodeName The parameters node's name.
     * @param {string} name The parameter's name.
     * @returns {number}
     * @throws {Error} For a node and name no layer's weight is.
     */
    GetParameterObjectValue(nodeName, name)
    {
        return this._GetLayerParameter(nodeName, name).GetValue();
    }

    /**
     * The parameter object paired with a layer (`_layerParameters`) by its parameters node and name: the first, in the
     * layer rows' order, as Carbon's lookup returns the first in its list (`Tr2GStateAnimation.cpp:118-128`).
     * @param {string} nodeName The parameters node's name.
     * @param {string} name The parameter's name.
     * @returns {Tr2GStateParameter}
     * @throws {Error} For a node and name no layer's weight is.
     */
    _GetLayerParameter(nodeName, name)
    {
        for (let i = 0; i < this._layerParameters.length; i++)
        {
            const parameter = this._layerParameters[i].parameter;
            if (parameter.GetNodeName() === nodeName && parameter.GetName() === name) return parameter;
        }
        throw new Error("Avatar animation: no layer's weight is the parameter " + nodeName + "/" + name);
    }

    /**
     * Keeps the sculpt zone highlight alive (`KeepAlive()`, since nothing may draw it), asks the doll whether
     * everything it holds is good (`CjsAvatarDoll.IsGood`: the use signal that renews its slot textures, its
     * composition's inputs and its notify links, and requests again what expired while nothing drew it), hands the frame to the doll
     * (which keeps the slots an edit is building alive, `CjsAvatarDoll.Update`), steps each registered updateable (`Update(realTime, simTime)`: the wall clock, as
     * `Tr2Controller.cpp:244` reads it, and the scene's time), so a parameter value one writes is a layer
     * weight this update, runs each graph instance's `PrePhysicsAnimation` with the avatar's transform, gives each
     * paired layer its parameter's value as its weight (`SetLayerWeight`, unclamped) while that parameter's graph
     * instance has `animationEnabled`, then runs Carbon's update (`Tr2SkinnedObject.cpp:60-80`), which samples the layers
     * and runs the pose modifier. A value a curve set writes in `PostPhysicsUpdate` is a weight from the next update.
     *
     * @adapted the doll is asked IsGood once per update, before and whether or not it is shown, not where batches are collected as Carbon's objects ask their resources (Tr2IntSkinnedObject.cpp:242-246): the doll's walk covers every slot and compose input, and collection runs once per batch type per view (3 x 5 a frame with shadows); the doll records its answer and each slot's, `SetLOD` holds out the slots not good, and nothing else is held back, so the composed targets keep their pixels while an input loads
     * @adapted the doll's work runs first: an edit's pending slots are kept alive and composed even while the skeleton is not good, where Carbon returns early (cpp:70-73)
     * @adapted the doll is handed the debug mode (`debugMode`, `CjsAvatarDoll.SetDebugMode`) before its work, as the avatar's (extensions register: the avatar's debug draw)
     * @adapted the controllers the avatar owns are updated here at full detail, after the doll and before the updateables and the updater's sample, so a clip a state plays samples this update, as a space object updates its controllers (EveSpaceObject2.cpp:654-657; extensions register: movement on Carbon's controllers)
     * @adapted the registered updateables are stepped here, after the doll and before the graph instances, as the avatar's (extensions register: the avatar's plugin doors); Carbon steps them in a controller's update (Tr2Controller.cpp:244, 257-268)
     * @adapted an updateable's simTime is the scene time the avatar is handed, which its layers and graph instances run on, where a controller reads BeOS's frame time (Tr2Controller.cpp:261)
     * @adapted the graph instances run and set the layer weights here, before the update period and skeleton tests, as the avatar's (extensions register: graph parameters give layer weights); Carbon runs a Tr2GStateAnimation as the object's one updater (cpp:75-78) and no Carbon code sets a layer weight from a parameter
     * @param {number} time Blue time in ticks.
     * @returns {void}
     */
    PrePhysicsUpdate(time)
    {
        if (this._sculptOverlay) this._sculptOverlay.KeepAlive();
        if (this._front)
        {
            // Once per frame, shown or not: asking renews everything the doll holds and requests again what expired.
            this._front.IsGood();
            this._front.SetDebugMode(this.debugMode);
            this._front.Update(time);
        }

        // Carbon's space object updates its controllers in its update (EveSpaceObject2.cpp:654-657); full detail.
        for (let i = 0; i < this.controllers.length; i++) this.controllers[i].Update(1);

        const updateables = this._updateables;
        if (updateables.length > 0)
        {
            const realTime = blue.os.GetActualTime();
            for (let i = 0; i < updateables.length; i++) updateables[i].Update(realTime, time);
        }

        for (let i = 0; i < this.gStateAnimations.length; i++) this.gStateAnimations[i].PrePhysicsAnimation(time, this.transform);

        for (let i = 0; i < this._layerParameters.length; i++)
        {
            const { layer, animation, parameter } = this._layerParameters[i];
            if (animation.animationEnabled) this.animationUpdater.SetLayerWeight(layer, parameter.value);
        }

        super.PrePhysicsUpdate(time);
    }

    /**
     * What graph `Destruct` does for the avatar: ends its sculpt zone highlight, which takes its copies off the doll
     * first, then the doll it holds, which drops its notify links; unlinks its controllers, which stops them and lets
     * their actions leave the avatar (`Tr2Controller::Unlink`, `Tr2Controller.cpp:158-195`); empties its updateables and its pose
     * modifier's producers, which are the plugins' and are not ended, and ends the pose modifier, which unhooks it
     * from the updater (`CjsAvatarPoseModifier.OnDestruct`); then its animation updater, once the avatar is
     * no longer one of its notify targets, which drops the updater's links to its skeleton and clips, and its graph
     * instances. The avatar holds the only reference to the updater and the graph instances the factory hands it, and Carbon's
     * `m_animationUpdater` is a counted reference whose last holder ends it (`Tr2SkinnedObject.h:153`). The avatar is ours, so its teardown is `OnDestruct`, not a ported
     * `_Destructor` (source-style.md § Teardown hooks).
     * @param {object} [options] The graph's destruct options, handed on.
     * @returns {boolean} The base's answer.
     */
    OnDestruct(options)
    {
        if (this._sculptOverlay) this._sculptOverlay.Destruct();
        this._sculptOverlay = null;

        if (this._front) this._front.Destruct();
        this._front = null;

        for (let i = 0; i < this.controllers.length; i++) this.controllers[i].Unlink();
        this.controllers.length = 0;

        // The plugins are not the avatar's: both lists are emptied, and the pose modifier ends, unhooked.
        this._updateables = [];
        if (this.poseModifier) this.poseModifier.Destruct();
        this.poseModifier = null;

        if (this.animationUpdater)
        {
            this.animationUpdater.RemoveNotifyTarget(this);
            this.animationUpdater.Destruct();
        }
        this.animationUpdater = null;
        this._animationLayers = [];
        this._animationNames = [];

        for (const animation of this.gStateAnimations) animation.Destruct();
        this.gStateAnimations.length = 0;
        this._layerParameters = [];
        return super.OnDestruct(options);
    }


  /**
   * Reads one named controller variable.
   *
   * @adapted Returns a value or null in place of Carbon's boolean plus float output.
   * @param {string} _name The variable's name.
   * @returns {number|null} Its value, or null when no controller exposes it.
   * @carbon
   * @delegates ITr2ControllerOwner#GetControllerValueByName
   */
  GetControllerValueByName(_name)
  {
    return ITr2ControllerOwner.prototype.GetControllerValueByName.call(this, _name);
  }

  /**
   * Starts every controller this object owns.
   *
   * @implemented
   * @carbon
   * @returns {void}
   * @delegates ITr2ControllerOwner#StartControllers
   */
  StartControllers()
  {
    return ITr2ControllerOwner.prototype.StartControllers.call(this);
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

    /**
     * Releases components it published itself; it published none beyond what the registry drops.
     *
     * @implemented
     * @returns {void}
     * @delegates EveEntity#UnRegisterComponents
     */
    UnRegisterComponents()
    {
        return EveEntity.prototype.UnRegisterComponents.call(this);
    }

    /** Scratch slots, written before they are read. */
    static scratch = {
        vec3_0: vec3.create(),
        vec3_1: vec3.create(),
        vec4_0: vec4.create()
    };
}
