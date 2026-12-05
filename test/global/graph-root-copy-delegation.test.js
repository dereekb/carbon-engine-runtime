import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot } from "../../src/blue/index.js";
import { meta } from "../../src/global/blueexposure/index.js";
import { BlueList } from "../../src/blue/exposure/BlueList.js";
import { BlueStructureList } from "../../src/blue/exposure/BlueStructureList.js";
import { BlackReader } from "../../src/blue/formats/black/BlackReader.js";
import { YamlReader } from "../../src/blue/formats/yaml/YamlReader.js";

class Record
{
    value = 0;
}
meta.decorateField(Record, "value", meta.struct.FLOAT32_1(0));
meta.struct.define({ size: 4 })(Record);
meta.define({ name: "GraphCopyDelegationRecord" })(Record);

for (const [ Constructor, create ] of [
    [ BlueList, () => new BlueList(IRoot) ],
    [ BlueStructureList, () => new BlueStructureList(Record) ],
    [ BlackReader, () => new BlackReader() ],
    [ YamlReader, () => new YamlReader() ]
])
{
    test(`${Constructor.name}: Copy reaches the graph service with this destination`, context =>
    {
        const dest = create();
        const source = create();
        const options = { mask: 0 };
        const calls = [];
        context.mock.method(blue.classes.graph, "Copy", function (...args)
        {
            assert.equal(this, blue.classes.graph);
            calls.push(args);
            return dest;
        });
        assert.equal(dest.Copy(source, options), dest);
        assert.deepEqual(calls, [[ dest, source, options ]]);
    });

    test(`${Constructor.name}: Clone preserves exact options and null failure`, context =>
    {
        const source = create();
        const options = { mask: 0 };
        const calls = [];
        context.mock.method(blue.classes.graph, "Clone", function (...args)
        {
            assert.equal(this, blue.classes.graph);
            calls.push(args);
            return null;
        });
        assert.equal(source.Clone(options), null);
        assert.deepEqual(calls, [[ source, options ]]);
    });

    test(`${Constructor.name}: static clone forwards its actual source`, context =>
    {
        const source = create();
        const result = create();
        const calls = [];
        context.mock.method(blue.classes.graph, "Clone", function (...args)
        {
            assert.equal(this, blue.classes.graph);
            calls.push(args);
            return result;
        });
        assert.equal(Constructor.clone(source), result);
        assert.deepEqual(calls, [[ source, undefined ]]);
    });
}
