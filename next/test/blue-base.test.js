// The fresh Blue readers and writers, step 1: the shared base (IRootReaderBase, IRootWriter), MemStream, the
// install. A reader and a writer stand in for a format: the reader hands out queued values, the writer records calls.
import assert from "node:assert/strict";
import test from "node:test";
import { IRootReaderBase } from "../blue/IRootReaderBase.js";
import { IRootWriter } from "../blue/IRootWriter.js";
import { IRootReaderException } from "../blue/IRootReaderException.js";
import { InvalidAttributeException } from "../blue/InvalidAttributeException.js";
import { IBlueStream } from "../blue/IBlueStream.js";
import "../blue/MemStream.js";
import { install } from "../blue/install.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import "../../npm/dist/blue/exposure/BlueClasses.js";
import "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
import "../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import "../../npm/dist/trinity/eve/child/EveChildSpherePin.js";
import { blue } from "../../npm/dist/blue/blue.js";
import { CjsBlueResOutputMemory } from "../../npm/dist/blue/io/CjsBlueResOutputMemory.js";

/** A format that reads values from a queue. */
class QueueReader extends IRootReaderBase
{
  constructor(values)
  {
    super();
    this.values = values;
  }

  read(instance, name, notify = null)
  {
    this._HandleAttribute(name, instance, notify);
  }

  _ReadValue__Int64() { return this.values.shift(); }
  _ReadValue__UInt64() { return this.values.shift(); }
  _ReadValue__UInt32() { return this.values.shift(); }
  _ReadValue__Int32() { return this.values.shift(); }
  _ReadValue__UInt16() { return this.values.shift(); }
  _ReadValue__UInt8() { return this.values.shift(); }
  _ReadValue__Bool() { return this.values.shift(); }
  _ReadValue__Float() { return this.values.shift(); }
  _ReadValue__Double() { return this.values.shift(); }
  _ReadString() { return this.values.shift(); }
  _ReadWString() { return this.values.shift(); }
  _ReadFloatArray(mFloat, count) { const v = this.values.shift(); for (let i = 0; i < v.length; i++) mFloat[i] = v[i]; }
  _ReadIRootClass() { return this.values.shift(); }
  _ReadList(list) { for (const item of this.values.shift()) list.Append(item); }
}

/** A format that records what it is asked to write. */
class RecordingWriter extends IRootWriter
{
  calls = [];

  write(instance)
  {
    this._WriteMembers(instance, null);
    return this.calls;
  }

  WriteObjectToStream(obj, stream)
  {
    stream.Write(new Uint8Array([ 1, 2, 3 ]), 3);
    return null;
  }

  _WriteMemberName(key) { this.calls.push([ "name", key ]); }
  _WriteInt8(value) { this.calls.push([ "int8", value ]); }
  _WriteInt32(value) { this.calls.push([ "int32", value ]); }
  _WriteFloat(value) { this.calls.push([ "float", value ]); }
  _WriteFloatArray(values, count) { this.calls.push([ "floats", Array.from(values), count ]); }
  _WriteChar(value) { this.calls.push([ "char", value ]); }
  _WriteIRoot(instance) { this.calls.push([ "object", instance === null ? null : instance.ClassType().classId ]); }
  _WriteVectorBegin(size) { this.calls.push([ "begin", size ]); }
  _WriteVectorEnd(size) { this.calls.push([ "end", size ]); }
}

test("IRootReaderBase hands each member to its type's handler, and BlueVariable stores it", () =>
{
  const transform = BeClasses.CreateInstance("EveTransform");
  const mesh = BeClasses.CreateInstance("Tr2Mesh");
  const child = BeClasses.CreateInstance("EveTransform");
  const reader = new QueueReader([ 5.5, true, [ 1, 2, 3 ], mesh, [ child ] ]);

  reader.read(transform, "visibilityThreshold");
  reader.read(transform, "hideOnLowQuality");
  reader.read(transform, "overrideBoundsMin");
  reader.read(transform, "meshLod");
  reader.read(transform, "children");

  assert.equal(transform.visibilityThreshold, 5.5);
  assert.equal(transform.hideOnLowQuality, true);
  assert.deepEqual(Array.from(transform.overrideBoundsMin), [ 1, 2, 3 ]);
  assert.equal(transform.meshLod, mesh);
  assert.equal(transform.children.length, 1);
  assert.equal(transform.children[0], child);
});

test("IRootReaderBase throws InvalidAttributeException for a member the class does not persist", () =>
{
  const transform = BeClasses.CreateInstance("EveTransform");
  // lodLevel is READ only, so FindEntry, which looks only at PERSIST rows, does not find it.
  for (const name of [ "nope", "lodLevel" ])
  {
    assert.throws(() => new QueueReader([ 1 ]).read(transform, name),
      error => error instanceof InvalidAttributeException && error.message === "Invalid attribute: " + name);
  }
});

test("IRootReaderBase refuses an object without the member's interface, naming the member", () =>
{
  const transform = BeClasses.CreateInstance("EveTransform");
  const notAMesh = BeClasses.CreateInstance("EveTransform");
  assert.throws(() => new QueueReader([ notAMesh ]).read(transform, "meshLod"),
    error => error instanceof IRootReaderException && error.message === "meshLod: Incorrect type for member");
});

test("IRootReaderBase reads a non-finite number as 0 (registered)", () =>
{
  const transform = BeClasses.CreateInstance("EveTransform");
  const reader = new QueueReader([ Infinity, [ 1, NaN, 3 ] ]);
  reader.read(transform, "visibilityThreshold");
  reader.read(transform, "overrideBoundsMin");
  assert.equal(transform.visibilityThreshold, 0);
  assert.deepEqual(Array.from(transform.overrideBoundsMin), [ 1, 0, 3 ]);
});

test("IRootReaderBase zeroes only a non-finite number or its JSON text, and leaves any other value to the variable", () =>
{
  assert.equal(IRootReaderBase.finiteOrZero(Infinity, { name: "f" }), 0);
  assert.equal(IRootReaderBase.finiteOrZero("NaN", { name: "f" }), 0);
  assert.equal(IRootReaderBase.finiteOrZero(1.5, { name: "f" }), 1.5);
  assert.equal(IRootReaderBase.finiteOrZero("12", { name: "f" }), "12");
});

test("IRootReaderBase lets a format fill fewer floats, leaving the member's others as they were (CE-212)", () =>
{
  const transform = BeClasses.CreateInstance("EveTransform");
  transform.overrideBoundsMin.set([ 9, 9, 9 ]);
  new QueueReader([ [ 5, 6 ] ]).read(transform, "overrideBoundsMin");
  assert.deepEqual(Array.from(transform.overrideBoundsMin), [ 5, 6, 9 ]);
});

test("IRootReaderBase tells notify about a NOTIFY member, by its exposed name, not its field", () =>
{
  // EveChildSpherePin's "color" is held in the field `pinColor`; OnModified compares exposed names (IsMatch).
  const pin = BeClasses.CreateInstance("EveChildSpherePin");
  const modified = [];
  new QueueReader([ [ 1, 0.5, 0.25, 1 ] ]).read(pin, "color", { OnModified: name => modified.push(name) });
  assert.deepEqual(Array.from(pin.pinColor), [ 1, 0.5, 0.25, 1 ]);
  assert.deepEqual(modified, [ "color" ]);
});

test("IRootWriter.WriteMembers writes only members that differ from a new instance, unless told otherwise", () =>
{
  const transform = BeClasses.CreateInstance("EveTransform");
  transform.visibilityThreshold = 5;
  transform.children.Append(BeClasses.CreateInstance("EveTransform"));

  const calls = new RecordingWriter().write(transform);
  assert.deepEqual(calls.filter(call => call[0] === "name").map(call => call[1]), [ "visibilityThreshold", "children" ]);
  assert.deepEqual(calls.slice(calls.findIndex(call => call[1] === "children")), [
    [ "name", "children" ], [ "begin", 1 ], [ "object", "EveTransform" ], [ "end", 1 ]
  ]);

  const writer = new RecordingWriter();
  writer._skipDefaults = false;
  const all = writer.write(BeClasses.CreateInstance("EveTransform")).filter(call => call[0] === "name").map(call => call[1]);
  assert.ok(all.includes("hideOnLowQuality") && all.includes("overrideBoundsMax") && all.includes("meshLod"));
});

test("MemStream grows as it is written, reads back, and keeps Carbon's quirks", () =>
{
  const stream = BeClasses.CreateInstance("MemStream");
  assert.equal(stream.Write(new Uint8Array([ 1, 2, 3, 4 ]), 4), 4);
  assert.equal(stream.GetSize(), 4);
  assert.equal(stream.Seek(1, IBlueStream.SeekOrigin.SO_BEGIN), 1);
  const out = new Uint8Array(8);
  assert.equal(stream.Read(out, -1), 3);
  assert.deepEqual(Array.from(out.subarray(0, 3)), [ 2, 3, 4 ]);

  // From the end, Carbon subtracts the distance (BlueMemStream.cpp:159-160).
  assert.equal(stream.Seek(1, IBlueStream.SeekOrigin.SO_END), 3);

  // A provided buffer grows like the stream's own (BlueMemStream.cpp:77-80).
  const provided = BeClasses.CreateInstance("MemStream");
  provided.SetBuffer(new Uint8Array([ 9 ]), 1);
  provided.Seek(1, IBlueStream.SeekOrigin.SO_BEGIN);
  assert.equal(provided.Write(new Uint8Array([ 8 ]), 1), 1);
  assert.deepEqual(Array.from(provided.LockData(2).subarray(0, provided.GetSize())), [ 9, 8 ]);
  assert.equal(provided.SetSize(1), false);
  provided.UnlockData();
  assert.equal(provided.SetSize(1), true);
});

test("IRootWriter.WriteObjectToFile hands the written bytes to Blue's outputs", async () =>
{
  const memory = new CjsBlueResOutputMemory();
  blue.outputs.RegisterOutput(memory);
  try
  {
    const result = await new RecordingWriter().WriteObjectToFile(BeClasses.CreateInstance("EveTransform"), "res:/next/a.bin");
    assert.equal(result, null);
    assert.deepEqual(Array.from(memory.Read("res:/next/a.bin")), [ 1, 2, 3 ]);
  }
  finally
  {
    blue.outputs.UnregisterOutput(memory);
  }
});

test("install registers the fresh classes in place of the library's, and restore puts them back", () =>
{
  const library = BeClasses.GetClassRegistration("IRootWriter").type;
  assert.notEqual(library, IRootWriter);
  const restore = install();
  assert.equal(BeClasses.GetClassRegistration("IRootWriter").type, IRootWriter);
  restore();
  assert.equal(BeClasses.GetClassRegistration("IRootWriter").type, library);
});
