import assert from "node:assert/strict";
import test from "node:test";
import "../../npm/dist/blue/index.js";
import { TnyShip } from "../../npm/dist/wrap/objects/TnyShip.js";
import { EveShip2 } from "../../npm/dist/trinity/eve/spaceObject/EveShip2.js";
import { Tr2Controller } from "../../npm/dist/trinity/controllers/Tr2Controller.js";
import { Tr2ControllerFloatVariable } from "../../npm/dist/trinity/controllers/expression/Tr2ControllerFloatVariable.js";
import { Type } from "../../npm/dist/trinity/controllers/enums.js";

/**
 * A declared controller variable holding its default.
 * @param {string} name The variable's name.
 * @param {number} variableType Its Tr2ControllerFloatVariable.Type.
 * @param {number} value Its default and current value.
 * @returns {Tr2ControllerFloatVariable}
 */
function variable(name, variableType, value)
{
    return Object.assign(new Tr2ControllerFloatVariable(), { name, variableType, defaultValue: value, value });
}

/**
 * A ship whose two controllers declare siege and stance variables, a private one, one Carbon sets itself, and a
 * second declaration of a name with another type and value.
 * @returns {{native: EveShip2, controllers: Tr2Controller[]}}
 */
function controlledShip()
{
    const native = new EveShip2(), first = new Tr2Controller(), second = new Tr2Controller();
    for (const each of [ variable("InSiegeMode", Type.BOOLEAN, 0), variable("ShieldDamage", Type.FLOAT, 1), variable("_private", Type.FLOAT, 2) ])
        first.variables.Append(each);
    for (const each of [ variable("InSiegeMode", Type.FLOAT, 0.5), variable("ShipStance", Type.ENUM, 3) ])
        second.variables.Append(each);
    native.controllers.Append(first);
    native.controllers.Append(second);
    return { native, controllers: [ first, second ] };
}

test("discovery makes one item per declared name, the first declaration giving its type and value", () =>
{
    const ship = TnyShip.fromWrapped(controlledShip().native);
    const items = ship.GetValues({ skipGUIDs: true }).controllerVariables;
    assert.deepEqual(items.map(item => [ item._type, item.name, item.variableType, item.value ]), [
        [ "TnyControllerVariable", "InSiegeMode", Type.BOOLEAN, 0 ],
        [ "TnyControllerVariable", "_private", Type.FLOAT, 2 ],
        [ "TnyControllerVariable", "ShipStance", Type.ENUM, 3 ]
    ]);
});

test("the variables EveSpaceObject2 sets itself make no item", () =>
{
    const { native, controllers } = controlledShip();
    const carbon = [ "DirtLevel", "ActivationStrength", "ShieldDamage", "ArmorDamage", "HullDamage", "ClipSphereFactor", "ClipSphereFactor2" ];
    for (const name of carbon) controllers[0].variables.Append(variable(name, Type.FLOAT, 0));
    const ship = TnyShip.fromWrapped(native);
    assert.ok(ship.controllerVariables.every(item => !carbon.includes(item.name)));
    assert.equal(ship.controllerVariables.length, 3);
});

test("discovery sets nothing on the object", () =>
{
    const { native, controllers } = controlledShip();
    const before = native.GetControllerVariables();
    const ship = TnyShip.fromWrapped(native);
    assert.equal(ship.controllerVariables.length, 3);
    assert.deepEqual(native.GetControllerVariables(), before);
    assert.equal(controllers[1].GetVariableByName("InSiegeMode").GetValue(), 0.5, "the second declaration keeps its own value");
});

test("a change to an item's value sets it through the object's SetControllerVariable", () =>
{
    const { native, controllers } = controlledShip();
    const ship = TnyShip.fromWrapped(native);
    const siege = ship.controllerVariables.find(item => item.name === "InSiegeMode");
    siege.value = 1;
    siege.OnModified("value");
    assert.equal(native.GetControllerVariables().InSiegeMode, 1);
    for (const controller of controllers) assert.equal(controller.GetVariableByName("InSiegeMode").GetValue(), 1);
});

test("a UI edit through GetValues and SetValues sets the variable on the object", () =>
{
    const { native, controllers } = controlledShip();
    const ship = TnyShip.fromWrapped(native);
    const values = ship.GetValues();
    values.controllerVariables[2].value = 1;
    ship.SetValues(values);
    assert.equal(native.GetControllerVariables().ShipStance, 1);
    assert.equal(controllers[1].GetVariableByName("ShipStance").GetValue(), 1);
    assert.equal(ship.controllerVariables[2].value, 1);
});

test("discovery again keeps the items and their values, aiming them at the new object", () =>
{
    const ship = TnyShip.fromWrapped(controlledShip().native);
    const items = [ ...ship.controllerVariables ];
    items[0].value = 1;

    const { native, controllers } = controlledShip();
    controllers[1].variables.Append(variable("IsAttacking", Type.BOOLEAN, 0));
    const old = ship.wrapped;
    ship.wrapped = native;
    ship._Discover(null);
    assert.ok(items.every((item, i) => ship.controllerVariables[i] === item), "the same items, the new name after them");
    assert.deepEqual(ship.controllerVariables.map(item => [ item.name, item.value ]), [
        [ "InSiegeMode", 1 ], [ "_private", 2 ], [ "ShipStance", 3 ], [ "IsAttacking", 0 ]
    ]);
    items[0].OnModified("value");
    assert.equal(native.GetControllerVariables().InSiegeMode, 1);
    assert.ok(!Object.hasOwn(old.GetControllerVariables(), "InSiegeMode"), "the old object hears nothing");
});

test("fromWrapped discovers before it starts the controllers", t =>
{
    const { native } = controlledShip();
    const order = [], discover = TnyShip.prototype._Discover;
    t.mock.method(TnyShip.prototype, "_Discover", function(dna)
    {
        order.push("discover");
        return discover.call(this, dna);
    });
    t.mock.method(native, "StartControllers", () => order.push("start"));
    TnyShip.fromWrapped(native);
    assert.deepEqual(order, [ "discover", "start" ]);
});
