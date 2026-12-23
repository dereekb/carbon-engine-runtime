// Characters in a space scene: `CjsSpaceInterior` is an `IEveSpaceObject2` an
// `EveSpaceScene` holds in `objects`. It updates the avatars it holds as the interior scene does, culls them against the
// space scene's frustum, and hands the visible ones to the scene as renderables, so the space batch lists
// (`createSpaceSceneDriver`'s) collect their batches. For each it keeps a `CjsSpaceInteriorDynamic`: the avatar draws
// with the space per-object data (last frame's palette and world, the interior's SH lighting), sorts among transparents
// by its distance from the camera, and casts into the sun cascades, while it is held and no longer.
//
// Not tested here: the Depth prepass, which needs the avatar routed to the space entries; cells, which
// wait for our own cell class.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the avatar test reads the character content
// through tools-core's service and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510). Its
// setup is part-failure.test.js's.
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatar, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsSpaceInterior, CjsSpaceInteriorDynamic, CjsSpacePerAreaDataSkinned,
    CjsSpacePerObjectDataSkinned
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import {
    EveComponentType, EveSpaceScene, Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, TriFrustum, TriViewport, trinity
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

const { TRIBATCHTYPE_OPAQUE: OPAQUE, TRIBATCHTYPE_DECAL: DECAL, TRIBATCHTYPE_TRANSPARENT: TRANSPARENT } = TriBatchType;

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
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths, resMan });
    t.after(() =>
    {
        Object.assign(blue, previous);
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
    const oldResources = TriDevice.resources._resourcesRegistered, oldGenerations = TriDevice.resources._registeredGenerations;
    const previousActiveTime = TriDevice.activeTime, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice.resources._resourcesRegistered = [];
    TriDevice.resources._registeredGenerations = [];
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
        TriDevice.resources._resourcesRegistered = oldResources;
        TriDevice.resources._registeredGenerations = oldGenerations;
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
    TriDevice.resources._PreparePendingResources();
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
    TriDevice.resources._PreparePendingResources();
    Tr2Renderer.SetViewTransform(camera.view);
    Tr2Renderer.SetProjectionTransform(camera.projection);
    scene.StampFrameContext({ frustum: camera.frustum });
    scene.Update(frame * FRAME, frame * FRAME);
    scene.UpdateVisibility(Tr2Renderer.GetInverseViewTransform());
    RenderFrame(gpu);
    await new Promise(resolve => setTimeout(resolve, 5));
}

/**
 * The default male, its first doll good and composed before any scene draws it.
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
        TriDevice.resources._PreparePendingResources();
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

test("an avatar in the interior draws in the space scene's batch lists while in the frustum, and leaves them when culled or removed", { skip, timeout: 3600000 }, async t =>
{
    await Content(t);
    const gpu = Device(t);
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);

    const avatar = await controller.LoadDefault("male");
    t.after(() => avatar.Destruct());
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());
    const driver = createSpaceSceneDriver();
    driver.scene = scene;
    const batchManager = driver.GetBatchManager();

    // The first doll good and composed before the scene draws (part-failure.test.js's order).
    const doll = avatar.GetFrontDoll();
    for (let i = 0; i < 12000 && !doll.IsGood(); i++)
    {
        TriDevice.resources._PreparePendingResources();
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    for (let i = 0; i < 6000 && !(gpu.jobs.once.length === 0 && doll.marked.size === 0); i++)
    {
        doll.Update(0);
        RenderFrame(gpu);
        await new Promise(resolve => setTimeout(resolve, 5));
    }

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

test("a frame's palette and world are copied at its first fill, and the next frame's last are them, though the rig rewrites one array", () =>
{
    // The rig binding hands out one palette it rewrites in place (CjsCharacterRigBinding.GetPalette).
    const interior = new CjsSpaceInterior(), avatar = new CjsAvatar();
    avatar.SetFrontDoll({ model: null });
    avatar.visualModel = { GetSkeleton: () => ({}) };
    let palette = Float32Array.from({ length: 2 * 12 }, (_, i) => i);
    avatar.GetSkinningMatrices = () => palette;
    avatar.PrePhysicsUpdate = avatar.PostPhysicsUpdate = () => {};
    interior.AddDynamic(avatar);
    const joints = (data, last) => Array.from({ length: 2 }, (_, i) => Array.from(last ? data.GetLastSkinningMatrix(i) : data.GetSkinningMatrix(i))).flat();
    const context = { GetTime: () => 0 };
    const place = (x, joint) => { avatar.SetPosition(vec3.fromValues(x, 0, 0)); palette[0] = joint; };

    interior.UpdateSyncronous(context);
    place(1, 100); // after the update, as a host that writes its characters' places then does
    const first = avatar.GetPerObjectData(null), one = Upload(first).vs;
    assert.equal(joints(first)[0], 100);
    assert.deepEqual(joints(first, true), joints(first), "the first frame: last is current");
    assert.equal(one[423 * 4 + 12], 1);

    interior.UpdateSyncronous(context);
    place(2, 200);
    const second = avatar.GetPerObjectData(null), two = Upload(second).vs;
    assert.deepEqual([ joints(second)[0], joints(second, true)[0] ], [ 200, 100 ], "a changed pose: last frame's joints are not this one's");
    assert.deepEqual([ two[207 * 4 + 12], two[423 * 4 + 12] ], [ 2, 1 ], "nor its world");
    place(3, 300);
    assert.equal(joints(avatar.GetPerObjectData(null))[0], 200, "the frame's later fills (the cascades, another view) take its first's");

    // A new rig binding is a new array; one of another size has no last frame.
    palette = new Float32Array(3 * 12).fill(7);
    const rebound = avatar.GetPerObjectData(null);
    assert.equal(rebound.GetSkinningMatrix(2)[0], 7);
    assert.equal(rebound.GetLastSkinningMatrix(2)[0], 7, "another rig: last is current");

    // A frame it is not drawn in leaves the next with no last frame.
    interior.UpdateSyncronous(context);
    interior.UpdateSyncronous(context);
    palette[0] = 9;
    assert.equal(avatar.GetPerObjectData(null).GetLastSkinningMatrix(0)[0], 9);

    interior.GetShLighting().fill(5);
    assert.deepEqual(Array.from(Upload(avatar.GetPerObjectData(null)).ps), new Array(28).fill(5), "the interior's SH lighting");

    avatar.visualModel = null;
    assert.equal(avatar.GetPerObjectData(null), null, "no model, no data");
    interior.RemoveDynamic(avatar);
    assert.equal(avatar._drawHost, null, "it draws with its own data once it leaves");
});

test("its shadow is its opaque areas, its decal areas and its transparent hair", () =>
{
    const avatar = new CjsAvatar(), asked = [], cast = [];
    avatar.SetFrontDoll({ model: null });
    const area = name => ({ material: { effectFilePath: `res:/Graphics/Effect/Managed/Interior/Avatar/${name}.fx` } });
    const areas = { [OPAQUE]: [ area("SkinnedAvatarBRDFLinear") ], [DECAL]: [ area("SkinnedAvatarBRDFSinglePassSkin_Double") ],
        [TRANSPARENT]: [ area("SkinnedAvatarBRDFSinglePassSkin_Double"), area("SkinnedAvatarHair_Detailed"), area("EyeWetnessShader") ] };
    avatar.GetBatches = (batches, batchType, data) => { asked.push([ batchType, data ]); for (const batch of areas[batchType]) batches.Commit(batch); };
    const caster = new CjsSpaceInteriorDynamic(), data = {};
    caster.InitializeDynamic(new CjsSpaceInterior(), avatar);
    caster.GetShadowBatches({ Commit: batch => cast.push(batch) }, data, 100);
    assert.deepEqual(asked.map(([ type ]) => type), [ OPAQUE, DECAL, TRANSPARENT ]);
    assert.ok(asked.every(([ , given ]) => given === data));
    assert.deepEqual(cast, [ areas[OPAQUE][0], areas[DECAL][0], areas[TRANSPARENT][1] ], "the head is a decal area; brows, lashes and the wet eye cast nothing");
    cast.length = 0;
    caster.GetShadowBatches({ Commit: batch => cast.push(batch) }, null, 100);
    assert.deepEqual(cast, [], "nothing with no per-object data");
});

test("a held avatar sorts by its distance from the camera, unheld by 0, and the space TRANSPARENT list takes two back to front", t =>
{
    // EveSpaceObject2::GetSortValue's distance (EveSpaceObject2.cpp:1219-1224) while held; Tr2SkinnedObject's 0
    // otherwise (Tr2SkinnedObject.h:116-119). Each avatar's batches are mocked: the order the list asks is the test.
    const eye = vec3.fromValues(0, 0, 10);
    t.mock.method(Tr2Renderer, "GetViewPosition", () => eye);
    const near = new CjsAvatar(), far = new CjsAvatar();
    near.SetFrontDoll({ model: null });
    far.SetFrontDoll({ model: null });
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

test("in a scene's registry the interior has a shadow caster for each avatar, as they join and leave, and none once it leaves", t =>
{
    // EveSwarm's shape: the container registers its renderables (EveSwarm.cpp:923, :962, :1000-1030), each of which
    // registers itself as a caster (EveSwarmRenderable::RegisterComponents, cpp:306-313).
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());
    const registry = scene.componentRegistry;
    const casters = () => new Set(registry.GetComponents(EveComponentType.ShadowCaster).map(caster => caster.GetDynamic()));
    const interior = new CjsSpaceInterior(), one = new CjsAvatar(), two = new CjsAvatar(), three = new CjsAvatar();
    interior.AddDynamic(one);
    interior.AddDynamic(two);
    assert.equal(scene.objects.Append(interior), true);
    assert.equal(interior.GetComponentRegistry(), registry, "the scene registers the interior");
    assert.deepEqual(casters(), new Set([ one, two ]), "and the interior a caster for each avatar");

    interior.AddDynamic(three);
    assert.deepEqual(casters(), new Set([ one, two, three ]), "one that joins while it is registered");
    interior.RemoveDynamic(one);
    assert.deepEqual(casters(), new Set([ two, three ]));

    scene.objects.Remove(0);
    assert.equal(interior.IsInRegistry(), false);
    assert.deepEqual(casters(), new Set(), "none once the interior leaves the scene");
});

test("a held avatar casts when its world box's sphere is in the shadow frustum and covers more than 15 pixels", t =>
{
    // EveSwarmRenderable::IsCastingShadow (EveSwarm.cpp:242-267), with the avatar's own sphere.
    const avatar = new CjsAvatar();
    avatar.SetFrontDoll({ model: null });
    t.mock.method(avatar, "GetWorldBoundingBox", (min, max) => { vec3.set(min, -1, 0, -1); vec3.set(max, 1, 2, 1); return true; });
    const spheres = [];
    let visible = true, pixels = 20;
    const shadowFrustum = {
        IsVisible: (_camera, sphere) => { spheres.push(Array.from(sphere)); return visible; },
        GetSizeInShadow: () => pixels
    };
    const { TR2RENDERREASON_NORMAL: NORMAL, TR2RENDERREASON_REFLECTION: REFLECTION } = Tr2RenderReason;
    const size = [ -1 ];

    const caster = new CjsSpaceInteriorDynamic();
    assert.equal(caster.IsCastingShadow__ShadowFrustum(null, shadowFrustum, NORMAL, size), false, "with no dynamic, it casts nothing");
    assert.deepEqual(spheres, []);

    caster.InitializeDynamic(new CjsSpaceInterior(), avatar);
    assert.equal(caster.IsCastingShadow__ShadowFrustum(null, shadowFrustum, NORMAL, size), true);
    assert.equal(size[0], 20, "its size in the shadow");
    assert.deepEqual(spheres, [ [ 0, 1, 0, Math.fround(Math.sqrt(12) / 2) ] ], "the sphere around its world box");
    assert.equal(caster.IsCastingShadow__ShadowFrustum(null, shadowFrustum, REFLECTION, size), false, "not for a reflection");

    pixels = 15;
    assert.equal(caster.IsCastingShadow__ShadowFrustum(null, shadowFrustum, NORMAL, size), false, "15 pixels or fewer");
    visible = false;
    assert.equal(caster.IsCastingShadow__ShadowFrustum(null, shadowFrustum, NORMAL, size), false);
    assert.equal(size[0], 0, "outside the shadow frustum, no size");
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
    const casters = scene.componentRegistry.GetComponents(EveComponentType.ShadowCaster);
    assert.deepEqual(casters.map(caster => caster.GetDynamic()), [ avatar ]);

    await Frame(gpu, scene, Camera([ 0, 1, 4 ], [ 0, 1, 0 ]), 1);
    scene.cascadedShadowMap = new Tr2ShadowMap();
    scene.cascadedShadowMap.Setup(512, 16, false);
    scene.shadowQualitySetting = ShadowQuality.SHADOW_HIGH;

    // The default male's head is a decal area; whatever hair it has transparent casts too.
    const own = { Commit: batch => /skinnedavatarhair/i.test(batch.material.effectFilePath) && ++hair > 0 };
    let hair = 0;
    avatar.GetBatches(own, TRANSPARENT, avatar.GetPerObjectData(null));
    const opaque = OwnBatchCount(avatar, OPAQUE, gpu.context), decal = OwnBatchCount(avatar, DECAL, gpu.context);
    assert.ok(opaque > 0 && decal > 0, `${opaque} opaque, ${decal} decal`);
    const data = t.mock.method(casters[0], "GetShadowPerObjectData");
    const batches = t.mock.method(casters[0], "GetShadowBatches");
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
    assert.deepEqual(drawn, Array.from({ length: cascades }, () => [ "Shadow", opaque + decal + hair ]), "each cascade draws its opaque, decal and hair batches with Shadow");
});
