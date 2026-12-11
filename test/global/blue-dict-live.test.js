import assert from "node:assert/strict";
import test from "node:test";
import * as Blue from "../../npm/dist/blue/index.js";

test("live Blue exports the native dictionary with its original Dict factory identity", () =>
{
    assert.equal(typeof Blue.BlueDict, "function");
    const value = Blue.blue.classes.CreateInstance("Dict");
    assert.equal(value.constructor, Blue.BlueDict);
    assert.equal(value.ClassType().classId, "Dict");
});

test("the live dictionary answers the single public IBlueDict and native copier interfaces", () =>
{
    assert.equal(typeof Blue.IBlueDict, "function");
    assert.equal(typeof Blue.BlueDict, "function");
    const value = Blue.blue.classes.CreateInstance("Dict");
    assert.equal(value.QueryInterface(Blue.IBlueDict), value);
    assert.equal(value.QueryInterface(Blue.ICopierCustomAssignment), value);
    assert.equal(value.QueryInterface(Blue.IRoot), value);
    const plain = new Blue.IRoot();
    assert.equal(Blue.blue.classes.QueryThisInterface(plain, Blue.IBlueDict, Blue.IRoot,
        Blue.BlueClasses.BLUEQIOPT.BEQI_SILENT), null);
});

test("live IBlueDict retains all four abstract obligations", () =>
{
    assert.equal(typeof Blue.IBlueDict, "function");
    const value = Object.create(Blue.IBlueDict.prototype);
    for (const [name, args] of [["GetLength", ""], ["Subscript", "key"], ["AssignSubscript", "key, value"], ["GetKey", "index"]])
    {
        assert.throws(() => value[name](), {message: `IBlueDict.${name}(${args}) must be implemented.`});
    }
});
