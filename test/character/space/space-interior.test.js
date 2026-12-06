// Characters in a space scene, step 1 (avatar shaders plan, item 6.5): `CjsSpaceInterior` is an `IEveSpaceObject2` an
// `EveSpaceScene` holds in `objects`. It updates the avatars it holds as the interior scene does, culls them against the
// space scene's frustum, and hands the visible ones to the scene as renderables, so the space batch lists
// (`createSpaceSceneDriver`'s) collect their batches.
//
// Not tested here: the Depth prepass, which needs the avatar routed to the space entries (plan item 6.6); an Incarna
// cell from real content (the cell case mocks its members' calls).
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the avatar test reads the character content
// through tools-core's service and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510). Its
// setup is part-failure.test.js's.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsSpaceInterior, Tr2IntSkinnedObject } from "../../../npm/dist/character/index.js";
import { Tr2InteriorCell, Tr2InteriorStatic } from "../../../npm/dist/character/incarna/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import {
    EveSpaceScene, Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, TriFrustum, TriViewport, trinity
} from "../../../npm/dist/trinity/index.js";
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
    t.mock.method(inside, "IsInFrustum", () => true);
    t.mock.method(outside, "IsInFrustum", () => false);
    cell.statics.Append(inside);
    cell.statics.Append(outside);
    interior.cells.Append(cell);
    interior.AddDynamic(dynamic);

    const frustum = new TriFrustum();
    const context = { GetTime: () => 7 * FRAME, GetFrustum: () => frustum };
    interior.UpdateSyncronous(context);
    assert.deepEqual(calls, [ [ "box" ], [ "cell", 7 * FRAME ], [ "pre", 7 * FRAME ], [ "post", 7 * FRAME, null ] ]);

    calls.length = 0;
    interior.UpdateVisibility(context, null);
    assert.deepEqual(calls, [ [ "lod", frustum ] ], "each dynamic picks its model from the space frustum");
    assert.deepEqual(interior.GetRenderables__Impostors([], null), [ inside ], "the cell's static in the frustum, not the one outside");

    const min = vec3.create(), max = vec3.create();
    assert.equal(interior.GetLocalBoundingBox(min, max), true);
    assert.deepEqual([ ...min, ...max ], [ -1, -1, -1, 2, 1, 6 ], "the union of the cell's box and the dynamic's");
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
