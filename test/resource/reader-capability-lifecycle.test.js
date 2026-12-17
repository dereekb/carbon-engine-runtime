import assert from "node:assert/strict";
import test from "node:test";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";
import { ICustomPersist } from "../../npm/dist/blue/exposure/interfaces/ICustomPersist.js";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { INotify } from "../../npm/dist/blue/exposure/interfaces/INotify.js";
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { Fixture, concat, u32 } from "../support/blackFixture.js";

test("Black and YAML use the IInitialize interface to choose between initialization and notification", () =>
{

    // One host class per interface table, each declared in its bag: the notifying one, then one that also initializes.
    const DefineHost = (name, interfaces) =>
    {
        class Host
        {
            value = 0;
            calls = [];
            Initialize() { this.calls.push([ "initialize", this.value ]); return true; }
            OnModified(member) { this.calls.push([ member, this.value ]); return true; }
        }
        meta.decorateField(Host, "value", type.uint32);
        be.define({
            name,
            interfaces,
            members: [
                [ be.ATTR, "value", be.READWRITE | be.PERSIST | be.NOTIFY ]
            ]
        })(Host);
        return name;
    };
    const notifying = DefineHost("ReaderCapabilitiesNotify", [ INotify ]);
    const initializing = DefineHost("ReaderCapabilitiesInitialize", [ INotify, IInitialize ]);

    const reads = [
        (name, initialize) =>
        {
            const f = new Fixture();
            const data = f.Finish(f.Object(1, name, [ [ "value", u32(7) ] ]));
            const reader = new BlackReader();
            reader.SetDoInitialize(initialize);
            const object = reader.ReadFromStream(data);
            assert.ok(object, reader.GetErrorMessage());
            return object;
        },
        (name, initialize) =>
        {
            const reader = new YamlReader();
            reader.SetDoInitialize(initialize);
            return reader.CreateObjectFromString(`type: ${name}\nvalue: 7\n`);
        }
    ];
    const expectCalls = (name, calls, initialize = true) =>
    {
        for (const read of reads)
        {
            const object = read(name, initialize);
            assert.equal(object.value, 7);
            assert.deepEqual(object.calls, calls);
        }
    };

    expectCalls(notifying, [ [ "value", 7 ] ]);
    expectCalls(initializing, [ [ "initialize", 7 ] ]);
    expectCalls(initializing, [], false);
});

test("Black hands a binary block to the instance's ICustomPersist", () =>
{
    // Carbon skips the block when QueryInterface for ICustomPersist fails (IRootReader.cpp:84-88); our define refuses a
    // binary-block row on a class that does not map it, so only the mapped case can be built.
    class Host
    {
        bytes = new Uint8Array();
        AllocateReadBuffer(_name, size) { return new Uint8Array(size); }
        SetBufferAndSize(_name, bytes) { this.bytes = bytes; }
    }
    meta.decorateField(Host, "bytes", type.uint8Array);
    be.define({
        name: "ReaderCapabilitiesBinary",
        interfaces: [ ICustomPersist ],
        members: [
            [ be.ATTR_BINARY, "bytes" ]
        ]
    })(Host);
    const block = concat([ u32(2), Uint8Array.of(7, 9) ]);
    const reader = new BlackReader(), host = new Host();
    reader._data = new DataView(block.buffer, block.byteOffset, block.byteLength);
    reader._dataSize = block.byteLength;
    reader._HandleAttribute("bytes", host, null);
    assert.deepEqual([ reader._curData, Array.from(host.bytes) ], [ block.byteLength, [ 7, 9 ] ]);
});
