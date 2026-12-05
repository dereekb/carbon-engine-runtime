import assert from "node:assert/strict";
import test from "node:test";
import { type, be, meta } from "../../src/global/blueexposure/index.js";
import { IRoot } from "../../src/blue/exposure/IRoot.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { YamlReader } from "../../src/blue/formats/yaml/YamlReader.js";
import { YamlWriter } from "../../src/blue/formats/yaml/YamlWriter.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { unregisterClass } from "../../src/global/blueexposure/registry.js";

test("writer defaults come from the factory registered for the instance's class ID", () =>
{
    const name = "YamlWriterCanonicalDefaults";
    let initialized = 0, factoryCalls = 0;
    class Source extends IRoot
    {
        value = 1;
        Initialize() { initialized++; return true; }
    }
    let factory = () => Object.assign(new Source(), { value: 7 });
    meta.decorateField(Source, "value", type.int32);
    be.define({ name, skipRegistration: true, interfaces: [ IInitialize ], members: [
        [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
    ] })(Source);
    assert.equal(ClassInfo.registerClassInfo({ name, type: Source, createFn()
    {
        factoryCalls++;
        return factory();
    } }), true);
    const source = new Source(), writer = new YamlWriter();
    const write = value => writer.WriteObjectToString(value);
    const all = `type: ${name}\nvalue: 1\n`;

    try
    {
        // Carbon creates the default instance from instance.ClassType()'s class ID (IRootWriter.cpp:23-30).
        const serialized = write(source);
        assert.equal(serialized, all);
        const reader = new YamlReader();
        reader.SetDoInitialize(false);
        assert.equal(reader.CreateObjectFromString(serialized).value, 1);
        const written = factoryCalls; // the reader creates through the factory too

        // Each write calls the current factory; a missing comparison instance is not replaced by a cached one.
        factory = () => null;
        assert.throws(() => write(source), TypeError);
        assert.equal(factoryCalls, written + 1);

        // A registration supplies the next comparison instance.
        const register = () => assert.equal(ClassInfo.registerClassInfo({ name, type: Source, createFn()
        {
            factoryCalls++;
            return factory();
        } }), true);
        factory = () => new Source();
        unregisterClass(name);
        register();
        assert.equal(write(source), `type: ${name}\n`);
        assert.equal(factoryCalls, written + 2);

        // An unexposed subclass's ClassType() is its parent's, so the parent's default serves it.
        class Child extends Source {}
        assert.equal(write(new Child()), `type: ${name}\n`);
        assert.equal(factoryCalls, written + 3);

        // A factory's exception leaves the writer, and nothing is kept.
        const failure = new Error("canonical defaults failed");
        factory = () => { throw failure; };
        unregisterClass(name);
        register();
        assert.throws(() => write(source), error => error === failure);
        assert.throws(() => write(source), error => error === failure);

        const beforeOverrides = factoryCalls;
        class SuppliedDefaultsWriter extends YamlWriter
        {
            _WriteIRoot__DefaultInstance(instance) { super._WriteIRoot__DefaultInstance(instance, new Source()); }
        }
        assert.equal(new SuppliedDefaultsWriter().WriteObjectToString(source), `type: ${name}\n`);
        assert.deepEqual(CjsGraph.get(source, { full: true, persistOnly: false }), { value: 1 });
        assert.equal(factoryCalls, beforeOverrides);
        assert.equal(initialized, 0);
    }
    finally
    {
        unregisterClass(name);
    }
});
