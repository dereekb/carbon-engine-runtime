import assert from "node:assert/strict";
import test from "node:test";
import { be, meta, type } from "../../npm/dist/blue/exposure/index.js";
import { ICustomPersist } from "../../npm/dist/blue/exposure/interfaces/ICustomPersist.js";
import { GraphWriter } from "../../npm/dist/blue/formats/graph/GraphWriter.js";

test("GraphWriter releases a one-byte custom buffer before refusing it", () =>
{
  // Carbon YamlWriter.cpp:154-183 releases every nonempty buffer, even if base64 produces no value.
  class OneByteOwner extends ICustomPersist
  {
    bytes = Uint8Array.of(65);
    released = [];

    GetWriteBufferAndSize() { return this.bytes; }
    ReleaseWriteBuffer(buffer) { this.released.push(buffer); }
  }
  meta.decorateField(OneByteOwner, "bytes", type.uint8Array);
  be.define({
    name: "GraphWriterOneByteReleaseTest",
    inherit: [ ICustomPersist ],
    interfaces: [ ICustomPersist ],
    members: [ [ be.ATTR_BINARY, "bytes" ] ]
  })(OneByteOwner);

  const owner = new OneByteOwner();
  assert.throws(() => new GraphWriter().WriteObjectToString(owner), /one-byte binary block/u);
  assert.equal(owner.released.length, 1);
  assert.equal(owner.released[0], owner.bytes);
});
