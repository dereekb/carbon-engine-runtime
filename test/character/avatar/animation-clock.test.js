// A host's time line on the avatar: a clock the host sets in place of the renderer's animation clock
// (`CjsAvatar.SetAnimationClock`, `Tr2GrannyAnimation.SetAnimationClock`), an update taken between frames
// (`StepAnimation`), and a reset to where the build left the animation (`ResetAnimation`), so a host that keeps
// characters on a scene's time line can jump back and replay them.
//
// The doors are tested headless on hand-built controllers. The pose test reads the character content through
// tools-core's service and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); its setup is
// animation-movement-states.test.js's.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatar, CjsAvatarActionCarry, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { blue, BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import {
    Tr2ActionCallback, Tr2Controller, Tr2ControllerFloatVariable, Tr2GrannyAnimation, Tr2RenderContext_GetMainThreadRenderContext,
    Tr2RenderJobs, Tr2Renderer, Tr2StateMachine, Tr2StateMachineState, Tr2StateMachineTransition, Tr2TimelineController, TriDevice, trinity
} from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { Type } from "../../../npm/dist/trinity/controllers/enums.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** A host's catch-up step, seconds. */
const STEP = 1 / 30;

let index = null;

/**
 * A float variable for a hand-built controller.
 * @param {string} name Its name.
 * @param {number} [defaultValue=0] Its default.
 * @returns {Tr2ControllerFloatVariable}
 */
function Variable(name, defaultValue = 0)
{
    const variable = new Tr2ControllerFloatVariable();
    variable.name = name;
    variable.variableType = Type.FLOAT;
    variable.defaultValue = defaultValue;
    variable.Initialize();
    return variable;
}

/**
 * A movement-like controller: states `Idle` (the start state) and `Walk`, `Idle` handing to `Walk` while `go` is 1,
 * and a `level` variable whose default is 2. Unthrottled, as the movement's data builds it (`movementUpdateThrottle`):
 * a throttled controller skips updates by the wall clock.
 * @returns {Tr2Controller}
 */
function MovementController()
{
    const controller = new Tr2Controller();
    controller.name = "Movement";
    controller.updateThrottle = false;
    controller.variables.Append(Variable("go"));
    controller.variables.Append(Variable("level", 2));
    const machine = new Tr2StateMachine();
    machine.name = "Movement";
    const idle = new Tr2StateMachineState(), walk = new Tr2StateMachineState(), transition = new Tr2StateMachineTransition();
    idle.name = "Idle";
    walk.name = "Walk";
    transition.name = "Walk";
    transition.condition = "go == 1";
    idle.transitions.Append(transition);
    machine.states.Append(idle);
    machine.states.Append(walk);
    machine.startState = idle;
    controller.stateMachines.Append(machine);
    return controller;
}

/**
 * A timeline whose one action, from `start` to `end` seconds, fires the callback `cue`.
 * @param {number} start Its start, seconds.
 * @param {number} end Its end, seconds.
 * @returns {Tr2TimelineController}
 */
function CueTimeline(start, end)
{
    const timeline = new Tr2TimelineController();
    timeline.name = "Sequence";
    timeline.updateThrottle = false;
    const action = new Tr2ActionCallback();
    action.callbackName = "cue";
    timeline.AddAction(action, start, end);
    return timeline;
}

test("a clock the host sets is the avatar's and its updater's animation time: pausing holds it, resuming takes off the time paused, null reads the renderer's again", t =>
{
    const avatar = new CjsAvatar();
    t.after(() => avatar.Destruct());
    avatar.animationUpdater = new Tr2GrannyAnimation();
    let now = 5;
    avatar.SetAnimationClock(() => now);
    assert.equal(avatar.GetAnimationTime(), 5);
    assert.equal(avatar.animationUpdater._GetAnimationTime(), 5);

    now = 7;
    assert.equal(avatar.GetAnimationTime(), 7);
    avatar.TogglePauseAnimations(true);
    now = 9;
    assert.equal(avatar.GetAnimationTime(), 7, "pausing holds the time");
    assert.equal(avatar.animationUpdater._GetAnimationTime(), 7);
    avatar.TogglePauseAnimations(false);
    now = 10;
    assert.equal(avatar.GetAnimationTime(), 8, "resuming takes off the two seconds paused");
    assert.equal(avatar.animationUpdater._GetAnimationTime(), 8);

    // The clock may run back: the updater's layers hold for that sample.
    avatar.animationUpdater._lastSampleTime = avatar.animationUpdater._GetAnimationTime();
    now = 4;
    assert.equal(avatar.animationUpdater._AnimationTimeSince(avatar.animationUpdater._lastSampleTime), 0);

    const renderer = t.mock.method(Tr2Renderer, "GetAnimationTime", () => 42);
    avatar.SetAnimationClock(null);
    assert.equal(avatar.GetAnimationTime(), 42);
    assert.equal(avatar.animationUpdater._GetAnimationTime(), 42);
    renderer.mock.restore();
});

test("StepAnimation updates the avatar between frames whatever its update period, and steps its timelines by its clock, an action the step crosses included; with no clock they wait for the frame time", t =>
{
    const avatar = new CjsAvatar();
    t.after(() => avatar.Destruct());
    const timeline = CueTimeline(0.2, 0.25);
    let cues = 0;
    timeline.RegisterCallback("cue", () => { cues++; });
    avatar.AddController(timeline);
    avatar.updatePeriod = 1;

    let now = 3;
    avatar.SetAnimationClock(() => now);
    avatar.StartTimeline(timeline);
    now = 3.5;
    const before = avatar.GetUpdateCount();
    avatar.StepAnimation();
    assert.equal(avatar.GetUpdateCount(), before + 1, "a step is an update");
    assert.equal(avatar.updatePeriod, 1, "the update period is put back");
    assert.ok(Math.abs(timeline.GetTime() - 0.5) < 1e-9, "the timeline counts from its start: " + timeline.GetTime());
    assert.equal(cues, 1, "the action the step crossed fired once");

    // The clock running back steps nothing.
    now = 3.2;
    avatar.StepAnimation();
    assert.ok(Math.abs(timeline.GetTime() - 0.5) < 1e-9);

    // With no clock, a step between frames leaves the timeline where it is: BeOS's frame time stands.
    avatar.SetAnimationClock(null);
    const time = timeline.GetTime();
    avatar.StepAnimation();
    assert.equal(timeline.GetTime(), time);
});

test("a step between frames leaves the frames after it updating, on a scene time far behind BeOS's too", t =>
{
    const avatar = new CjsAvatar();
    t.after(() => avatar.Destruct());
    avatar.SetAnimationClock(() => 3);

    // A frame's update is refused when its time is before the last one's (Tr2SkinnedObject.PrePhysicsUpdate and
    // PostPhysicsUpdate): the time of the last accepted one is what tells.
    const frame = time =>
    {
        avatar.PrePhysicsUpdate(time);
        avatar.PostPhysicsUpdate(time, null);
        return avatar._lastUpdateTime;
    };
    t.mock.method(blue.os, "GetCurrentFrameTime", () => 307521327851000);
    avatar.StepAnimation();
    assert.equal(frame(10000000), 10000000, "the first frame after a step taken before any frame");
    avatar.StepAnimation();
    assert.equal(avatar._lastUpdateTime, 10000000, "a step does not move the frames' time");
    assert.equal(frame(10160000), 10160000, "the next frame after a step");
});

test("a frame before the last one updates the avatar while a clock is set, and so do the frames after it; with no clock it is refused, as Carbon refuses it", t =>
{
    const avatar = new CjsAvatar();
    t.after(() => avatar.Destruct());
    let now = 118;
    const frame = seconds =>
    {
        now = seconds;
        const time = Math.round(seconds * 10000000);
        avatar.PrePhysicsUpdate(time);
        avatar.PostPhysicsUpdate(time, null);
        return avatar._lastUpdateTime / 10000000;
    };

    avatar.SetAnimationClock(() => now);
    assert.equal(frame(118), 118);
    // A rewind as a host makes it: the clock back, the animation reset and replayed by a step, then the frames go on.
    now = 115;
    avatar.ResetAnimation();
    avatar.StepAnimation();
    assert.equal(frame(115.02), 115.02, "the first frame after the time ran back");
    assert.equal(frame(115.04), 115.04, "the frame after it");
    assert.equal(frame(3), 3, "a frame that ran back with no reset");

    avatar.SetAnimationClock(null);
    assert.equal(frame(118), 118);
    assert.equal(frame(115), 118, "with no clock the last frame's time stands");
});

test("ResetAnimation puts the movement back at its start state with its variables' defaults, stops and unpauses the timelines, and forgets the pause and the home", t =>
{
    const avatar = new CjsAvatar();
    t.after(() => avatar.Destruct());
    avatar.animationUpdater = new Tr2GrannyAnimation();
    const movement = MovementController(), timeline = CueTimeline(5, 6);
    avatar.AddController(movement);
    avatar.AddController(timeline);
    movement.Start();
    let now = 1;
    avatar.SetAnimationClock(() => now);

    avatar.SetControllerVariable("go", 1);
    avatar.SetControllerVariable("level", 7);
    avatar.StartTimeline(timeline);
    now = 2;
    avatar.StepAnimation();
    assert.equal(movement.stateMachines[0].currentState.name, "Walk");
    assert.ok(timeline.GetTime() > 0);
    avatar.TogglePauseAnimations(true);
    avatar.movementHome = vec3.fromValues(1, 2, 3);

    avatar.ResetAnimation();
    assert.equal(movement.isPlaying, true, "the movement plays again");
    assert.equal(movement.stateMachines[0].currentState.name, "Idle", "at its start state");
    assert.equal(movement.GetFloatVariableByName("go"), 0);
    assert.equal(movement.GetFloatVariableByName("level"), 2, "each variable at its default");
    assert.equal(timeline.isPlaying, false);
    assert.equal(timeline.GetTime(), 0);
    assert.equal(timeline.isPaused, false);
    assert.equal(avatar._paused, false);
    assert.equal(avatar.animationUpdater._paused, false);
    assert.equal(avatar.movementHome, null);
    assert.equal(avatar.GetAnimationTime(), now, "the clock reads as before, with no time paused");

    // A clock set back after the reset replays the same request the same way.
    now = 0;
    avatar.SetControllerVariable("go", 1);
    avatar.StepAnimation();
    assert.equal(movement.stateMachines[0].currentState.name, "Walk");
});

test("the walk's carry vetoes leaving its state in the avatar's update it carried, and allows it at the next, a step between frames included", () =>
{
    const avatar = new CjsAvatar();
    const updater = { GetBoneWorldTransform: (bone, out) => { mat4.identity(out); return bone === "Hips"; } };
    avatar.GetAnimationController = () => updater;
    const controller = { GetOwner: () => avatar, GetFloatVariableByName: () => 0, RegisterUpdateable() {}, UnRegisterUpdateable() {} };
    const carry = new CjsAvatarActionCarry();
    carry.motionBone = "Hips";
    assert.equal(carry.CanTransition(), true, "nothing carried yet");
    carry.Start(controller);
    assert.equal(carry.CanTransition(), false, "the update it carried in");
    avatar.StepAnimation();
    assert.equal(carry.CanTransition(), true, "the next update, while BeOS's frame time stands");
    avatar.Destruct();
});

/**
 * Installs Blue's services reading the character content and the animation files from tools-core, for one test
 * (animation-movement-states.test.js's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<void>}
 */
async function Content(t)
{
    index ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/") || line.startsWith("res:/animation/"));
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
 * Carbon's stub backend and a device holding one `Tr2RenderJobs`, as `trinity.device`, for one test, and BeOS's frame
 * time following the frames driven (`clock.now`) (animation-movement-states.test.js's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {{ device: TriDevice, clock: { now: number } }}
 */
function Device(t)
{
    const oldResources = TriDevice.resources._resourcesRegistered, oldGenerations = TriDevice.resources._registeredGenerations, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice.resources._resourcesRegistered = [];
    TriDevice.resources._registeredGenerations = [];

    const al = new Tr2RenderContextALStub();
    al.CreateDevice({ mode: { width: 64, height: 64 } });
    context.SetRenderContextAL(al);
    t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
    Tr2Renderer.prepareDeviceResources();

    const device = new TriDevice();
    device.SetRenderJobs(new Tr2RenderJobs());
    trinity.device = device;
    const clock = { now: 0 };
    t.mock.method(blue.os, "GetCurrentFrameTime", () => clock.now);
    t.after(() =>
    {
        trinity.device = previousDevice;
        context.SetRenderContextAL(previousAL);
        TriDevice.resources._resourcesRegistered = oldResources;
        TriDevice.resources._registeredGenerations = oldGenerations;
    });
    return { device, clock };
}

/**
 * A controller over a catalogue holding the shipped data.
 * @returns {CjsAvatarController}
 */
function Controller()
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    return controller;
}

/**
 * Loads a sex's default character, waits until its doll is good, and puts it in a scene.
 * @param {import("node:test").TestContext} t The test.
 * @param {CjsAvatarController} controller The controller.
 * @param {string} sex The sex.
 * @returns {Promise<{ avatar: object, scene: Tr2InteriorScene }>}
 */
async function LoadDefault(t, controller, sex)
{
    const avatar = await controller.LoadDefault(sex);
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    for (let i = 0; i < 12000 && !doll.IsGood(); i++)
    {
        TriDevice.resources._PreparePendingResources();
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    assert.equal(doll.IsGood(), true, sex + "'s doll is good");
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);
    return { avatar, scene };
}

/**
 * Every bone's model transform, flattened.
 * @param {object} avatar The avatar.
 * @returns {Float64Array}
 */
function Palette(avatar)
{
    const bones = avatar.animationUpdater.GetAnimationTransforms(), out = new Float64Array(bones.length * 16);
    for (let i = 0; i < bones.length; i++) out.set(bones[i], i * 16);
    return out;
}

/**
 * The largest difference between two palettes.
 * @param {Float64Array} a A palette.
 * @param {Float64Array} b Another.
 * @returns {number}
 */
function PaletteDifference(a, b)
{
    assert.equal(a.length, b.length);
    let largest = 0;
    for (let i = 0; i < a.length; i++) largest = Math.max(largest, Math.abs(a[i] - b[i]));
    return largest;
}

/**
 * A host's replay: from `from` seconds, the requests at their times, stepping in fixed steps to `to`. Each request is
 * `{ at, Apply(controller) }`, applied once the clock reaches it.
 * @param {CjsAvatarController} controller The controller.
 * @param {object} avatar Its avatar.
 * @param {{ now: number }} time The clock the avatar reads.
 * @param {number} from The start, seconds.
 * @param {number} to The end, seconds.
 * @param {Array<{ at: number, Apply: (controller: CjsAvatarController) => void }>} requests The requests, by time.
 * @returns {void}
 */
function Replay(controller, avatar, time, from, to, requests)
{
    let next = 0;
    for (let step = 0; from + step * STEP <= to + 1e-9; step++)
    {
        time.now = from + step * STEP;
        while (next < requests.length && requests[next].at <= time.now + 1e-9) requests[next++].Apply(controller);
        avatar.StepAnimation();
    }
}

test("a reset avatar replayed on the same clock poses as a fresh one: a walk, a turn and an emote asked for at their times give the same bone palette; a clock set back after the reset is fine",
    { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
    {
        await Content(t);
        Device(t);
        const requests = [
            { at: 0.5, Apply: controller => controller.SetMovementState("FORWARD") },
            { at: 2.5, Apply: controller => controller.SetMovementState("IDLE", 90) },
            { at: 4, Apply: controller => controller.SetMovementState("IDLE") }
        ];

        const freshController = Controller(), fresh = await LoadDefault(t, freshController, "female"), freshTime = { now: 0 };
        fresh.avatar.SetAnimationClock(() => freshTime.now);
        // 0.1 s into the walk, while its cross-fade runs, then on.
        Replay(freshController, fresh.avatar, freshTime, 0, 0.6, requests);
        const fading = Palette(fresh.avatar);
        Replay(freshController, fresh.avatar, freshTime, 0.6 + STEP, 6, requests.slice(1));
        const expected = Palette(fresh.avatar);

        const resetController = Controller(), reset = await LoadDefault(t, resetController, "female"), resetTime = { now: 0 };
        reset.avatar.SetAnimationClock(() => resetTime.now);
        Replay(resetController, reset.avatar, resetTime, 0, 3.2, [ { at: 0.3, Apply: controller => controller.SetMovementState("FORWARD") } ]);
        assert.ok(PaletteDifference(Palette(reset.avatar), expected) > 1e-3, "the other history poses differently before the reset");

        // Back to 0 and replayed: the clock runs back across the reset.
        resetController.ResetAnimation();
        Replay(resetController, reset.avatar, resetTime, 0, 6, requests);
        assert.ok(PaletteDifference(Palette(reset.avatar), expected) < 1e-4, "the replay poses as the fresh avatar: " + PaletteDifference(Palette(reset.avatar), expected));
        assert.equal(resetController.GetMovementListData().state, freshController.GetMovementListData().state);

        // Stopped in the walk's cross-fade: it starts from the reset's rest pose, not from the pose drawn before it.
        resetController.ResetAnimation();
        Replay(resetController, reset.avatar, resetTime, 0, 0.6, requests);
        assert.ok(PaletteDifference(Palette(reset.avatar), fading) < 1e-4, "a replay inside a fade poses as the fresh avatar: " + PaletteDifference(Palette(reset.avatar), fading));

        // Asked to walk in the replay's first step, straight after a walk: no idle sample stands between the reset and the
        // fade, so the pose of before the reset would show in it.
        const atOnce = [ { at: 0, Apply: controller => controller.SetMovementState("FORWARD") } ];
        const newController = Controller(), other = await LoadDefault(t, newController, "female"), otherTime = { now: 0 };
        other.avatar.SetAnimationClock(() => otherTime.now);
        Replay(newController, other.avatar, otherTime, 0, 0.1, atOnce);
        resetController.ResetAnimation();
        Replay(resetController, reset.avatar, resetTime, 0, 0.1, atOnce);
        assert.ok(PaletteDifference(Palette(reset.avatar), Palette(other.avatar)) < 1e-4, "a walk asked for at once poses as the fresh avatar: " + PaletteDifference(Palette(reset.avatar), Palette(other.avatar)));
    });
