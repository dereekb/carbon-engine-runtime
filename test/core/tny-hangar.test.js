import assert from "node:assert/strict";
import test from "node:test";
import { cjs } from "../../npm/dist/core/CjsLibrary.js";
import { TnyHangar } from "../../npm/dist/wrap/TnyHangar.js";
import { TnyShip } from "../../npm/dist/wrap/objects/TnyShip.js";
import { EveSpaceScene } from "../../npm/dist/trinity/eve/scene/EveSpaceScene.js";
import { EveStation2 } from "../../npm/dist/trinity/eve/spaceObject/EveStation2.js";
import { EveShip2 } from "../../npm/dist/trinity/eve/spaceObject/EveShip2.js";
import { EveChildContainer } from "../../npm/dist/trinity/eve/child/EveChildContainer.js";
import { EveChildMesh } from "../../npm/dist/trinity/eve/child/EveChildMesh.js";
import { EveMultiEffect } from "../../npm/dist/trinity/eve/effect/multiEffect/EveMultiEffect.js";
import { Tr2Controller } from "../../npm/dist/trinity/controllers/Tr2Controller.js";
import { Tr2ControllerFloatVariable } from "../../npm/dist/trinity/controllers/expression/Tr2ControllerFloatVariable.js";
import { EveMeshOverlayEffect } from "../../npm/dist/trinity/eve/overlays/EveMeshOverlayEffect.js";
import { EveLocatorSets } from "../../npm/dist/trinity/eve/locator/EveLocatorSets.js";
import { Locator } from "../../npm/dist/trinity/eve/locator/Locator.js";
import { Tr2Mesh } from "../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import { blue } from "../../npm/dist/blue/index.js";
import { TriCurveSet } from "../../npm/dist/trinity/curves/TriCurveSet.js";
import { Tr2CurveScalar } from "../../npm/dist/trinity/curves/curve/Tr2CurveScalar.js";
import { TriValueBinding } from "../../npm/dist/trinity/core/binding/TriValueBinding.js";
import { ExecuteMainThreadActions } from "../../npm/dist/trinity/core/continueOnMainThread.js";

const DNA = "hangar:faction:race";
const SHIP_DNA = "ship:faction:race";

/**
 * A layout-built hangar: a small bay at (100, 0, 0) and a medium one at
 * (-200, 0, 0), each with its camera transition point, and one small exit
 * point beside the small bay.
 * @returns {EveStation2}
 */
/**
 * A locator set as the hull's ownedLocatorSets holds it: one locator at a position.
 * @param {string} name The set's name.
 * @param {number[]} position The locator's position.
 * @returns {EveLocatorSets}
 */
function LocatorSet(name, position)
{
    const set = new EveLocatorSets(), locator = new Locator();
    set.name = name;
    locator.position.set(position);
    set.locators.Append(locator);
    return set;
}

function LayoutHangar()
{
    const station = new EveStation2();
    const layouts = new EveChildContainer();
    layouts.name = "layouts";
    for (const [ placement, size, translation, camera ] of [
        [ "small_dock_ships", "small", [ 100, 0, 0 ], [ 0, 10, 0 ] ],
        [ "medium_dock_ships", "medium", [ -200, 0, 0 ], [ 0, 20, 0 ] ] ])
    {
        const container = new EveChildContainer();
        container.name = placement;
        const hull = new EveChildMesh();
        hull.translation.set(translation);
        hull.ownedLocatorSets = [ LocatorSet(`${size}_dock_camera_transition_points`, camera) ];
        container.objects.Append(hull);
        layouts.objects.Append(container);
    }
    const hull = new EveChildMesh();
    hull.name = "Hull";
    hull.ownedLocatorSets = [ LocatorSet("small_dock_exit_points", [ 100, 0, 50 ]) ];
    layouts.objects.Append(hull);
    station.effectChildren.Append(layouts);
    return station;
}

/**
 * A docker whose dissolve lasts the given seconds.
 * @param {number} seconds dematerializationDuration.
 * @returns {EveMultiEffect}
 */
function Docker(seconds)
{
    const effect = new EveMultiEffect(), controller = new Tr2Controller(), variable = new Tr2ControllerFloatVariable();
    Object.assign(variable, { name: "dematerializationDuration", value: seconds });
    controller.variables.Append(variable);
    effect.controllers.Append(controller);
    return effect;
}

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
 * A library whose Fetch returns the hangar for DNA, a new docker for the docker path (failing once `dockerLimit`
 * dockers have been made), a new ship with good geometry for the ship DNA, and the skin-change overlay.
 * @param {object} t The test context.
 * @param {number} [seconds=30] Each docker's dissolve time.
 * @param {number} [dockerLimit=Infinity] How many dockers load before the docker fetch fails.
 * @returns {Promise<{station: EveStation2, dockers: EveMultiEffect[], ships: EveShip2[], fetched: string[]}>}
 */
async function Library(t, seconds = 30, dockerLimit = Infinity)
{
    const library = cjs;
    t.after(() => library.Shutdown());
    await library.Initialize();
    const station = LayoutHangar(), dockers = [], ships = [], fetched = [], overlay = SkinChangeOverlay();
    t.mock.method(library, "Fetch", async source =>
    {
        fetched.push(source);
        if (source === DNA) return station;
        if (source === TnyHangar.docker)
        {
            if (dockers.length >= dockerLimit) throw new Error("docker unavailable");
            dockers.push(Docker(seconds));
            return dockers.at(-1);
        }
        if (source === SHIP_DNA)
        {
            const ship = new EveShip2();
            ship.mesh = new Tr2Mesh();
            t.mock.method(ship.mesh, "GetGeometryResource", () => ({ IsGood: () => true }));
            ships.push(ship);
            return ship;
        }
        if (source.startsWith("res:/fisfx/skinchange/")) return overlay;
        throw new Error(`unexpected fetch ${source}`);
    });
    t.mock.method(blue.resMan, "Watch", async root => ({ object: root, failed: [] }));
    return { station, dockers, ships, fetched };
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
 * @param {TnyHangar} hangar The hangar.
 * @param {TnyShip} ship The ship.
 * @returns {Promise<boolean>}
 */
async function Accepted(hangar, ship)
{
    const errors = [];
    hangar.ChangeSkin(ship, { typeID: 587 }, () => {}, error => errors.push(error));
    const refused = errors.length !== 0;
    await Settle();
    return !refused && errors.length === 1 && /API service/.test(errors[0].message);
}

test("fetchInto builds the hangar into the caller's scene, leaves its values and finds its bays", async t =>
{
    const { station, fetched } = await Library(t);
    const scene = new EveSpaceScene(), bystander = new EveShip2();
    t.after(() => scene.Destruct());
    scene.objects.Append(bystander);
    scene.sunDiffuseColor.set([ 0.5, 0.25, 0.125, 1 ]);
    const postprocess = scene.postprocess;

    const hangar = await TnyHangar.fetchInto(scene, { dna: DNA });
    assert.equal(hangar.wrapped, scene);
    assert.deepEqual(fetched, [ DNA ], "no scene file is fetched");
    assert.equal(hangar.hangar.wrapped, station);
    assert.deepEqual(Array.from(scene.objects), [ bystander, station ]);
    assert.deepEqual(hangar.GetObjects(), [ hangar.hangar ]);
    assert.deepEqual(Array.from(scene.sunDiffuseColor), [ 0.5, 0.25, 0.125, 1 ]);
    assert.equal(scene.postprocess, postprocess);

    assert.equal(hangar.kind, "layout");
    assert.deepEqual(hangar.GetBays(), [
        { index: 0, size: "small", occupied: false, position: [ 100, 0, 0 ], camera: [ 100, 10, 0 ] },
        { index: 1, size: "medium", occupied: false, position: [ -200, 0, 0 ], camera: [ -200, 20, 0 ] } ]);
    assert.deepEqual(hangar._bays[0].exit, [ 0, 0, 50, 50 ]);
    assert.equal(hangar._bays[1].exit, null);
});

test("fetchInto rejects anything but a live scene before fetching", async t =>
{
    const { fetched } = await Library(t);
    await assert.rejects(TnyHangar.fetchInto(new EveShip2(), { dna: DNA }), /live EveSpaceScene/);
    await assert.rejects(TnyHangar.fetchInto(null, { dna: DNA }), /live EveSpaceScene/);
    assert.deepEqual(fetched, []);
});

test("a ship built elsewhere docks with SetShip, and Destruct leaves the scene as it was", async t =>
{
    const { station, dockers } = await Library(t);
    const scene = new EveSpaceScene(), bystander = new EveShip2(), native = new EveShip2();
    t.after(() => scene.Destruct());
    scene.objects.Append(bystander);
    scene.objects.Append(native);
    const before = Array.from(scene.objects);

    const hangar = await TnyHangar.fetchInto(scene, { dna: DNA });
    const ship = TnyShip.fromWrapped(native, { dna: "a:b:c" });
    assert.equal(await hangar.SetShip(ship, { bay: 1, entry: "docked" }), ship);
    assert.equal(hangar.GetShip(1), ship);
    assert.equal(hangar.active, 1);
    assert.equal(hangar.GetBays()[1].occupied, true);
    assert.equal(dockers.length, 1);
    assert.deepEqual(Array.from(scene.objects), [ ...before, station, dockers[0] ], "the ship was already there");
    assert.deepEqual(hangar.GetObjects(), [ hangar.hangar ]);
    assert.deepEqual(Array.from(native.translationCurve.curves[0].value), [ -200, 0, 0 ]);

    hangar.Destruct();
    assert.equal(scene.objects.length, before.length);
    before.forEach((object, index) => assert.equal(scene.objects[index], object));
    for (const curve of [ "translationCurve", "rotationCurve", "modelRotationCurve", "modelTranslationCurve" ])
        assert.equal(native[curve], null, `${curve} is the ship's own again`);
    assert.deepEqual(hangar.GetObjects(), []);
    assert.equal(hangar.GetShip(1), null);
    assert.equal(station.IsDestructed(), true, "the hangar object was the hangar's own");
    assert.equal(dockers[0].IsDestructed(), true, "and so was the docking effect");
});

test("Destruct takes out the ships the hangar added, including one still dissolving", async t =>
{
    const { dockers } = await Library(t, 30);
    const scene = new EveSpaceScene(), bystander = new EveShip2();
    t.after(() => scene.Destruct());
    scene.objects.Append(bystander);

    const hangar = await TnyHangar.fetchInto(scene, { dna: DNA });
    const first = TnyShip.fromWrapped(new EveShip2()), second = TnyShip.fromWrapped(new EveShip2());
    await hangar.SetShip(first, { bay: 0 });
    await hangar.SetShip(second, { bay: 0, entry: "appear" });
    assert.equal(hangar._timers.size, 1, "the first ship is dissolving");
    assert.ok(scene.objects.includes(first.wrapped));
    assert.ok(scene.objects.includes(dockers[0]));

    hangar.Destruct();
    assert.equal(hangar._timers.size, 0);
    assert.deepEqual(Array.from(scene.objects), [ bystander ]);
    assert.equal(first.wrapped.translationCurve, null);
    assert.equal(second.wrapped.translationCurve, null);
    assert.deepEqual([ first, second ].map(ship => ship.wrapped.IsDestructed()), [ false, false ], "the ships are the caller's");
});

test("a dissolving ship the caller put in the scene stays there", async t =>
{
    const { dockers } = await Library(t, 0);
    const scene = new EveSpaceScene(), native = new EveShip2();
    t.after(() => scene.Destruct());
    scene.objects.Append(native);

    const hangar = await TnyHangar.fetchInto(scene, { dna: DNA });
    await hangar.SetShip(TnyShip.fromWrapped(native), { bay: 0 });
    const added = TnyShip.fromWrapped(new EveShip2());
    await hangar.SetShip(added, { bay: 0, entry: "appear" });
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(hangar._timers.size, 0);
    assert.ok(scene.objects.includes(native));
    assert.ok(!scene.objects.includes(dockers[0]));
    assert.equal(native.translationCurve, null);

    hangar.Destruct();
    assert.deepEqual(Array.from(scene.objects), [ native ]);
});

test("a skin change in a bay dissolves the old ship, seats the new one there with the docker's skinChange, and completes after the release", async t =>
{
    const { dockers, ships, fetched } = await Library(t, 0.02);
    const variables = t.mock.method(EveMultiEffect.prototype, "SetControllerVariable");
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());
    const hangar = await TnyHangar.fetchInto(scene, { dna: DNA });
    const old = TnyShip.fromWrapped(new EveShip2());
    await hangar.SetShip(old, { bay: 1 });

    let completed = null;
    hangar.ChangeSkin(old, { dna: SHIP_DNA }, next => { completed = next; }, error => { throw error; });
    await Settle();
    const next = hangar.GetShip(1);
    assert.equal(next.wrapped, ships[0]);
    assert.notEqual(next, old);
    assert.equal(next.wrapped.display, true);
    assert.ok(!fetched.some(source => source.startsWith("res:/fisfx/skinchange/")), "the docker needs no overlay");
    assert.equal(dockers.length, 2);
    assert.ok(variables.mock.calls.some(call => call.this === dockers[1] && call.arguments[0] === "skinChange" && call.arguments[1] === 1));
    assert.ok(variables.mock.calls.some(call => call.this === dockers[0] && call.arguments[0] === "materialize" && call.arguments[1] === 0));
    assert.equal(completed, null, "the old ship is still dissolving");
    assert.ok(scene.objects.includes(old.wrapped));

    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(completed, next);
    assert.equal(old.IsDestructed(), true);
    assert.ok(!scene.objects.includes(old.wrapped));
    assert.equal(old.wrapped.IsDestructed(), true, "ended, not only removed");
    assert.ok(!scene.objects.includes(dockers[0]));
    assert.ok(scene.objects.includes(dockers[1]));
    assert.deepEqual(hangar.GetObjects(), [ hangar.hangar, next ]);
    assert.equal(await Accepted(hangar, next), true, "the change is no longer running");
});

test("a skin change of a ship in no bay plays the space transition", async t =>
{
    const { dockers, ships, fetched } = await Library(t);
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());
    const hangar = await TnyHangar.fetchInto(scene, { dna: DNA });
    const old = TnyShip.fromWrapped(new EveShip2());
    hangar.AddObject(old);

    let completed = null;
    hangar.ChangeSkin(old, { dna: SHIP_DNA }, next => { completed = next; }, error => { throw error; });
    await Settle();
    const to = ships[0];
    assert.equal(fetched.filter(source => source.startsWith("res:/fisfx/skinchange/")).length, 2);
    assert.equal(dockers.length, 0);
    assert.equal(old.wrapped.overlayEffects.length, 1);
    assert.equal(to.overlayEffects.length, 1);

    to.overlayEffects[0].curveSet.Update(0);
    to.overlayEffects[0].curveSet.Update(10);
    ExecuteMainThreadActions();
    assert.equal(completed.wrapped, to);
    assert.equal(old.IsDestructed(), true);
    assert.ok(!scene.objects.includes(old.wrapped));
    assert.deepEqual(hangar.GetObjects(), [ hangar.hangar, completed ]);
    assert.deepEqual(hangar.GetBays().map(bay => bay.occupied), [ false, false ]);
});

test("a skin change whose seating fails calls onError once and ends the new ship", async t =>
{
    const { ships } = await Library(t, 0.02, 1);
    const scene = new EveSpaceScene();
    t.after(() => scene.Destruct());
    const hangar = await TnyHangar.fetchInto(scene, { dna: DNA });
    const old = TnyShip.fromWrapped(new EveShip2());
    await hangar.SetShip(old, { bay: 0 });

    const errors = [];
    let completed = null;
    hangar.ChangeSkin(old, { dna: SHIP_DNA }, next => { completed = next; }, error => errors.push(error));
    await Settle();
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /docker unavailable/);
    assert.equal(completed, null);
    assert.equal(ships[0].IsDestructed(), true);
    assert.ok(!scene.objects.includes(ships[0]));
    assert.equal(hangar.GetShip(0), null, "the new ship left the bay");
    assert.ok(!hangar.GetObjects().some(object => object.wrapped === ships[0]));
    assert.equal(await Accepted(hangar, old), true, "the failed change no longer counts as running");

    // The old ship's dissolve still runs; let it end before the scene does.
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(errors.length, 1, "onError was called once");
    assert.ok(!hangar.GetObjects().includes(old), "the dissolved old ship's wrapper is gone");
    assert.equal(old.wrapped.IsDestructed(), true);
    assert.equal(old.IsDestructed(), true);
    assert.equal(completed, null);
});
