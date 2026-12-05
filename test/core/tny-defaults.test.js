import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../src/blue/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { Copier } from "../../src/blue/exposure/Copier.js";
import { TnySpaceObjectIdentity } from "../../src/wrap/objects/TnySpaceObjectIdentity.js";
import { TnyShipIdentity } from "../../src/wrap/objects/TnyShipIdentity.js";
import { TnySkinIdentity } from "../../src/wrap/objects/TnySkinIdentity.js";
import { TnySkinrIdentity } from "../../src/wrap/objects/TnySkinrIdentity.js";
import { TnySpaceObject } from "../../src/wrap/objects/TnySpaceObject.js";
import { TnyMobile } from "../../src/wrap/objects/TnyMobile.js";
import { TnyStationary } from "../../src/wrap/objects/TnyStationary.js";
import { TnyShip } from "../../src/wrap/objects/TnyShip.js";
import { EveShip2 } from "../../src/trinity/eve/spaceObject/EveShip2.js";
import { EveImpactOverlay } from "../../src/trinity/eve/EveImpactOverlay.js";
import { EveSOFDNA } from "../../src/sof/EveSOFDNA.js";
import { Tr2Controller } from "../../src/trinity/controllers/Tr2Controller.js";
import { Tr2ControllerFloatVariable } from "../../src/trinity/controllers/expression/Tr2ControllerFloatVariable.js";

const graph = blue.classes.graph;
const constructors = [ TnySpaceObjectIdentity, TnyShipIdentity, TnySkinIdentity, TnySkinrIdentity,
    TnySpaceObject, TnyMobile, TnyStationary, TnyShip ];
const impacts = [ "shieldboost", "shieldhardening", "armorhardening", "armorrepair", "hullrepair" ];
const states = [ "warp", "dock", "siege", "attack", "stance" ];

for (const Constructor of [ TnySpaceObjectIdentity, TnyShipIdentity ])
{
    test(`${Constructor.name} selected identity defaults`, () =>
    {
        const identity = new Constructor();
        for (const key of [ "typeID", "graphicID" ]) assert.equal(identity[key], -1, key);
        for (const key of [ "dna", "typeName", "hull", "faction", "race" ]) assert.equal(identity[key], "", key);
    });
}
test("skin identity defaults", () =>
{
    const skin = new TnySkinIdentity();
    assert.equal(skin.skinID, -1);
    assert.equal(skin.name, "");
    assert.equal(skin.material, "");
});
test("skinr identity defaults", () =>
{
    const skin = new TnySkinrIdentity();
    for (const key of [ "name", "author", "line", "seller" ]) assert.equal(skin[key], "", key);
});
test("object identities remain nullable", () =>
{
    const identity = new TnyShipIdentity();
    assert.equal(identity.skin, null);
    assert.equal(identity.skinr, null);
});
for (const Constructor of [ TnySpaceObject, TnyMobile, TnyStationary, TnyShip ])
{
    test(`${Constructor.name} damage and activation defaults`, () =>
    {
        const object = new Constructor();
        for (const key of [ "activationStrength", "shield", "armor", "hull" ]) assert.equal(object[key], 1, key);
    });
}
for (const Constructor of constructors)
{
    for (const target of [ "values", "json" ])
    {
        test(`${Constructor.name} ${target} default round trip`, () =>
        {
            const original = new Constructor();
            const values = graph.GetValues(original, { target });
            const copy = graph.ClassFrom(Constructor, values, { target, skipInitialize: true });
            assert.deepEqual(graph.GetValues(copy, { target }), values);
        });
    }
    test(`${Constructor.name} graph Clone agrees with native Copier`, () =>
    {
        const original = new Constructor();
        const native = Copier.convertOptionsToCarbon({ allowedOrigins: ClassInfo.valuesOrigins }).CloneTo(original);
        const clone = graph.Clone(original);
        assert.notEqual(native, null);
        assert.notEqual(clone, null);
        assert.deepEqual(graph.GetValues(clone), graph.GetValues(native));
    });
}
test("killCount default is always present", () =>
{
    const ship = new TnyShip();
    assert.equal(ship.killCount, 0);
    assert.equal(graph.GetValues(ship).killCount, 0);
    assert.ok(!Object.hasOwn(graph.GetValues(ship), "displayKillCounterValue"));
});
test("no-decal killCount reads and writes the native member", () =>
{
    const native = new EveShip2();
    assert.equal(native.decals.length, 0);
    native.displayKillCounterValue = 12;
    const ship = TnyShip.fromWrapped(native);
    assert.equal(ship.GetValues().killCount, 12);
    assert.ok(Object.hasOwn(ship.GetTypeInfo()[2], "killCount"));
    assert.ok(!Object.hasOwn(ship.GetTypeInfo()[2], "displayKillCounterValue"));
    const heard = [];
    ship._onModified = key => heard.push(key);
    ship.SetValues({ killCount: 17 });
    assert.equal(native.displayKillCounterValue, 17);
    ship.SetValues({ killCount: 1001 });
    assert.equal(native.displayKillCounterValue, 999);
    assert.deepEqual(heard, [ "killCount", "killCount" ]);
});
test("damage rows are offered without an overlay", () =>
{
    const native = new EveShip2();
    assert.equal(native.impactOverlay, null);
    const ship = TnyShip.fromWrapped(native);
    for (const key of [ "shield", "armor", "hull" ])
    {
        assert.equal(ship.GetValues()[key], 1, key);
        assert.ok(Object.hasOwn(ship.GetTypeInfo()[2], key), key);
    }
});
test("no-overlay damage writes reach the native owner", t =>
{
    const native = new EveShip2();
    const ship = TnyShip.fromWrapped(native);
    const calls = [];
    t.mock.method(native, "SetImpactDamageState", (...args) => calls.push(args));
    ship.SetValues({ shield: 0.5, armor: 0.25, hull: 0.75 });
    assert.deepEqual([ ship.shield, ship.armor, ship.hull ], [ 0.5, 0.25, 0.75 ]);
    assert.equal(calls.length, 3);
    for (const call of calls) assert.deepEqual(call, [ 0.5, 0.25, 0.75, true ]);
});
test("missing parser identity parts use empty strings", t =>
{
    const previous = blue.sof;
    t.after(() =>
    {
        blue.sof = previous;
    });
    blue.sof = { dataMgr: {} };
    // The wrapper boundary is exercised with a parser reporting valid but absent names.
    // No real content parse or SOF service is claimed by this controlled result.
    t.mock.method(EveSOFDNA.prototype, "Setup", function ()
    {
        this.hullDatas = [ {} ];
        this.factionData = {};
        this.raceData = {};
        this.hullNames = [];
        this.factionName = "";
        this.raceName = "";
    });
    const identity = new TnySpaceObject()._Identity("hull:faction:race");
    assert.equal(identity.dna, "hull:faction:race");
    for (const key of [ "hull", "faction", "race" ]) assert.equal(identity[key], "", key);
});
test("impact rows stay absent after discovery and Sync", () =>
{
    const native = new EveShip2();
    native.impactOverlay = new EveImpactOverlay();
    const ship = TnyShip.fromWrapped(native);
    ship.Sync();
    const values = ship.GetValues(), members = ship.GetTypeInfo()[2];
    for (const key of impacts)
    {
        assert.ok(!Object.hasOwn(ship, key), key);
        assert.ok(!Object.hasOwn(values, key), key);
        assert.ok(!Object.hasOwn(members, key), key);
    }
});
test("UI state rows stay absent with controllers present after Sync", () =>
{
    const native = new EveShip2(), controller = new Tr2Controller();
    for (const name of [ "IsWarping", "isDocked", "InSiegeMode", "IsAttacking" ])
    {
        const variable = new Tr2ControllerFloatVariable();
        variable.name = name;
        variable.value = 1;
        controller.variables.Append(variable);
    }
    native.controllers.Append(controller);
    const ship = TnyShip.fromWrapped(native);
    ship.Sync();
    const values = ship.GetValues(), members = ship.GetTypeInfo()[2];
    for (const key of states)
    {
        assert.ok(!Object.hasOwn(ship, key), key);
        assert.ok(!Object.hasOwn(values, key), key);
        assert.ok(!Object.hasOwn(members, key), key);
    }
    assert.ok(ship.controllers.GetVariableNames().includes("IsWarping"));
});
test("unselected scalar defaults remain unchanged", () =>
{
    const ship = new TnyShip();
    for (const [ key, value ] of Object.entries({ speed: 0, maxSpeed: 1, age: 0, alwaysOn: true,
        alwaysOnIntensity: 1, warpIntensity: 0, staticTrailLength: 0 })) assert.equal(ship[key], value, key);
});
test("generic unsupported writes retain current null behavior", () =>
{
    const ship = TnyShip.fromWrapped(new EveShip2());
    ship.SetValues({ alwaysOnIntensity: 0.5 });
    assert.equal(ship.alwaysOnIntensity, null);
});
test("ball detach retains current speed null behavior", () =>
{
    const ship = TnyShip.fromWrapped(new EveShip2());
    ship.SetBall(null);
    assert.equal(ship.speed, null);
    assert.equal(ship.wrapped.translationCurve, null);
    assert.equal(ship.wrapped.rotationCurve, null);
});

// The remaining scalar row is not among the five removed impact fields.
test("cloak default is a boolean before native attachment", () =>
{
    assert.equal(new TnySpaceObject().cloak, false);
    assert.equal(new TnyShip().cloak, false);
});
test("current null cloak is independently refused by the public values door", () =>
{
    assert.throws(() => new TnySpaceObject().SetValues({ cloak: null }), /cloak refuses null/);
});

test("mass and agility are kept without a ball and applied to the Destiny ball while one is attached", () =>
{
    const ship = TnyShip.fromWrapped(new EveShip2());
    assert.equal(ship.GetValues().mass, 0, "the ball's default mass");
    assert.equal(ship.GetValues().agility, 1, "the ball's default agility");
    // A stand-in with the park commands TnyShip uses; the runtime never imports Destiny.
    const commands = [];
    const park = { SetMaxSpeed: () => {}, SetBallMass: (...a) => commands.push([ "SetBallMass", ...a ]),
        SetBallAgility: (...a) => commands.push([ "SetBallAgility", ...a ]) };
    const ball = { mPark: park, mId: 7n, vx: 0, vy: 0, vz: 0, maxVelocity: 300 };
    ship.SetValues({ mass: 2e6, agility: 0.5 });
    assert.deepEqual(commands, [], "no ball, no park");
    assert.equal(ship.GetValues().mass, 2e6);
    assert.equal(ship.GetValues().agility, 0.5);
    ship.SetBall(ball);
    assert.deepEqual(commands, [ [ "SetBallMass", 7n, 2e6 ], [ "SetBallAgility", 7n, 0.5 ] ]);
    commands.length = 0;
    ship.SetValues({ agility: 0.75 });
    assert.deepEqual(commands, [ [ "SetBallAgility", 7n, 0.75 ] ]);
    commands.length = 0;
    ship.SetValues({ mass: 2.5e6 });
    assert.deepEqual(commands, [ [ "SetBallMass", 7n, 2.5e6 ] ]);
    commands.length = 0;
    ship.SetValues({ mass: -5 });
    assert.deepEqual(commands, [ [ "SetBallMass", 7n, 0 ] ], "clamped to the row's minimum; Carbon's setter then ignores it");
    ship.SetBall(null);
    commands.length = 0;
    ship.SetValues({ mass: 3e6 });
    assert.deepEqual(commands, []);
    assert.equal(ship.GetValues().mass, 3e6);
});
