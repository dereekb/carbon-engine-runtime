import assert from "node:assert/strict";
import test from "node:test";
import * as Base64 from "../../npm/dist/blue/format/Base64.js";
import { ICustomPersist, YamlReader, GraphReader } from "../../npm/dist/blue/index.js";
import { be, meta, type } from "../../npm/dist/global/blueexposure/index.js";

class WriterFamilyBinary extends ICustomPersist
{
    bytes = new Uint8Array();
    calls = [];
    AllocateReadBuffer(name, size)
    {
        this.calls.push([ "allocate", name, size ]);
        this.bytes = new Uint8Array(size);
        return this.bytes;
    }
    SetBufferAndSize(name, buffer, size)
    {
        assert.equal(buffer, this.bytes);
        this.calls.push([ "set", name, size ]);
        this.used = size;
    }
}
meta.decorateField(WriterFamilyBinary, "bytes", type.uint8Array);
be.define({ name: "WriterFamilyBinary", inherit: [ ICustomPersist ], interfaces: [ ICustomPersist ], members: [
    [ be.ATTR_BINARY, "bytes" ]
] })(WriterFamilyBinary);

test("selected Base64 free functions retain native byte-buffer signatures and capacity behavior", () =>
{
    assert.equal(typeof Base64.toBase64, "function");
    assert.equal(typeof Base64.fromBase64, "function");
    const encoded = new Uint8Array(4);
    assert.equal(Base64.toBase64(Uint8Array.of(77), 1, encoded, 4), 4);
    assert.equal(new TextDecoder().decode(encoded), "TQ==");
    assert.equal(Base64.toBase64(Uint8Array.of(77), 1, new Uint8Array(2), 2), 0);
    const out = new Uint8Array(8).fill(0xaa);
    assert.equal(Base64.fromBase64(new TextEncoder().encode("TWFuTWFu"), 8, out, 3), 6);
    assert.deepEqual(Array.from(out), [ 77, 97, 110, 77, 97, 110, 0xaa, 0xaa ]);
});

for (const [name, read] of [
    [ "Red", text => new YamlReader().CreateObjectFromString(`type: WriterFamilyBinary\nbytes: ${text}\n`) ],
    [ "Graph", text => new GraphReader().CreateObjectFromString(JSON.stringify({ _type: "WriterFamilyBinary", bytes: text })) ]
])
{
    test(`${name} valid binary input preserves allocation, delivery identity and byte count`, () =>
    {
        const owner = read("TWE=");
        assert.deepEqual(owner.calls, [ [ "allocate", "bytes", 4 ], [ "set", "bytes", 2 ] ]);
        assert.deepEqual(Array.from(owner.bytes.subarray(0, owner.used)), [ 77, 97 ]);
    });

    test(`${name} selected decoder retains CE-268 incomplete-group behavior`, () =>
    {
        const owner = read("TWFuTQ");
        assert.deepEqual(owner.calls, [ [ "allocate", "bytes", 6 ], [ "set", "bytes", 6 ] ]);
        assert.deepEqual(Array.from(owner.bytes), [ 77, 97, 110, 77, 0, 0 ]);
    });

    test(`${name} binary allocation uses the native UTF-8 scalar byte length`, () =>
    {
        const owner = read("éAA=");
        assert.deepEqual(owner.calls, [["allocate", "bytes", 5], ["set", "bytes", 6]]);
        assert.deepEqual(Array.from(owner.bytes), [0, 0, 0, 140, 0]);
    });
}
