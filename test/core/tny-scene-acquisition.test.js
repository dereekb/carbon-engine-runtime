import assert from "node:assert/strict";
import test from "node:test";
import { CjsLibrary } from "../../npm/dist/core/CjsLibrary.js";
import { blue } from "../../npm/dist/blue/index.js";
import { TnyScene } from "../../npm/dist/wrap/TnyScene.js";
import { TnyShip } from "../../npm/dist/wrap/objects/TnyShip.js";
import { EveShip2 } from "../../npm/dist/trinity/eve/spaceObject/EveShip2.js";
import { EveSpaceScene } from "../../npm/dist/trinity/eve/scene/EveSpaceScene.js";

async function setup(t)
{
    const library = new CjsLibrary();
    await library.Initialize({ sof: null, characterLibrary: null });
    const nativeScene = new EveSpaceScene(), nativeShip = new EveShip2();
    t.after(() => library.Shutdown());
    t.after(() => nativeScene.Destruct());
    const starts = t.mock.method(nativeShip, "StartControllers");
    const fetch = t.mock.method(library, "Fetch", async () => nativeShip);
    return { nativeScene, nativeShip, scene: TnyScene.fromWrapped(nativeScene), fetch, starts };
}

test("scene preload stays detached until explicitly promoted without restarting controllers", async t =>
{
    const { nativeScene, nativeShip, scene, starts } = await setup(t);
    const wrapper = await scene.Fetch({ dna: "ship:faction:race" }, null, true);
    assert.equal(wrapper.constructor, TnyShip);
    assert.equal(wrapper.wrapped, nativeShip);
    assert.equal(nativeScene.objects.length, 0);
    assert.deepEqual(scene.GetObjects(), []);
    assert.equal(starts.mock.callCount(), 1);
    assert.equal(scene.AddObject(wrapper), true);
    assert.equal(nativeScene.objects[0], nativeShip);
    assert.equal(starts.mock.callCount(), 1);
});

test("scene progress watches the native root once and finishes before attaching", async t =>
{
    const { nativeScene, nativeShip, scene, fetch, starts } = await setup(t);
    const reports = [];
    const progress = value => reports.push(value);
    let finish;
    const wait = new Promise(resolve => { finish = resolve; });
    const watch = t.mock.method(blue.resMan, "Watch", async (root, callback) =>
    {
        assert.equal(root, nativeShip, "the wrapper does not declare its borrowed native root as a resource edge");
        assert.equal(callback, progress);
        callback({ total: 1, pending: 1, failed: 0 });
        await wait;
        callback({ total: 1, pending: 0, failed: 0 });
        return { object: root, failed: [] };
    });
    const pending = scene.Fetch({ dna: "ship:faction:race", awaitResources: true }, progress);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(watch.mock.callCount(), 1);
    assert.equal(nativeScene.objects.length, 0);
    assert.equal(starts.mock.callCount(), 0, "acquisition retains the existing wait-before-wrapper lifecycle");
    assert.deepEqual(fetch.mock.calls[0].arguments, [ "ship:faction:race", { awaitResources: false } ]);
    finish();
    const wrapper = await pending;
    assert.equal(nativeScene.objects[0], nativeShip);
    assert.deepEqual(scene.GetObjects(), [ wrapper ]);
    assert.equal(reports.length, 2);
    assert.equal(starts.mock.callCount(), 1);
});

test("awaitResources callback is supported by direct and scene preloads, with explicit progress taking precedence", async t =>
{
    const { nativeScene, nativeShip, scene, fetch } = await setup(t);
    const embedded = () => {}, explicit = () => {};
    const watch = t.mock.method(blue.resMan, "Watch", async () => ({ object: nativeShip, failed: [] }));
    await TnyShip.fetch({ dna: "ship:faction:race", awaitResources: embedded });
    assert.equal(watch.mock.calls[0].arguments[1], embedded);
    await scene.Fetch({ dna: "ship:faction:race", awaitResources: embedded }, explicit, true);
    assert.equal(watch.mock.calls[1].arguments[1], explicit);
    assert.equal(watch.mock.callCount(), 2);
    assert.equal(nativeScene.objects.length, 0);
    for (const call of fetch.mock.calls) assert.deepEqual(call.arguments[1], { awaitResources: false });
});

test("watch rejection is preserved and never attaches a partially acquired scene object", async t =>
{
    const { nativeScene, scene, starts } = await setup(t);
    const error = new Error("resource watch stalled");
    t.mock.method(blue.resMan, "Watch", async () => { throw error; });
    await assert.rejects(scene.Fetch({ dna: "ship:faction:race" }, () => {}), actual => actual === error);
    assert.equal(nativeScene.objects.length, 0);
    assert.deepEqual(scene.GetObjects(), []);
    assert.equal(starts.mock.callCount(), 0);
});
