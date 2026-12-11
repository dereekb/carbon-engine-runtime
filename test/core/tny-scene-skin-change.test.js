import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { cjs } from "../../npm/dist/core/CjsLibrary.js";
import { TnyScene } from "../../npm/dist/wrap/TnyScene.js";
import { TnyShip } from "../../npm/dist/wrap/objects/TnyShip.js";
import { EveShip2 } from "../../npm/dist/trinity/eve/spaceObject/EveShip2.js";
import { EveSpaceScene } from "../../npm/dist/trinity/eve/scene/EveSpaceScene.js";
import { EveMeshOverlayEffect } from "../../npm/dist/trinity/eve/overlays/EveMeshOverlayEffect.js";
import { Tr2Mesh } from "../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import { TriCurveSet } from "../../npm/dist/trinity/curves/TriCurveSet.js";
import { Tr2CurveScalar } from "../../npm/dist/trinity/curves/curve/Tr2CurveScalar.js";
import { Tr2CurveConstant } from "../../npm/dist/trinity/curves/curve/Tr2CurveConstant.js";
import { Tr2TranslationAdapter } from "../../npm/dist/trinity/curves/curve/Tr2TranslationAdapter.js";
import { TriValueBinding } from "../../npm/dist/trinity/core/binding/TriValueBinding.js";
import { Tr2ExternalParameter } from "../../npm/dist/trinity/core/binding/Tr2ExternalParameter.js";
import { TriTextureParameter } from "../../npm/dist/trinity/shader/parameter/TriTextureParameter.js";
import { ExecuteMainThreadActions } from "../../npm/dist/trinity/core/continueOnMainThread.js";

const OLD_DNA = "old:faction:race";
const NEW_DNA = "new:faction:race";
const SKIN_CHANGE = "res:/fisfx/skinchange/skin_change.black";

/**
 * The skin-change overlay's shape: one curve set whose curve runs two seconds, and an activation binding for each
 * ship, the old ship's named `old_`.
 * @returns {EveMeshOverlayEffect}
 */
function SkinChangeOverlay()
{
    const overlay = new EveMeshOverlayEffect(), set = new TriCurveSet(), curve = new Tr2CurveScalar();
    set.name = "skinChange";
    curve.name = "ActivationAmount";
    curve.AddKey(0, 0);
    curve.AddKey(2, 1);
    set.curves.Append(curve);
    for (const name of [ "old_activation", "new_activation" ])
    {
        const binding = new TriValueBinding();
        binding.name = name;
        binding.sourceObject = curve;
        binding.sourceAttribute = "currentValue";
        binding.destinationAttribute = "activationStrength";
        set.bindings.Append(binding);
    }
    overlay.curveSet = set;
    return overlay;
}

/**
 * Gives a ship a banner as the SOF builds one: an ImageMap aimed at by an external parameter named by its usage.
 * @param {EveShip2} native The ship.
 * @param {string} name The usage.
 * @param {string} path The image path.
 * @returns {TriTextureParameter} The ImageMap.
 */
function Banner(native, name, path)
{
    const map = new TriTextureParameter();
    map.name = "ImageMap";
    map.resourcePath = path;
    const externalParameter = new Tr2ExternalParameter();
    externalParameter.SetName(name);
    externalParameter.SetDestinationObject(map);
    externalParameter.SetDestinationAttribute("resourcePath");
    externalParameter.Initialize();
    native.externalParameters.Append(externalParameter);
    return map;
}

/**
 * A scene holding one wrapped ship, and a library whose Fetch builds a new ship for any DNA (with a corporation and
 * an alliance banner, and geometry that is good as `good` says) and returns the skin-change overlay for its path.
 * @param {object} t The test context.
 * @param {object} [options]
 * @param {boolean} [options.good=true] Whether a built ship's geometry is good.
 * @param {Function} [options.watch] The resource watch; by default it settles at once.
 * @param {EveMeshOverlayEffect} [options.overlay] What the skin-change path holds; by default its real shape.
 * @returns {Promise<{nativeScene: EveSpaceScene, scene: TnyScene, old: TnyShip, built: EveShip2[], fetched: string[]}>}
 */
async function Setup(t, { good = true, watch = async root => ({ object: root, failed: [] }),
    overlay = SkinChangeOverlay() } = {})
{
    const library = cjs;
    await library.Initialize();
    t.after(() => library.Shutdown());
    const nativeScene = new EveSpaceScene();
    t.after(() => nativeScene.Destruct());

    const built = [], fetched = [];
    t.mock.method(library, "Fetch", async source =>
    {
        fetched.push(source);
        if (source === SKIN_CHANGE) return overlay;
        const native = new EveShip2();
        native.mesh = new Tr2Mesh();
        t.mock.method(native.mesh, "GetGeometryResource", () => ({ IsGood: () => good }));
        Banner(native, "CorpLogoResPath", "res:/new/corp.dds");
        Banner(native, "AllianceLogoResPath", "res:/new/alliance.dds");
        built.push(native);
        return native;
    });
    t.mock.method(blue.resMan, "Watch", watch);

    const scene = TnyScene.fromWrapped(nativeScene);
    const old = TnyShip.fromWrapped(new EveShip2(), { dna: OLD_DNA });
    scene.AddObject(old);
    return { nativeScene, scene, old, built, fetched };
}

/**
 * Lets every pending promise settle.
 * @returns {Promise<void>}
 */
function Settle()
{
    return new Promise(resolve => setImmediate(resolve));
}

/**
 * Whether a ship is accepted for a skin change, not refused as already changing: a change from a type with no API
 * service, which fails as soon as it resolves, is asked for and left to fail.
 * @param {TnyScene} scene The scene.
 * @param {TnyShip} ship The ship.
 * @returns {Promise<boolean>}
 */
async function Accepted(scene, ship)
{
    const errors = [];
    scene.ChangeSkin(ship, { typeID: 587 }, () => {}, error => errors.push(error));
    const refused = errors.length !== 0;
    await Settle();
    return !refused && errors.length === 1 && /API service/.test(errors[0].message);
}

test("a second change of a ship whose change is running is refused", async t =>
{
    const { scene, old } = await Setup(t);
    const errors = [];
    scene.ChangeSkin(old, { dna: NEW_DNA }, () => {}, error => errors.push(error));
    scene.ChangeSkin(old, { dna: NEW_DNA }, () => {}, error => errors.push(error));
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /already changing/);
    await Settle();
    assert.equal(errors.length, 1, "the first change is still running");
});

test("a source that does not resolve calls onError and leaves the old ship, which can change again", async t =>
{
    const { nativeScene, scene, old, built } = await Setup(t);
    const error = await new Promise((resolve, reject) => scene.ChangeSkin(old, { typeID: 587 }, reject, resolve));
    assert.match(error.message, /API service to resolve a typeID/);
    assert.deepEqual(built, []);
    assert.deepEqual(Array.from(nativeScene.objects), [ old.wrapped ]);
    assert.deepEqual(scene.GetObjects(), [ old ]);
    assert.equal(old.IsDestructed(), false);
    assert.equal(await Accepted(scene, old), true, "the failed change no longer counts as running");
});

test("a load that fails ends the hidden new ship and leaves the old one", async t =>
{
    const failure = new Error("resource watch stalled"), watched = [];
    const { nativeScene, scene, old, built } = await Setup(t, { watch: async root =>
    {
        // Called after Setup has returned, so the scene is known here.
        watched.push([ root.display, nativeScene.objects.includes(root) ]);
        throw failure;
    } });
    const error = await new Promise((resolve, reject) => scene.ChangeSkin(old, { dna: NEW_DNA }, reject, resolve));
    assert.equal(error, failure);
    assert.deepEqual(watched, [ [ false, true ] ], "the new ship waits in the scene, hidden");
    assert.equal(built.length, 1);
    assert.deepEqual(Array.from(nativeScene.objects), [ old.wrapped ]);
    assert.equal(built[0].IsDestructed(), true);
    assert.deepEqual(scene.GetObjects(), [ old ]);
    assert.equal(old.IsDestructed(), false);
    assert.equal(old.wrapped.overlayEffects.length, 0);
});

test("geometry that is not good after loading calls onError and ends the new ship", async t =>
{
    const { nativeScene, scene, old, built } = await Setup(t, { good: false });
    const error = await new Promise((resolve, reject) => scene.ChangeSkin(old, { dna: NEW_DNA }, reject, resolve));
    assert.match(error.message, /geometry did not load/);
    assert.deepEqual(Array.from(nativeScene.objects), [ old.wrapped ]);
    assert.equal(built[0].IsDestructed(), true);
    assert.equal(old.IsDestructed(), false);
});

test("a skin change builds a new wrapper, carries the old ship's state, shares its motion and ends it after the overlay", async t =>
{
    const { nativeScene, scene, old, built, fetched } = await Setup(t);
    const from = old.wrapped;
    const translation = new Tr2TranslationAdapter(), rotation = new Tr2CurveConstant();
    from.translationCurve = translation;
    from.rotationCurve = rotation;
    from.worldTransform.set([ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 20, 30, 1 ]);
    from.SetControllerVariable("Siege", 1);
    Banner(from, "AllianceLogoResPath", "res:/old/alliance.dds");
    old.SetValues({ name: "Rusty", killCount: 7, age: 10, shield: 0.25, activationStrength: 0.5, maxSpeed: 300 });

    let completed = null;
    scene.ChangeSkin(old, { dna: NEW_DNA }, next => { completed = next; }, error => { throw error; });
    await Settle();

    assert.deepEqual(fetched, [ NEW_DNA, SKIN_CHANGE, SKIN_CHANGE ]);
    const to = built[0];
    const next = scene.GetObjects()[1];
    assert.equal(next.constructor, TnyShip);
    assert.equal(next.wrapped, to);
    assert.notEqual(next.id, old.id);
    assert.equal(next.identity.dna, NEW_DNA, "a fresh identity");
    assert.deepEqual(Array.from(nativeScene.objects), [ from, to ], "the new ship is not listed twice");

    assert.equal(next.name, "Rusty");
    assert.equal(to.name, "Rusty");
    assert.deepEqual([ next.killCount, next.age, next.shield, next.maxSpeed ], [ 7, 10, 0.25, 300 ]);
    assert.equal(to.displayKillCounterValue, 7);
    assert.equal(to.GetControllerVariables().Siege, 1, "the controller variable table is replayed");
    const paths = to.externalParameters.map(parameter => parameter.GetValue());
    assert.deepEqual(paths, [ "res:/new/corp.dds", "res:/old/alliance.dds" ], "banners carry by name");

    assert.equal(to.translationCurve, translation, "motion is shared");
    assert.equal(to.rotationCurve, rotation);
    assert.deepEqual(Array.from(to.worldTransform), Array.from(from.worldTransform));
    assert.equal(to.display, true, "shown once the transition starts");
    assert.equal(from.overlayEffects.length, 1);
    assert.equal(to.overlayEffects.length, 1);
    const copies = [ from.overlayEffects[0], to.overlayEffects[0] ];
    for (const overlay of copies)
    {
        const destinations = overlay.curveSet.bindings.map(binding => binding.GetDestinationObject());
        assert.deepEqual(destinations, [ from, to ], "old_ bindings drive the old ship, the rest the new");
    }
    assert.equal(completed, null);

    const curveSet = copies[1].curveSet;
    curveSet.Update(0);
    assert.equal(completed, null);
    curveSet.Update(10);
    assert.equal(completed, null, "the stop callback only queues the work");
    assert.equal(to.overlayEffects.length, 1, "no list changes inside the update");
    assert.deepEqual(Array.from(nativeScene.objects), [ from, to ]);
    ExecuteMainThreadActions();

    assert.equal(completed, next);
    assert.equal(to.overlayEffects.length, 0);
    for (const copy of copies) assert.ok(copy.IsPendingDestruct() || copy.IsDestructed(), "the overlay copies end");
    assert.equal(to.activationStrength, 0.5, "the carried activationStrength");
    assert.deepEqual([ to.clipSphereFactor, to.clipSphereFactor2 ], [ 0, 0 ]);
    assert.equal(from.translationCurve, null, "the shared motion left the old ship before it ended");
    assert.equal(from.rotationCurve, null);
    assert.equal(to.translationCurve, translation);
    assert.equal(from.IsDestructed(), true);
    assert.equal(old.IsDestructed(), true);
    assert.deepEqual(Array.from(nativeScene.objects), [ to ]);
    assert.deepEqual(scene.GetObjects(), [ next ]);
    assert.equal(await Accepted(scene, next), true, "the change is no longer running");
});

test("a ship on a Destiny ball hands the ball to the new ship and the old ship lets go of it", async t =>
{
    const { scene, old, built } = await Setup(t);
    const commands = [];
    const park = { SetMaxSpeed: (...a) => commands.push([ "SetMaxSpeed", ...a ]), SetBallMass: (...a) => commands.push([ "SetBallMass", ...a ]),
        SetBallAgility: (...a) => commands.push([ "SetBallAgility", ...a ]) };
    const ball = { mPark: park, mId: 7n, vx: 0, vy: 0, vz: 0, maxVelocity: 300 };
    old.SetValues({ mass: 2e6, agility: 0.5 });
    old.SetBall(ball);
    commands.length = 0;

    let completed = null;
    scene.ChangeSkin(old, { dna: NEW_DNA }, next => { completed = next; }, error => { throw error; });
    await Settle();
    const to = built[0], next = scene.GetObjects()[1];
    assert.equal(next._ball, ball);
    assert.equal(to.translationCurve, ball);
    assert.equal(to.rotationCurve, ball);
    assert.deepEqual(commands, [ [ "SetMaxSpeed", 7n, 300 ], [ "SetBallMass", 7n, 2e6 ], [ "SetBallAgility", 7n, 0.5 ] ],
        "the new ship takes the carried max speed, mass and agility onto the ball");

    to.overlayEffects[0].curveSet.Update(0);
    to.overlayEffects[0].curveSet.Update(10);
    ExecuteMainThreadActions();
    assert.equal(completed, next);
    assert.equal(old.IsDestructed(), true);
    assert.equal(old.wrapped.translationCurve, null, "the ball left the old ship before it ended");
    assert.equal(old.wrapped.rotationCurve, null);
    assert.equal(to.translationCurve, ball);
    next.SetBall(null);
});

test("a transition that throws calls onError once, ends the new ship and leaves the shared motion on the old one", async t =>
{
    // An overlay with no curve set makes _StartSkinChange throw after the new ship shares the old one's curves.
    const { nativeScene, scene, old, built } = await Setup(t, { overlay: new EveMeshOverlayEffect() });
    const translation = new Tr2TranslationAdapter(), rotation = new Tr2CurveConstant();
    old.wrapped.translationCurve = translation;
    old.wrapped.rotationCurve = rotation;

    const errors = [];
    scene.ChangeSkin(old, { dna: NEW_DNA }, () => assert.fail("the change completed"), error => errors.push(error));
    await Settle();
    assert.equal(errors.length, 1);
    assert.ok(errors[0] instanceof TypeError);
    assert.equal(built[0].IsDestructed(), true);
    assert.deepEqual(Array.from(nativeScene.objects), [ old.wrapped ]);
    assert.deepEqual(scene.GetObjects(), [ old ]);
    assert.equal(old.wrapped.translationCurve, translation);
    assert.equal(old.wrapped.rotationCurve, rotation);
    assert.equal(translation.IsDestructed(), false, "the shared curves were taken off the new ship before it ended");
    assert.equal(rotation.IsDestructed(), false);
    assert.equal(await Accepted(scene, old), true);
});
