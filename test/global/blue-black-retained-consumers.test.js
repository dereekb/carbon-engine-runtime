import assert from "node:assert/strict";
import test from "node:test";
import "../../src/blue/index.js";
import { meta, type, be } from "../../src/global/blueexposure/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { CjsBlackFormat } from "../../src/blue/formats/black/CjsBlackFormat.js";
import { CjsBlackRecordReader } from "../../src/blue/formats/black/CjsBlackRecordReader.js";
import "../../src/character/trinity/trinityCore/TriMatrix.js";
import * as CcpLog from "../../src/global/logging/ccpLog.js";
import { EveSOFDataDecalIndexBuffer } from "../../src/sof/shared/EveSOFDataDecalIndexBuffer.js";
import { Fixture, concat, i32, u32, f32 } from "../support/blackFixture.js";

let constructed = 0;
class RetainedChild
{
    value = 42;
    omitted = "constructor default";

    constructor()
    {
        constructed++;
    }
}
meta.decorateField(RetainedChild, "value", type.uint32);
meta.decorateField(RetainedChild, "omitted", type.string);
meta.define(RetainedChild, {
    name: "BlackRetainedChild",
    members: [
        [ be.ATTR, "authoredValue", be.PERSIST, "value" ],
        [ be.ATTR, "omitted", be.PERSIST ]
    ]
});
class RetainedParent
{
    first = null;
    second = null;

    constructor()
    {
        constructed++;
    }
}
meta.decorateField(RetainedParent, "first", type.rootRef());
meta.decorateField(RetainedParent, "second", type.rootRef());
meta.define(RetainedParent, {
    name: "BlackRetainedParent",
    members: [ [ be.ATTR, "first", be.PERSIST ], [ be.ATTR, "second", be.PERSIST ] ]
});

function authoredFile()
{
    const fixture = new Fixture();
    const body = fixture.Object(1, "BlackRetainedParent", [
        [ "first", fixture.Object(2, "BlackRetainedChild", [ [ "authoredValue", u32(7) ] ]) ],
        [ "second", fixture.Object(2) ]
    ]);
    fixture.W("wide header control");
    const bytes = fixture.Finish(body);
    return { bytes, body, fixture };
}

test("retained record input accepts each documented byte view", () =>
{
    const { bytes } = authoredFile();
    const storage = new Uint8Array(bytes.length + 19);
    storage.set(bytes, 7);
    const inputs = [ bytes.buffer, storage.subarray(7, 7 + bytes.length), new DataView(storage.buffer, 7, bytes.length) ];
    for (const input of inputs)
    {
        const result = new CjsBlackRecordReader().ReadRecord(input);
        assert.equal(result.object.first.authoredValue, 7);
        assert.deepEqual({ ...result.object.second }, { _ref: 2 });
    }
});

class RetainedMath
{
    matrix = new Float32Array(16);
    number = 0;
}
meta.decorateField(RetainedMath, "matrix", type.mat4.wrapped("TriMatrix"));
meta.decorateField(RetainedMath, "number", type.float32);
meta.define(RetainedMath, { name: "BlackRetainedMath", members: [
    [ be.ATTR, "matrix", be.PERSIST ],
    [ be.ATTR, "number", be.PERSIST ]
] });

test("retained wrapped records consume unchecked names and keep per-file finite normalization", () =>
{
    const file = (name, value) =>
    {
        const fixture = new Fixture();
        return fixture.Finish(fixture.Object(1, "BlackRetainedMath", [
            [ "matrix", fixture.Embedded(name, [ [ "_12", f32(value) ] ]) ],
            [ "number", f32(value) ]
        ]));
    };
    const reader = new CjsBlackRecordReader();
    const { object: unchecked } = reader.ReadRecord(file("WrongMathName", 3));
    assert.deepEqual(unchecked.matrix, [ 1, 3, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ]);
    assert.equal(unchecked.number, 3);
    const messages = [];
    const echo = (_channel, _type, _data, message) =>
    {
        if (message.includes("non-finite number")) messages.push(message);
    };
    CcpLog.RegisterLogEcho(echo);
    try
    {
        for (let count = 1; count <= 2; count++)
        {
            const { object } = reader.ReadRecord(file("TriMatrix", Infinity));
            assert.deepEqual(object.matrix, [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ]);
            assert.equal(object.number, 0);
            assert.equal(messages.length, count, "one warning per file, including wrapped members");
        }
    }
    finally
    {
        CcpLog.UnregisterLogEcho(echo);
    }
});

test("retained payload omits defaults and preserves exposed authored keys and reference markers", () =>
{
    const row = ClassInfo.exposeToBlue(RetainedChild).GetEntries().find(entry => entry.name === "authoredValue");
    assert.equal(row.key, "value");
    const before = constructed;
    const { object, comments } = CjsBlackFormat.readPayload(authoredFile().bytes);
    assert.equal(constructed, before, "ordinary records do not construct owners");
    assert.deepEqual(comments, []);
    assert.equal(Object.getPrototypeOf(object), null);
    assert.equal(Object.getPrototypeOf(object.first), null);
    assert.equal(object._type, "BlackRetainedParent");
    assert.equal(object.first._type, "BlackRetainedChild");
    assert.equal(object.first.authoredValue, 7);
    assert.equal(Object.hasOwn(object.first, "value"), false);
    assert.equal(Object.hasOwn(object.first, "omitted"), false);
    assert.equal(object.first._id, 2);
    assert.deepEqual({ ...object.second }, { _ref: 2 });
});

test("retained payload decodes a real custom binary block through its registered owner", () =>
{
    const indices = [ 0, 1, 65537, 4294967295 ];
    const block = concat(indices.map(u32));
    const fixture = new Fixture();
    const bytes = fixture.Finish(fixture.Object(1, "EveSOFDataDecalIndexBuffer", [
        [ "indexBuffer", concat([ i32(block.byteLength), block ]) ]
    ]));
    const prototype = EveSOFDataDecalIndexBuffer.prototype;
    const allocate = prototype.AllocateReadBuffer;
    const finish = prototype.SetBufferAndSize;
    const calls = [];
    prototype.AllocateReadBuffer = function (name, size)
    {
        calls.push([ "allocate", name, size, this instanceof EveSOFDataDecalIndexBuffer ]);
        return allocate.call(this, name, size);
    };
    prototype.SetBufferAndSize = function (name, buffer, size)
    {
        calls.push([ "finish", name, size, this instanceof EveSOFDataDecalIndexBuffer ]);
        return finish.call(this, name, buffer, size);
    };
    try
    {
        const { object } = CjsBlackFormat.readPayload(bytes);
        assert.equal(Object.getPrototypeOf(object), null);
        assert.equal(object._type, "EveSOFDataDecalIndexBuffer");
        assert.ok(object.indexBuffer instanceof Uint32Array);
        assert.deepEqual([ ...object.indexBuffer ], indices);
        assert.deepEqual(calls, [
            [ "allocate", "indexBuffer", 16, true ],
            [ "finish", "indexBuffer", 16, true ]
        ]);
    }
    finally
    {
        prototype.AllocateReadBuffer = allocate;
        prototype.SetBufferAndSize = finish;
    }
});

for (const offset of [ 0, 13 ])
{
    test(`retained inspection reports a relative header offset for view offset ${offset}`, () =>
    {
        const { bytes, body, fixture } = authoredFile();
        const backing = new Uint8Array(offset + bytes.byteLength + 17).fill(0xcc);
        backing.set(bytes, offset);
        const views = [
            backing.subarray(offset, offset + bytes.byteLength),
            new DataView(backing.buffer, offset, bytes.byteLength)
        ];
        for (const view of views)
        {
            const info = CjsBlackFormat.inspect(view);
            assert.deepEqual(info.format, { id: "black", version: 1 });
            assert.equal(info.byteLength, bytes.byteLength);
            assert.equal(info.dataOffset, bytes.byteLength - body.byteLength);
            assert.deepEqual(info.strings, fixture.strings);
            assert.deepEqual(info.wideStrings, fixture.wide);
            assert.equal(new DataView(backing.buffer, offset + info.dataOffset, 4).getUint32(0, true), 1);
        }
    });
}
