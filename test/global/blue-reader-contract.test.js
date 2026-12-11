import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { IBlueObjectBuilder } from "../../npm/dist/blue/interfaces/IBlueObjectBuilder.js";
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { GraphReader } from "../../npm/dist/blue/formats/graph/GraphReader.js";
import { IRootReaderException } from "../../npm/dist/blue/format/IRootReaderException.js";
import { InvalidAttributeException } from "../../npm/dist/blue/format/InvalidAttributeException.js";

for (const Constructor of [BlackReader, YamlReader, GraphReader])
{
    test(Constructor.name + " inherits the selected concrete builder root chain", () =>
    {
        const reader = new Constructor();
        assert.ok(reader instanceof IBlueObjectBuilder);
        assert.equal(Object.getPrototypeOf(Constructor.prototype), IBlueObjectBuilder.prototype);
    });

    test(Constructor.name + " root values copy clone and notification doors forward exact identities", () =>
    {
        const reader = new Constructor();
        const values = {};
        const options = {};
        const source = new Constructor();
        const keys = ["member"];
        const marker = {};
        const operations = [
            ["GetValues", [options], [reader, options]],
            ["SetValues", [values, options], [reader, values, options]],
            ["Copy", [source, options], [reader, source, options]],
            ["Clone", [options], [reader, options]],
            ["OnModified", [keys, options], [reader, keys, options]]
        ];
        for (const [name, args, expected] of operations)
        {
            const original = blue.classes.graph[name];
            const calls = [];
            blue.classes.graph[name] = (...received) =>
            {
                calls.push(received);
                return marker;
            };
            try
            {
                assert.equal(reader[name](...args), marker);
                assert.equal(calls.length, 1);
                assert.equal(calls[0].length, expected.length);
                expected.forEach((value, index) => assert.equal(calls[0][index], value));
            }
            finally
            {
                blue.classes.graph[name] = original;
            }
        }
        assert.equal(reader.IsDestructed(), false);
        assert.equal(reader.IsPendingDestruct(), false);
        const guid = reader.GetGuid();
        assert.equal(reader.GetGuid(), guid);
    });
}

for (const Constructor of [IRootReaderException, InvalidAttributeException])
{
    test(Constructor.name + " retains the selected Error identity and message without legacy custom name", () =>
    {
        const error = new Constructor("reader failure");
        assert.equal(error.message, "reader failure");
        assert.ok(error instanceof Error);
        assert.ok(error instanceof IRootReaderException);
        assert.equal(error instanceof TypeError, false);
        assert.equal(error.name, "Error");
        assert.equal(Object.hasOwn(error, "name"), false);
        assert.equal(String(error), "Error: reader failure");
    });
}

test("our Graph reader clears cached events in OnDestruct and actual ending runs once", () =>
{
    const reader = new GraphReader();
    reader._eventList = [{ held: true }];
    assert.equal(reader.OnDestruct({ reason: "cleanup control" }), true);
    assert.equal(reader._eventList, null);
    assert.equal(Object.hasOwn(GraphReader.prototype, "_Destructor"), false);
    reader._eventList = [{ held: true }];
    assert.equal(reader.Destruct(), true);
    assert.equal(reader.IsDestructed(), true);
    assert.equal(reader._eventList, null);
    assert.equal(reader.Destruct(), false);
});
