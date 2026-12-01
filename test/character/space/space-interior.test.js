// Characters in a space scene (avatar shaders plan, item 6.5): `CjsSpaceInterior` is an `IEveSpaceObject2` an
// `EveSpaceScene` holds in `objects`. It updates the avatars it holds as the interior scene does, culls them against the
// space scene's frustum, and hands the visible ones to the scene as renderables, so the space batch lists
// (`createSpaceSceneDriver`'s) collect their batches (step 1). While it holds an avatar, the avatar writes the space
// per-object layout with last frame's palette and world and the interior's SH lighting, and its area effects resolve
// through its store, whose parent is the interior's (step 2); outside one, the avatar's per-object data is the
// interior scene's, which interior picking reads. While held, it sorts among transparents by its distance from the
// camera, and the interior, an entity as EveSwarm is, registers it in the scene's registry as a shadow caster that
// draws into the sun cascades; the interior picks its avatars' models in its update, so a space pick changes none
// (step 3).
//
// Not tested here: the Depth prepass, which needs the avatar routed to the space entries (plan item 6.6), as does an
// effect that declares `CharacterSpaceSceneData` (the shipped avatar effects do not, so the chain is tested where the
// effect's constant mapping looks: its store's `FindVariable`); an Incarna cell from real content (the cell cases mock
// their members' calls).
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the avatar test reads the character content
// through tools-core's service and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510). Its
// setup is part-failure.test.js's.
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatar, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsSpaceInterior, CjsSpacePerAreaDataSkinned,
    CjsSpacePerObjectDataSkinned, Tr2IntSkinnedObject, Tr2InteriorCell, Tr2InteriorLightSet, Tr2InteriorScene, Tr2InteriorStatic,
    Tr2PerAreaDataSkinned, Tr2PerObjectDataSkinned
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import {
    EveComponentType, EveSpaceScene, IEveSpaceObject2ParentData, Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer,
    Tr2VariableStore, TriDevice, TriFrustum, TriViewport, trinity
} from "../../../npm/dist/trinity/index.js";
import { Tr2GpuResourcePool, Tr2ShadowMap } from "../../../npm/dist/trinity/core/index.js";
import { ShadowQuality, Tr2RenderReason } from "../../../npm/dist/trinity/generated/trinityCore/enums.js";
import { PixelFormat, Tr2GpuUsage } from "../../../npm/dist/global/consts/renderContext/index.js";
import { TriRenderBatchAccumulator } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { createSpaceSceneDriver } from "../../../npm/dist/core/scene/createSpaceSceneDriver.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";
import { vec4 } from "../../../npm/dist/global/math/vec4.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const skip = resources.skip ?? false;

const SECOND = 10000000;

/** Blue ticks per frame, at 30 frames a second. */
const FRAME = SECOND / 30;

const { TRIBATCHTYPE_OPAQUE: OPAQUE, TRIBATCHTYPE_TRANSPARENT: TRANSPARENT } = TriBatchType;

let index = null;

/**
 * Blue's services reading the character content from tools-core, for one test; they are put back after it.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<void>}
 */
async function Content(t)
{
    index ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
}

/**
 * Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs` (part-failure.test.js's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }}
 */
function Device(t)
{
    const oldResources = TriDevice._resourcesRegistered, oldGenerations = TriDevice._registeredGenerations;
    const previousActiveTime = TriDevice.activeTime, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice._resourcesRegistered = [];
    TriDevice._registeredGenerations = [];
    TriDevice.activeTime = 1000 * SECOND;

    const al = new Tr2RenderContextALStub();
    al.CreateDevice({ mode: { width: 64, height: 64 } });
    context.SetRenderContextAL(al);
    t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
    Tr2Renderer.prepareDeviceResources();

    const jobs = new Tr2RenderJobs();
    const device = new TriDevice();
    device.SetRenderJobs(jobs);
    trinity.device = device;
    t.after(() =>
    {
        trinity.device = previousDevice;
        context.SetRenderContextAL(previousAL);
        TriDevice.activeTime = previousActiveTime;
        TriDevice._resourcesRegistered = oldResources;
        TriDevice._registeredGenerations = oldGenerations;
    });
    return { device, context, jobs };
}

/**
 * A camera at `eye` looking at `target`, y up: its view and projection, and the frustum the space scene is stamped
 * with (scene-drive.test.js's).
 * @param {number[]} eye The eye.
 * @param {number[]} target The point looked at.
 * @returns {{ view: mat4, projection: mat4, frustum: TriFrustum }}
 */
function Camera(eye, target)
{
    const view = mat4.lookAt(mat4.create(), eye, target, [ 0, 1, 0 ]);
    const projection = mat4.perspectiveZO(mat4.create(), 0.9, 1, 0.1, 100);
    const viewport = new TriViewport();
    viewport.__init__(0, 0, 64, 64);
    const frustum = new TriFrustum();
    frustum.DeriveFrustum(view, vec3.fromValues(eye[0], eye[1], eye[2]), projection, viewport);
    return { view, projection, frustum };
}

/**
 * One device tick and one frame of the render jobs, which compose the doll (part-failure.test.js's).
 * @param {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }} gpu The device, context and render jobs.
 * @returns {void}
 */
function RenderFrame({ device, context, jobs })
{
    device._PreparePendingResources();
    Tr2Renderer.BeginFrame();
    Tr2Renderer.BeginRenderContext();
    try { jobs.Run(0, 0, context); }
    finally
    {
        Tr2Renderer.EndRenderContext();
        Tr2Renderer.EndFrame();
    }
}

/**
 * One frame of a space driver's drive (EveSpaceScene.js's driver-order contract, steps 1-7): the camera on the
 * renderer, the frustum stamped, the scene's update (the interior's `UpdateSyncronous`), its visibility (the
 * interior's `UpdateVisibility`, which asks each avatar for its model), then the render jobs.
 * @param {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }} gpu The device, context and render jobs.
 * @param {EveSpaceScene} scene The scene.
 * @param {{ view: mat4, projection: mat4, frustum: TriFrustum }} camera The camera.
 * @param {number} frame The frame number.
 * @returns {Promise<void>}
 */
async function Frame(gpu, scene, camera, frame)
{
    gpu.device.animationTime = frame / 30;
    gpu.device._PreparePendingResources();
    Tr2Renderer.SetViewTransform(camera.view);
    Tr2Renderer.SetProjectionTransform(camera.projection);
    scene.StampFrameContext({ frustum: camera.frustum });
    scene.Update(frame * FRAME, frame * FRAME);
    scene.UpdateVisibility(Tr2Renderer.GetInverseViewTransform());
    RenderFrame(gpu);
    await new Promise(resolve => setTimeout(resolve, 5));
}

/**
 * The default male, its first doll good and composed before any scene draws it (part-failure.test.js's order).
 * @param {import("node:test").TestContext} t The test.
 * @param {{ device: TriDevice, context: object, jobs: Tr2RenderJobs }} gpu The device, context and render jobs.
 * @returns {Promise<object>} The avatar, ended after the test.
 */
async function LoadAvatar(t, gpu)
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);

    const avatar = await controller.LoadDefault("male");
    t.after(() => avatar.Destruct());

    const doll = avatar.GetFrontDoll();
    for (let i = 0; i < 12000 && !doll.IsGood(); i++)
    {
        gpu.device._PreparePendingResources();
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    for (let i = 0; i < 6000 && !(gpu.jobs.once.length === 0 && doll.marked.size === 0); i++)
    {
        doll.Update(0);
        RenderFrame(gpu);
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    return avatar;
}

/**
 * A stand-in constant buffer that keeps the bytes uploaded to it, as the AL's mapped buffer hands them.
 * @returns {object} The buffer; `bytes` is what it holds.
 */
function ConstantBuffer()
{
    return {
        bytes: null,
        IsValid() { return this.bytes !== null; },
        GetSize() { return this.bytes === null ? 0 : this.bytes.byteLength; },
        Create__Size(size) { this.bytes = new Uint8Array(size); return 0; },
        Lock() { return { result: 0, data: this.bytes }; },
        Unlock() {}
    };
}

/**
 * Uploads per-object data to stand-in vertex and pixel buffers, for both stages.
 * @param {object} data The per-object or per-area data.
 * @returns {{ vs: Float32Array|null, ps: Float32Array|null, bound: Array<number[]> }} The floats each stage holds, and
 *   each binding as [stage, register].
 */
function Upload(data)
{
    const buffers = [ ConstantBuffer(), ConstantBuffer() ], bound = [];
    data.SetPerObjectDataToDevice(buffers, 0b11, { SetConstants: (_buffer, stage, register) => bound.push([ stage, register ]) });
    const floats = buffer => buffer.bytes === null ? null : new Float32Array(buffer.bytes.buffer);
    return { vs: floats(buffers[0]), ps: floats(buffers[1]), bound };
}

/**
 * A stand-in mesh area: what `CreatePerAreaData` asks of one.
 * @param {number[]|null} mapping Each of the area's joints' animation-rig bone, or null for an area with no mapping.
 * @returns {object} The area.
 */
function MeshArea(mapping)
{
    return {
        GetJointMappingAnimRig: () => mapping === null ? null : Uint32Array.from(mapping),
        GetJointCount: () => mapping === null ? 0 : mapping.length
    };
}

/**
 * A doll stand-in that records the stores its area effects are bound to (`CjsAvatarDoll.SetVariableStore`).
 * @param {Array} calls Receives each bound store.
 * @returns {object} The doll.
 */
function RecordingDoll(calls)
{
    return { model: null, SetVariableStore: store => calls.push(store) };
}

/**
 * The effect of the first area of the doll's model that has one.
 * @param {object} avatar The avatar.
 * @returns {object} The effect.
 */
function FirstAreaEffect(avatar)
{
    for (const mesh of avatar.GetFrontDoll().model.meshes)
    {
        for (const area of mesh.GetAllAreas()) if (area.effect !== null) return area.effect;
    }
    throw new Error("the doll's model has no area effect");
}

/**
 * The per-area data an avatar's opaque batches are made with, each with its mesh area: what `GetBatches` asks the
 * per-object data for (`CreatePerAreaData`), then fills.
 * @param {object} avatar The avatar.
 * @param {object} perObjectData Its per-object data.
 * @param {object} accumulator The accumulator the batches go to.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Array<{ area: object, data: object }>}
 */
function AreasOf(avatar, perObjectData, accumulator, t)
{
    const create = t.mock.method(perObjectData, "CreatePerAreaData");
    avatar.GetBatches(accumulator, OPAQUE, perObjectData);
    const areas = create.mock.calls.map(call => ({ area: call.arguments[0], data: call.result }));
    create.mock.restore();
    return areas;
}

/**
 * How many batches of one type an avatar gives on its own, into a fresh accumulator.
 * @param {object} avatar The avatar.
 * @param {number} batchType A TriBatchType.
 * @param {object} context The render context, whose pool leases the per-object data.
 * @returns {number}
 */
function OwnBatchCount(avatar, batchType, context)
{
    const accumulator = new TriRenderBatchAccumulator().SetTriPoolAllocator(context.GetTriPoolAllocator());
    avatar.GetBatches(accumulator, batchType, avatar.GetPerObjectData(accumulator));
    return accumulator.GetBatchCount();
}

test("an EveSpaceScene takes the interior in its objects; empty, it sits at the origin with no box", t =>
{
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());
    const interior = new CjsSpaceInterior();

    assert.equal(scene.objects.Append(interior), true, "admitted as an IEveSpaceObject2");
    assert.equal(scene.objects[0], interior);

    const transform = mat4.fromTranslation(mat4.create(), [ 1, 2, 3 ]);
    interior.GetLocalToWorldTransform(transform);
    assert.deepEqual(Array.from(transform), Array.from(mat4.create()), "the identity");
    assert.equal(interior.GetBoundingSphere(vec4.create()), false);
    assert.equal(interior.GetLocalBoundingBox(vec3.create(), vec3.create()), false);
    const centre = vec3.fromValues(1, 2, 3);
    interior.GetModelCenterWorldPosition(centre);
    assert.deepEqual(Array.from(centre), [ 0, 0, 0 ]);
    assert.deepEqual(interior.GetRenderables__Impostors([], null), []);
});

test("cells update before the dynamics, their statics in the frustum are drawn, and their box is the interior's", t =>
{
    // Incarna's order (Interior/Tr2InteriorScene.cpp:357-427 at trinity 24d033fa~1); the members' own calls are mocked.
    const interior = new CjsSpaceInterior();
    const cell = new Tr2InteriorCell();
    const inside = new Tr2InteriorStatic(), outside = new Tr2InteriorStatic();
    const dynamic = new Tr2IntSkinnedObject();
    const calls = [];
    t.mock.method(cell, "UpdateBoundingBox", () => calls.push([ "box" ]));
    t.mock.method(cell, "Update", time => calls.push([ "cell", time ]));
    t.mock.method(cell, "GetBoundingBox", (min, max) => { vec3.set(min, 0, 0, 4); vec3.set(max, 2, 1, 6); return true; });
    t.mock.method(dynamic, "PrePhysicsUpdate", time => calls.push([ "pre", time ]));
    t.mock.method(dynamic, "PostPhysicsUpdate", (time, physics) => calls.push([ "post", time, physics ]));
    t.mock.method(dynamic, "SetLOD", frustum => calls.push([ "lod", frustum ]));
    t.mock.method(dynamic, "IsInFrustum", () => false);
    t.mock.method(dynamic, "GetWorldBoundingBox", (min, max) => { vec3.set(min, -1, -1, -1); vec3.set(max, 1, 1, 1); return true; });
    // A plain Tr2IntSkinnedObject is no avatar: it is given the two calls the interior makes of an avatar.
    dynamic.AdvanceFrame = () => calls.push([ "advance" ]);
    dynamic.SetSpaceObjectParent = parent => calls.push([ "parent", parent ]);
    t.mock.method(inside, "IsInFrustum", () => true);
    t.mock.method(outside, "IsInFrustum", () => false);
    cell.statics.Append(inside);
    cell.statics.Append(outside);
    interior.cells.Append(cell);
    interior.AddDynamic(dynamic);
    assert.deepEqual(calls, [ [ "parent", interior ] ], "the dynamic is handed its holder");
    assert.equal(dynamic.variableStore.GetParentVariableStore(), interior.variableStore, "and its store the interior's as parent");

    calls.length = 0;
    const frustum = new TriFrustum();
    const context = { GetTime: () => 7 * FRAME, GetFrustum: () => frustum };
    interior.UpdateSyncronous(context);
    assert.deepEqual(calls, [ [ "advance" ], [ "box" ], [ "cell", 7 * FRAME ], [ "pre", 7 * FRAME ], [ "post", 7 * FRAME, null ], [ "lod", frustum ] ],
        "last, each dynamic picks its model from the update context's frustum");

    calls.length = 0;
    interior.UpdateVisibility(context, null);
    assert.deepEqual(calls, [], "the visibility only tests the frustum");
    assert.deepEqual(interior.GetRenderables__Impostors([], null), [ inside ], "the cell's static in the frustum, not the one outside");

    const min = vec3.create(), max = vec3.create();
    assert.equal(interior.GetLocalBoundingBox(min, max), true);
    assert.deepEqual([ ...min, ...max ], [ -1, -1, -1, 2, 1, 6 ], "the union of the cell's box and the dynamic's");
});

test("an avatar in the interior draws in the space scene's batch lists while in the frustum, and leaves them when culled or removed", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const avatar = await LoadAvatar(t, gpu);
    const doll = avatar.GetFrontDoll();
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());
    const driver = createSpaceSceneDriver();
    driver.scene = scene;
    const batchManager = driver.GetBatchManager();

    const interior = new CjsSpaceInterior();
    interior.AddDynamic(avatar);
    interior.AddDynamic(avatar);
    assert.deepEqual(Array.from(interior.dynamics), [ avatar ], "a dynamic is held once");
    assert.equal(scene.objects.Append(interior), true);

    // In front of the avatar, which stands at the origin facing +z, about two metres tall.
    const facing = Camera([ 0, 1, 4 ], [ 0, 1, 0 ]);
    let frame = 0;
    for (let i = 0; i < 12000 && (frame === 0 || doll.IsUpdatePending()); i++) await Frame(gpu, scene, facing, ++frame);
    assert.equal(doll.IsUpdatePending(), false, "the doll's build is in");

    await Frame(gpu, scene, facing, ++frame);
    const renderables = scene.GetRenderables([], gpu.context);
    assert.deepEqual(renderables, [ avatar ], "the interior hands the scene its visible avatar");

    const map = batchManager.Collect(renderables, undefined, gpu.context);
    const opaque = OwnBatchCount(avatar, OPAQUE, gpu.context);
    assert.ok(opaque > 0, "the avatar has opaque batches");
    assert.equal(map.GetAccumulator(OPAQUE).GetBatchCount(), opaque, "the space OPAQUE list holds the avatar's");
    assert.equal(avatar.HasTransparentBatches(), true, "the default male's hair is transparent");
    const transparent = OwnBatchCount(avatar, TRANSPARENT, gpu.context);
    assert.ok(transparent > 0);
    assert.equal(map.GetAccumulator(TRANSPARENT).GetBatchCount(), transparent, "the space TRANSPARENT list holds the avatar's");

    // The interior's box is the avatar's.
    const min = vec3.create(), max = vec3.create(), avatarMin = vec3.create(), avatarMax = vec3.create();
    assert.equal(avatar.GetWorldBoundingBox(avatarMin, avatarMax), true);
    assert.equal(interior.GetLocalBoundingBox(min, max), true);
    assert.deepEqual([ ...min, ...max ], [ ...avatarMin, ...avatarMax ]);

    // Looking away, the avatar is outside the frustum: no renderables, and the space lists hold none of its batches.
    const away = Camera([ 0, 1, 4 ], [ 0, 1, 8 ]);
    await Frame(gpu, scene, away, ++frame);
    assert.deepEqual(interior.GetRenderables__Impostors([], null), [], "culled");
    const culled = batchManager.Collect(scene.GetRenderables([], gpu.context), undefined, gpu.context);
    assert.equal(culled.GetAccumulator(OPAQUE).GetBatchCount(), 0);

    // Removed, it is gone though the camera faces it again.
    interior.RemoveDynamic(avatar);
    assert.equal(interior.dynamics.length, 0);
    await Frame(gpu, scene, facing, ++frame);
    assert.deepEqual(scene.GetRenderables([], gpu.context), []);
});

test("the space per-object data fills CharacterSkinnedObjectDataVS's 427 registers and CharacterObjectDataPS", () =>
{
    const object = new CjsSpacePerObjectDataSkinned();
    const current = Float32Array.from({ length: 3 * 12 }, (_, i) => 100 + i);
    const last = Float32Array.from({ length: 3 * 12 }, (_, i) => 200 + i);
    const sh = Float32Array.from({ length: 7 * 4 }, (_, i) => 300 + i);
    const world = mat4.fromTranslation(mat4.create(), [ 1, 2, 3 ]);
    const lastWorld = mat4.fromTranslation(mat4.create(), [ 4, 5, 6 ]);
    object.SetSkinningMatrices(3, current);
    object.SetLastSkinningMatrices(last);
    object.SetWorldMatrix(world);
    object.SetLastWorldMatrix(lastWorld);
    object.SetShLighting(sh);
    object.SetHasSkeleton(true);

    // An area whose joints 0 and 1 are the rig's 2 and 0: last frame's remapped by the per-object data, then the
    // current ones as GetBatches remaps them.
    const area = object.CreatePerAreaData(MeshArea([ 2, 0 ]));
    assert.equal(area.constructor, CjsSpacePerAreaDataSkinned);
    area.SetJointCount(2);
    area.SetJointTransform(0, object.GetSkinningMatrix(2));
    area.SetJointTransform(1, object.GetSkinningMatrix(0));
    area.SetPerObjectData(object);

    const { vs, ps, bound } = Upload(area);
    const registers = (first, count) => Array.from(vs.subarray(first * 4, (first + count) * 4));
    assert.equal(vs.length, 427 * 4, "427 registers");
    assert.deepEqual(registers(0, 6), [ ...current.subarray(24, 36), ...current.subarray(0, 12) ], "the area's joints from 0");
    assert.deepEqual(registers(207, 4), Array.from(world), "the world transform at 207");
    assert.deepEqual(registers(211, 1), [ 0, 0, 0, 0 ], "211 unwritten");
    assert.deepEqual(registers(212, 4), Array.from(mat4.create()), "Carbon's mirror at 212");
    assert.deepEqual(registers(216, 6), [ ...last.subarray(24, 36), ...last.subarray(0, 12) ], "last frame's joints from 216");
    assert.deepEqual(registers(423, 4), Array.from(lastWorld), "last frame's world at 423");
    assert.deepEqual(Array.from(ps), Array.from(sh), "the SH lighting, the whole pixel buffer");
    assert.deepEqual(bound, [ [ 0, 3 ], [ 1, 4 ] ], "bound at the per-object vertex and pixel registers");
    assert.deepEqual(Array.from(object.GetLastSkinningMatrix(0xffffffff)), [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0 ], "an unbound joint is the identity");
});

test("an area's last joints are remapped where the model has a skeleton and the area a mapping, and the identity otherwise", () =>
{
    // Tr2IntSkinnedObject::GetBatches's condition for the current ones (Tr2IntSkinnedObject.cpp:285).
    const object = new CjsSpacePerObjectDataSkinned();
    const last = Float32Array.from({ length: 3 * 12 }, (_, i) => 200 + i);
    object.SetSkinningMatrices(3, Float32Array.from({ length: 3 * 12 }, (_, i) => 100 + i));
    object.SetLastSkinningMatrices(last);
    const identity = joints => Array.from({ length: joints }, () => [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0 ]).flat();
    const lastJoints = data => Array.from(data.GetLastMatrices());
    const all = object.CreatePerAreaData(MeshArea(null)).GetLastMatrices().length / 12;

    object.SetHasSkeleton(true);
    const mapped = object.CreatePerAreaData(MeshArea([ 2, 0 ]));
    assert.deepEqual(lastJoints(mapped).slice(0, 2 * 12), [ ...last.subarray(24, 36), ...last.subarray(0, 12) ], "a skeleton and a mapping: remapped");
    assert.deepEqual(lastJoints(object.CreatePerAreaData(MeshArea(null))), identity(all), "no mapping: the identity for every joint");

    object.SetHasSkeleton(false);
    assert.deepEqual(lastJoints(object.CreatePerAreaData(MeshArea([ 2, 0 ]))), identity(all), "a mapping but no skeleton: the identity for every joint");
});

test("the interior samples SH lighting at its members' sphere and hands it down by reference", t =>
{
    const interior = new CjsSpaceInterior();
    const asked = [];
    const manager = {
        GetLighting(position, intensity, radius, out)
        {
            asked.push([ position[0], position[1], position[2], intensity, radius ]);
            for (let i = 0; i < out.length; i++) out[i] = i + 1;
            return out;
        }
    };
    interior.UpdateShLighting(manager, null);
    assert.deepEqual(asked, [], "no member, no sphere, no lighting");

    const dynamic = new Tr2IntSkinnedObject();
    dynamic.SetSpaceObjectParent = () => {};
    t.mock.method(dynamic, "GetWorldBoundingBox", (min, max) => { vec3.set(min, 0, 0, 0); vec3.set(max, 2, 4, 4); return true; });
    interior.AddDynamic(dynamic);
    interior.UpdateShLighting(manager, null);
    const sphere = vec4.create();
    interior.GetBoundingSphere(sphere);
    assert.deepEqual(asked, [ [ 1, 2, 2, 1, sphere[3] * 0.3 ] ], "at the sphere's centre, full intensity, Carbon's cutoff");

    const parentData = interior.GetParentData(new IEveSpaceObject2ParentData());
    assert.deepEqual(Array.from(parentData.transform), Array.from(mat4.create()));
    assert.deepEqual(Array.from(parentData.shLighting), Array.from({ length: 28 }, (_, i) => i + 1));
    interior.ClearShLighting();
    assert.deepEqual(Array.from(parentData.shLighting), new Array(28).fill(0), "handed by reference");
});

test("a cell in cells resolves through the interior's store, and through the global store once it leaves", t =>
{
    const interior = new CjsSpaceInterior();
    const cell = new Tr2InteriorCell();
    const piece = new Tr2InteriorStatic();
    cell.statics.Append(piece);
    const bind = t.mock.method(piece, "BindLowLevelShaders");

    interior.cells.Append(cell);
    assert.equal(cell.variableStore.GetParentVariableStore(), interior.variableStore);
    assert.equal(bind.mock.callCount(), 1, "its statics' effects map again");

    interior.cells.Remove(0);
    assert.equal(cell.variableStore.GetParentVariableStore(), Tr2VariableStore.globalStore());
    assert.equal(bind.mock.callCount(), 2);
});

test("cells and avatars are set up however they join the lists, and torn down however they leave", t =>
{
    const interior = new CjsSpaceInterior(), global = Tr2VariableStore.globalStore();
    const Member = () =>
    {
        const cell = new Tr2InteriorCell(), piece = new Tr2InteriorStatic();
        cell.statics.Append(piece);
        const avatar = new CjsAvatar(), dollStores = [];
        avatar.SetFrontDoll(RecordingDoll(dollStores));
        return { cell, bind: t.mock.method(piece, "BindLowLevelShaders"), avatar, dollStores };
    };
    const Held = (member, held) =>
    {
        const store = held ? interior.variableStore : global;
        assert.equal(member.cell.variableStore.GetParentVariableStore(), store, "the cell's store's parent");
        assert.equal(member.avatar.variableStore.GetParentVariableStore(), store, "the avatar's store's parent");
        assert.equal(member.dollStores.at(-1), held ? member.avatar.variableStore : null, "the store the avatar's doll binds");
    };

    // Appended, then cleared.
    const one = Member();
    interior.cells.Append(one.cell);
    interior.dynamics.Append(one.avatar);
    Held(one, true);
    assert.equal(one.bind.mock.callCount(), 1);
    interior.cells.Clear();
    interior.dynamics.Clear();
    Held(one, false);
    assert.equal(one.bind.mock.callCount(), 2);
    assert.deepEqual(one.dollStores, [ one.avatar.variableStore, null ]);

    // Read from values (the graph's list write: Remove(-1), a quiet fill, then LOADFINISHED), then cleared by the
    // next read, which leaves the lists empty.
    const two = Member(), three = Member();
    interior.cells.ReplaceItems([ two.cell, three.cell ]);
    interior.dynamics.ReplaceItems([ two.avatar, three.avatar ]);
    Held(two, true);
    Held(three, true);
    interior.cells.ReplaceItems([]);
    interior.dynamics.ReplaceItems([]);
    Held(two, false);
    Held(three, false);
    assert.equal(two.bind.mock.callCount(), 2);
    assert.deepEqual(three.dollStores, [ three.avatar.variableStore, null ]);
});

test("a held avatar's new front doll resolves through its store, and the doll it showed through the global store again", () =>
{
    const avatar = new CjsAvatar();
    const calls = [];
    const Doll = name => ({ model: null, SetVariableStore: store => calls.push([ name, store ]) });
    const first = Doll("first"), second = Doll("second");

    avatar.SetFrontDoll(first);
    assert.deepEqual(calls, [], "unheld, nothing binds");

    const interior = new CjsSpaceInterior();
    interior.AddDynamic(avatar);
    assert.deepEqual(calls, [ [ "first", avatar.variableStore ] ]);

    calls.length = 0;
    avatar.SetFrontDoll(second);
    assert.deepEqual(calls, [ [ "first", null ], [ "second", avatar.variableStore ] ], "the swap moves the binding");

    calls.length = 0;
    avatar.SetFrontDoll(second);
    assert.deepEqual(calls, [], "the same doll again binds nothing");

    interior.RemoveDynamic(avatar);
    assert.deepEqual(calls, [ [ "second", null ] ]);
});

test("a held avatar sorts by its distance from the camera, unheld by 0, and the space TRANSPARENT list takes two back to front", t =>
{
    // EveSpaceObject2::GetSortValue's distance (EveSpaceObject2.cpp:1219-1224) while held; Tr2SkinnedObject's 0
    // otherwise (Tr2SkinnedObject.h:116-119). Each avatar's batches are mocked: the order the list asks is the test.
    const eye = vec3.fromValues(0, 0, 10);
    t.mock.method(Tr2Renderer, "GetViewPosition", () => eye);
    const near = new CjsAvatar(), far = new CjsAvatar();
    near.SetFrontDoll(RecordingDoll([]));
    far.SetFrontDoll(RecordingDoll([]));
    near.SetPosition(vec3.fromValues(0, 3, 6));
    far.SetPosition(vec3.fromValues(6, 0, 2));
    assert.equal(near.GetSortValue(), 0, "unheld, Tr2SkinnedObject's");
    assert.equal(far.GetSortValue(), 0);

    const interior = new CjsSpaceInterior();
    interior.AddDynamic(far);
    interior.AddDynamic(near);
    assert.equal(near.GetSortValue(), 5, "held, the view position's distance to its translation");
    assert.equal(far.GetSortValue(), 10);

    // Handed far first: unsorted, the back-to-front walk would ask the near one first.
    const asked = [];
    for (const [ name, avatar ] of [ [ "near", near ], [ "far", far ] ])
    {
        t.mock.method(avatar, "HasTransparentBatches", () => true);
        t.mock.method(avatar, "GetPerObjectData", () => ({}));
        t.mock.method(avatar, "GetBatches", (batches, batchType) => { if (batchType === TRANSPARENT) asked.push([ name, batches ]); });
    }
    const map = createSpaceSceneDriver().GetBatchManager().Collect([ far, near ], undefined, null);
    assert.deepEqual(asked.map(([ name ]) => name), [ "far", "near" ], "back to front");
    for (const [ , batches ] of asked) assert.equal(batches, map.GetAccumulator(TRANSPARENT), "into the space TRANSPARENT list");

    interior.RemoveDynamic(near);
    assert.equal(near.GetSortValue(), 0, "removed, 0 again");
});

test("in a scene's registry the interior's avatars are shadow casters, as they join and leave, and none once it leaves", t =>
{
    // EveSwarm's shape: the container registers its renderables (EveSwarm.cpp:923, :962, :1000-1030), each of which
    // registers itself as a caster (EveSwarmRenderable::RegisterComponents, cpp:306-313).
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());
    const registry = scene.componentRegistry;
    const casters = () => new Set(registry.GetComponents(EveComponentType.ShadowCaster));
    const Avatar = () =>
    {
        const avatar = new CjsAvatar();
        avatar.SetFrontDoll(RecordingDoll([]));
        return avatar;
    };
    const interior = new CjsSpaceInterior(), one = Avatar(), two = Avatar(), three = Avatar();
    interior.AddDynamic(one);
    interior.AddDynamic(two);
    assert.equal(one.IsInRegistry(), false, "outside a scene, in no registry");

    assert.equal(scene.objects.Append(interior), true);
    assert.equal(interior.GetComponentRegistry(), registry, "the scene registers the interior");
    assert.deepEqual(casters(), new Set([ one, two ]), "and the interior its avatars, each a caster");

    interior.AddDynamic(three);
    assert.deepEqual(casters(), new Set([ one, two, three ]), "one that joins while it is registered");
    interior.RemoveDynamic(one);
    assert.equal(one.IsInRegistry(), false, "one that leaves leaves the registry");
    assert.deepEqual(casters(), new Set([ two, three ]));

    scene.objects.Remove(0);
    assert.equal(interior.IsInRegistry(), false);
    assert.equal(two.IsInRegistry(), false);
    assert.deepEqual(casters(), new Set(), "none once the interior leaves the scene");
});

test("a held avatar casts when its world box's sphere is in the shadow frustum and covers more than 15 pixels", t =>
{
    // EveSwarmRenderable::IsCastingShadow (EveSwarm.cpp:242-267), with the avatar's own sphere.
    const avatar = new CjsAvatar();
    avatar.SetFrontDoll(RecordingDoll([]));
    t.mock.method(avatar, "GetWorldBoundingBox", (min, max) => { vec3.set(min, -1, 0, -1); vec3.set(max, 1, 2, 1); return true; });
    const spheres = [];
    let visible = true, pixels = 20;
    const shadowFrustum = {
        IsVisible: (_camera, sphere) => { spheres.push(Array.from(sphere)); return visible; },
        GetSizeInShadow: () => pixels
    };
    const { TR2RENDERREASON_NORMAL: NORMAL, TR2RENDERREASON_REFLECTION: REFLECTION } = Tr2RenderReason;
    const size = [ -1 ];

    assert.equal(avatar.IsCastingShadow__ShadowFrustum(null, shadowFrustum, NORMAL, size), false, "unheld, it casts nothing");
    assert.deepEqual(spheres, []);

    new CjsSpaceInterior().AddDynamic(avatar);
    assert.equal(avatar.IsCastingShadow__ShadowFrustum(null, shadowFrustum, NORMAL, size), true);
    assert.equal(size[0], 20, "its size in the shadow");
    assert.deepEqual(spheres, [ [ 0, 1, 0, Math.fround(Math.sqrt(12) / 2) ] ], "the sphere around its world box");
    assert.equal(avatar.IsCastingShadow__ShadowFrustum(null, shadowFrustum, REFLECTION, size), false, "not for a reflection");

    pixels = 15;
    assert.equal(avatar.IsCastingShadow__ShadowFrustum(null, shadowFrustum, NORMAL, size), false, "15 pixels or fewer");
    visible = false;
    assert.equal(avatar.IsCastingShadow__ShadowFrustum(null, shadowFrustum, NORMAL, size), false);
    assert.equal(size[0], 0, "outside the shadow frustum, no size");
});

test("the interior's update picks each avatar's model once; a space pick shows or hides no slot and puts in no edit", t =>
{
    // Carbon's interior picks its dynamics' models for the frame (Tr2InteriorScene.cpp:521-548), never for a pick; the
    // space pick runs each object's visibility with its own frustum (EveSpaceScene.cpp:3811-3834).
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());
    const interior = new CjsSpaceInterior();
    const calls = [];
    const Avatar = name =>
    {
        const avatar = new CjsAvatar();
        avatar.SetFrontDoll({
            model: null,
            SetVariableStore() {},
            UpdateDrawnSlots: () => { calls.push([ name, "slots" ]); return false; },
            IsUpdatePending: () => true,
            IsUpdateGood: () => true,
            IsComposed: () => true,
            CommitUpdate: () => { calls.push([ name, "commit" ]); return false; }
        });
        t.mock.method(avatar, "PrePhysicsUpdate", () => {});
        t.mock.method(avatar, "PostPhysicsUpdate", () => {});
        interior.AddDynamic(avatar);
        return avatar;
    };
    Avatar("one");
    Avatar("two");
    assert.equal(scene.objects.Append(interior), true);

    const camera = Camera([ 0, 1, 4 ], [ 0, 1, 0 ]);
    Tr2Renderer.SetViewTransform(camera.view);
    Tr2Renderer.SetProjectionTransform(camera.projection);
    scene.StampFrameContext({ frustum: camera.frustum });
    interior.UpdateSyncronous(scene.updateContext);
    assert.deepEqual(calls, [ [ "one", "slots" ], [ "one", "commit" ], [ "two", "slots" ], [ "two", "commit" ] ],
        "the frame's update: each avatar's drawn slots, then its pending edit");

    calls.length = 0;
    scene.GetPickingObjectsToRender(Tr2RenderContext_GetMainThreadRenderContext());
    assert.deepEqual(calls, [], "the pick touches neither");
});

test("with cascaded shadows, a held avatar draws into the cascades with its space per-object data and the Shadow technique", { skip, timeout: 3600000 }, async t =>
{
    // EveSpaceScene::SetupCascadedShadows asks each caster per cascade (EveSpaceScene.cpp:722-760); the cascades draw
    // with Shadow (our EveSpaceScene.js SetupCascadedShadows).
    await Content(t);
    const gpu = Device(t);
    const avatar = await LoadAvatar(t, gpu);
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());
    const interior = new CjsSpaceInterior();
    interior.AddDynamic(avatar);
    assert.equal(scene.objects.Append(interior), true);
    assert.deepEqual(scene.componentRegistry.GetComponents(EveComponentType.ShadowCaster), [ avatar ]);

    await Frame(gpu, scene, Camera([ 0, 1, 4 ], [ 0, 1, 0 ]), 1);
    scene.cascadedShadowMap = new Tr2ShadowMap();
    scene.cascadedShadowMap.Setup(512, 16, false);
    scene.shadowQualitySetting = ShadowQuality.SHADOW_HIGH;

    const opaque = OwnBatchCount(avatar, OPAQUE, gpu.context);
    assert.ok(opaque > 0);
    const data = t.mock.method(avatar, "GetShadowPerObjectData");
    const batches = t.mock.method(avatar, "GetShadowBatches");
    const drawn = [];
    t.mock.method(gpu.context, "RenderBatches", (list, technique) => { drawn.push([ technique, list.GetBatchCount() ]); return true; });
    const pool = new Tr2GpuResourcePool().SetRenderContext(gpu.context);
    const depthMap = pool.GetTempTexture__WidthHeight("depth", 64, 64, PixelFormat.PIXEL_FORMAT_R8_UNORM,
        Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE).Get();
    scene.RenderShadows(depthMap, null, pool, gpu.context, new Tr2Renderer());

    const cascades = data.mock.callCount();
    assert.ok(cascades > 0, "it casts into some cascade");
    assert.equal(batches.mock.callCount(), cascades);
    for (let i = 0; i < cascades; i++)
    {
        assert.equal(data.mock.calls[i].result.constructor, CjsSpacePerObjectDataSkinned, "the space per-object data");
        assert.equal(batches.mock.calls[i].arguments[1], data.mock.calls[i].result, "its batches take it");
    }
    assert.deepEqual(drawn, Array.from({ length: cascades }, () => [ "Shadow", opaque ]), "each cascade draws its opaque batches with Shadow");
});

test("an avatar the interior holds writes the space layout and resolves through its store; outside, the interior scene's layout", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const avatar = await LoadAvatar(t, gpu);
    const Accumulator = () => new TriRenderBatchAccumulator().SetTriPoolAllocator(gpu.context.GetTriPoolAllocator());

    // Outside a space interior: the interior scene's data, which its picking reads (ITr2PickableScene::GetBatches).
    const interiorScene = new Tr2InteriorScene();
    t.after(() => interiorScene.Destruct());
    const picked = [];
    const spy = t.mock.method(avatar, "GetBatches", (_batches, _type, data) => { picked.push(data); });
    interiorScene.GetBatches([ avatar ], Accumulator(), Accumulator());
    spy.mock.restore();
    assert.ok(picked.length > 0, "the pick asked for batches");
    for (const data of picked)
    {
        assert.equal(data.constructor, Tr2PerObjectDataSkinned, "the interior per-object data");
        assert.equal(data.ps.GetStruct(), "Tr2InteriorPerObjectPSData");
    }
    assert.equal(Upload(picked[0]).vs.length, 216 * 4, "the interior's 216 registers");
    const unheld = AreasOf(avatar, avatar.GetPerObjectData(Accumulator()), Accumulator(), t);
    assert.ok(unheld.length > 0);
    for (const { data } of unheld) assert.equal(data.constructor, Tr2PerAreaDataSkinned, "its areas are the interior's");

    const effect = FirstAreaEffect(avatar);
    assert.equal(effect.variableStore, null, "outside, its effects resolve against the global store");
    const rebuilt = t.mock.method(effect, "RebuildCachedData");

    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());
    const interior = new CjsSpaceInterior();
    assert.equal(scene.objects.Append(interior), true);
    interior.AddDynamic(avatar);
    assert.equal(avatar.variableStore.GetParentVariableStore(), interior.variableStore, "its store's parent is the interior's");
    assert.equal(effect.variableStore, avatar.variableStore, "its effects resolve through its store");
    assert.equal(rebuilt.mock.callCount(), 1, "and map their constants again, once");

    // A value set on the interior is what the effect's lookup finds: its store, then the interior's.
    vec4.set(interior.characterSpaceSceneData, -1, 0, 0.5, 0);
    const facing = Camera([ 0, 1, 4 ], [ 0, 1, 0 ]);
    let frame = 0;
    avatar.SetPosition(vec3.fromValues(0, 0, 0));
    await Frame(gpu, scene, facing, ++frame);
    const variable = interior.variableStore.FindLocalVariable("CharacterSpaceSceneData");
    assert.equal(effect.GetVariableStore().FindVariable("CharacterSpaceSceneData"), variable);
    assert.deepEqual(Array.from(variable.GetValue()), [ -1, 0, 0.5, 0 ]);

    // The first frame: the space layout, its last equal to its current, and the interior's SH lighting.
    const sh = Array.from({ length: 28 }, (_, i) => i + 1);
    interior.UpdateShLighting({ GetLighting: (_position, _intensity, _radius, out) => out.set(sh) }, null);
    const first = avatar.GetPerObjectData(Accumulator());
    assert.equal(first.constructor, CjsSpacePerObjectDataSkinned);
    const one = Upload(first);
    const registers = (floats, start, count) => Array.from(floats.subarray(start * 4, (start + count) * 4));
    assert.equal(one.vs.length, 427 * 4);
    assert.deepEqual(Array.from(one.ps), sh, "the interior's SH lighting");
    assert.deepEqual(registers(one.vs, 423, 4), registers(one.vs, 207, 4), "the first frame's last world is its current");
    assert.ok(avatar.skinningMatrixCount > 0);
    for (let i = 0; i < avatar.skinningMatrixCount; i++) assert.deepEqual(first.GetLastSkinningMatrix(i), first.GetSkinningMatrix(i));

    // A second frame, the avatar moved and its first joint posed anew: last frame's are the first frame's.
    avatar.SetPosition(vec3.fromValues(1, 2, 3));
    const posed = avatar.GetSkinningMatrices();
    for (let i = 0; i < 12; i++) posed[i] += 1;
    const pose = t.mock.method(avatar, "GetSkinningMatrices", () => posed);
    await Frame(gpu, scene, facing, ++frame);
    const second = avatar.GetPerObjectData(Accumulator());
    pose.mock.restore();
    const two = Upload(second);
    assert.deepEqual(registers(two.vs, 207, 4).slice(12, 15), [ 1, 2, 3 ], "this frame's world");
    assert.deepEqual(registers(two.vs, 423, 4), registers(one.vs, 207, 4), "last frame's world");
    assert.notDeepEqual(second.GetSkinningMatrix(0), first.GetSkinningMatrix(0), "the two frames' poses differ");
    for (let i = 0; i < avatar.skinningMatrixCount; i++)
    {
        assert.deepEqual(second.GetSkinningMatrix(i), posed.subarray(i * 12, (i + 1) * 12));
        assert.deepEqual(second.GetLastSkinningMatrix(i), first.GetSkinningMatrix(i));
    }

    // Its areas are the space ones, last frame's joints remapped through the area's mapping as the current ones are.
    const heldAreas = AreasOf(avatar, second, Accumulator(), t);
    assert.ok(heldAreas.length > 0);
    let remapped = 0;
    for (const { area, data } of heldAreas)
    {
        assert.equal(data.constructor, CjsSpacePerAreaDataSkinned);
        const mapping = area.GetJointMappingAnimRig();
        if (mapping === null) continue;
        const current = data.GetMatrices(), previous = data.GetLastMatrices();
        for (let joint = 0; joint < data.GetJointCount(); joint++)
        {
            assert.deepEqual(current.subarray(joint * 12, (joint + 1) * 12), second.GetSkinningMatrix(mapping[joint]));
            assert.deepEqual(previous.subarray(joint * 12, (joint + 1) * 12), first.GetSkinningMatrix(mapping[joint]));
        }
        remapped++;
    }
    assert.ok(remapped > 0, "some area is mapped to the rig");

    // The interior scene's own path is unchanged while held: its layout and its light data.
    const lights = new Tr2InteriorLightSet();
    const populate = t.mock.method(lights, "PopulateLightData");
    const held = avatar.GetPerObjectDataWithPerInstanceLighting(Accumulator(), lights, avatar.transform);
    assert.equal(held.constructor, Tr2PerObjectDataSkinned);
    assert.equal(held.ps.GetStruct(), "Tr2InteriorPerObjectPSData");
    assert.equal(populate.mock.callCount(), 1);
    assert.equal(Upload(held).vs.length, 216 * 4);

    // Removed: the global store again, and the interior scene's layout.
    interior.RemoveDynamic(avatar);
    assert.equal(avatar.variableStore.GetParentVariableStore(), Tr2VariableStore.globalStore());
    assert.equal(effect.variableStore, null);
    assert.notEqual(effect.GetVariableStore().FindVariable("CharacterSpaceSceneData"), variable, "the effect reads the global store again");
    assert.equal(avatar.GetPerObjectData(Accumulator()).constructor, Tr2PerObjectDataSkinned);
});
