// Picking an avatar through the space scene (avatar shaders plan, item 6.5): an avatar a `CjsSpaceInterior` holds in an
// `EveSpaceScene` is a candidate of the scene's pick, and decodes to the avatar in each picking framework the runtime
// has, as a ship does (scene-picking.test.js, picking-framework.test.js).
//
// The stub AL runs no shader, so the test stops at what it can see: the constants the picking walk sets for each of the
// avatar's batches, and the decode of the value the space entries' Picking writes for them. The value is written here as
// the shader computes it:
// - objectId (default): custom/interior/SkinPicking.fxh, which writes what the shipped
//   res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth Picking writes, objectId + 1 and
//   areaId + 1 as high and low bytes in red, green, blue and alpha of the BGRA8 target. That the stage writes those
//   bytes is interior-avatar-picking-space-shipped.test.js's, on Dawn.
// - pointer: Carbon's CreatePickingOutput (Carbon/Picking.fxh), the two pointer words, the area and 0. Neither the
//   shipped space effects nor ours write it: on a GPU, a float output into that UINT target decodes neither.
//
// Not tested here: the avatar's draws use the effects its doll carries, the shipped interior ones until the catalogue
// names the space entries (plan item 6.6), so no space entry runs in this pick.
//
// Headless on Carbon's stub AL. Game files are never committed (org rule): the test reads the character content through
// tools-core's service and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510). Its setup is
// space-interior.test.js's.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsSpaceInterior } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import {
    EveSpaceScene, Tr2RenderContext, Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer,
    Tr2VariableStore, TriDevice, TriFrustum, TriProjection, TriView, TriViewport, trinity
} from "../../../npm/dist/trinity/index.js";
import { ALResult, Tr2ReadbackAL, Tr2RenderContextALStub, Tr2TextureAL } from "../../../npm/dist/trinityal/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const skip = resources.skip ?? false;

const SECOND = 10000000;

/** Blue ticks per frame, at 30 frames a second. */
const FRAME = SECOND / 30;

/** The viewport's size, and the camera: in front of the avatar, which stands at the origin facing +z. */
const SIZE = 64;
const EYE = [ 0, 1, 4 ];
const TARGET = [ 0, 1, 0 ];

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
 * Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs`.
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
    al.CreateDevice({ mode: { width: SIZE, height: SIZE } });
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
 * The camera at EYE looking at TARGET, y up: its view and projection, and the frustum the space scene is stamped with.
 * @returns {{ view: mat4, projection: mat4, frustum: TriFrustum }}
 */
function Camera()
{
    const view = mat4.lookAt(mat4.create(), EYE, TARGET, [ 0, 1, 0 ]);
    const projection = mat4.perspectiveZO(mat4.create(), 0.9, 1, 0.1, 100);
    const viewport = new TriViewport();
    viewport.__init__(0, 0, SIZE, SIZE);
    const frustum = new TriFrustum();
    frustum.DeriveFrustum(view, vec3.fromValues(EYE[0], EYE[1], EYE[2]), projection, viewport);
    return { view, projection, frustum };
}

/**
 * The same camera as a pick takes it: projection, view and viewport.
 * @returns {[TriProjection, TriView, TriViewport]}
 */
function PickCamera()
{
    const projection = new TriProjection(), view = new TriView(), viewport = new TriViewport();
    projection.PerspectiveFov(0.9, 1, 0.1, 100);
    view.SetLookAtPosition(EYE, TARGET, [ 0, 1, 0 ]);
    viewport.__init__(0, 0, SIZE, SIZE);
    return [ projection, view, viewport ];
}

/**
 * One device tick and one frame of the render jobs, which compose the doll.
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
 * One frame of a space driver's drive: the camera on the renderer, the frustum stamped, the scene's update and
 * visibility, then the render jobs.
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
 * What the space entries' Picking writes into the objectId framework's BGRA8 target, as bytes in memory order (blue,
 * green, red, alpha): objectId + 1 in red (high byte) and green (low), areaId + 1 in blue (high) and alpha (low).
 * @param {number} objectId The objectId constant.
 * @param {number} areaId The areaId constant.
 * @returns {number[]} The four bytes.
 */
function SpacePickingBytes(objectId, areaId)
{
    const object = objectId + 1, area = areaId + 1;
    return [ Math.floor(area / 256), object % 256, Math.floor(object / 256), area % 256 ];
}

/**
 * The avatar in an interior in a scene, in front of the camera, its doll built and drawn.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<{ gpu: object, scene: EveSpaceScene, avatar: object }>}
 */
async function HeldAvatar(t)
{
    await Content(t);
    const gpu = Device(t);
    const avatar = await LoadAvatar(t, gpu);
    const doll = avatar.GetFrontDoll();
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());
    const interior = new CjsSpaceInterior();
    interior.AddDynamic(avatar);
    assert.equal(scene.objects.Append(interior), true);

    const camera = Camera();
    let frame = 0;
    for (let i = 0; i < 12000 && (frame === 0 || doll.IsUpdatePending()); i++) await Frame(gpu, scene, camera, ++frame);
    assert.equal(doll.IsUpdatePending(), false, "the doll's build is in");
    await Frame(gpu, scene, camera, ++frame);
    return { gpu, scene, avatar };
}

/**
 * Picks the centre pixel in one framework, recording the constants the walk sets for each batch it draws, and reading
 * back what the given encoding writes for the last of them.
 * @param {import("node:test").TestContext} t The test.
 * @param {{ gpu: object, scene: EveSpaceScene }} held The scene.
 * @param {string} framework "objectId" or "pointer".
 * @param {(drawn: object) => Uint8Array} written The target's bytes for the last batch drawn.
 * @returns {Promise<{ picked: Array, drawn: object[] }>} The pick's result (object, area, extra) and each batch drawn.
 */
async function Pick(t, { gpu, scene }, framework, written)
{
    const previous = Tr2RenderContext.eveSpacePickingFramework;
    Tr2RenderContext.eveSpacePickingFramework = framework;
    t.after(() => { Tr2RenderContext.eveSpacePickingFramework = previous; });

    const store = Tr2VariableStore.globalStore(), drawn = [];
    const value = name => store.FindLocalVariable(name).GetValue();
    const submit = gpu.context.SubmitGeometry;
    const submitted = t.mock.method(gpu.context, "SubmitGeometry", function(batch)
    {
        drawn.push(framework === "objectId"
            ? { objectData: batch.objectData, pickingData: batch.pickingData, objectId: value("objectId"), areaId: value("areaId") }
            : { objectData: batch.objectData, pickingData: batch.pickingData, low: value("pickingObjectLowBits") >>> 0, high: value("pickingObjectHighBits") >>> 0, areaId: value("areaId") >>> 0 });
        return submit.call(this, batch);
    });
    const readback = t.mock.method(Tr2TextureAL.prototype, "CreateReadback", () =>
    {
        const data = written(drawn.at(-1));
        const mapped = () => ({ result: ALResult.S_OK, data, pitch: 16 });
        return new Tr2ReadbackAL({ implementation: { IsReady: () => true, IsValid: () => true, Map: mapped, Destroy() {} } });
    });

    const picked = await scene.PickObjectAndExtraData(SIZE / 2, SIZE / 2, ...PickCamera());
    submitted.mock.restore();
    readback.mock.restore();
    return { picked, drawn };
}

// The area: the walk sets areaId to each batch's picking data. Carbon's skinned batches carry none (0): its free
// CreateGeometryBatch sets none (Tr2MeshBase.cpp:341-375) and Tr2IntSkinnedObject::GetBatches adds none
// (Tr2IntSkinnedObject.cpp:308-310). Ours carry the mesh and area index, which Tr2MeshBase.CreateGeometryBatch sets for
// every caller where Carbon sets it in Tr2MeshBase::GetBatches alone (Tr2MeshBase.cpp:414); open, not this test's. So the
// area is checked as the walk forwards it, not as 0.
test("objectId (default): the avatar's batches carry its candidate index and their picking data, and the space Picking's bytes for them decode to the avatar", { skip, timeout: 3600000 }, async t =>
{
    const held = await HeldAvatar(t);
    const { picked, drawn } = await Pick(t, held, "objectId", last => Uint8Array.from([ ...SpacePickingBytes(last.objectId, last.areaId), ...new Array(12).fill(0) ]));

    assert.ok(drawn.length > 0, "the walk drew the avatar's Picking batches");
    for (const batch of drawn)
    {
        assert.equal(batch.objectData.GetUserData(), 0, "the avatar is the pick's only candidate");
        assert.deepEqual([ batch.objectId, batch.areaId ], [ 0, batch.pickingData ], "objectId is the candidate's index, areaId its batch's picking data");
    }
    assert.deepEqual(picked, [ held.avatar, drawn.at(-1).pickingData, 0 ], "decoded: the avatar, and the last batch's picking data");
});

test("pointer: the avatar's batches carry its retained pointer words and their picking data, and Carbon's CreatePickingOutput for them decodes to the avatar", { skip, timeout: 3600000 }, async t =>
{
    const held = await HeldAvatar(t);
    const { picked, drawn } = await Pick(t, held, "pointer", last => new Uint8Array(Uint32Array.from([ last.low, last.high, last.areaId, 0 ]).buffer));

    assert.ok(drawn.length > 0, "the walk drew the avatar's Picking batches");
    for (const batch of drawn)
    {
        const pointer = batch.objectData.GetPickingPointer();
        assert.deepEqual([ batch.low, batch.high, batch.areaId ], [ Number(pointer & 0xffffffffn), Number(pointer >> 32n), batch.pickingData ], "the pointer's two words and the batch's picking data");
    }
    assert.deepEqual(picked, [ held.avatar, drawn.at(-1).pickingData, 0 ], "decoded: the avatar, the last batch's picking data, and 0");
});
