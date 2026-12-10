// TriValueBinding builds its copy plan only in Initialize (TriValueBinding.cpp:350-477); CanCopy never initializes
// (TriValueBinding.cpp:38-45). Each path that makes a binding initializes it, so its first copy copies.
import assert from "node:assert/strict";
import test from "node:test";
import { DictReader, blue } from "../../npm/dist/blue/index.js";
import { BlackWriter } from "../../npm/dist/blue/formats/black/BlackWriter.js";
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";
import { MemStream } from "../../npm/dist/blue/io/MemStream.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";
import {
  EveSocketParameterFloat,
  Tr2DynamicBinding,
  Tr2ExternalParameter,
  Tr2FloatParameter,
  TriValueBinding
} from "../../npm/dist/trinity/index.js";

function floatParameter(value)
{
  const parameter = new Tr2FloatParameter();
  parameter.value = value;
  return parameter;
}

test("a binding read from values copies on its first CopyValue", () =>
{
  // DictReader tells the binding of each NOTIFY member it reads (IRootReader.cpp:115-117); OnModified initializes.
  const binding = new DictReader().CreateObject({
    _type: "TriValueBinding",
    sourceObject: { _type: "Tr2FloatParameter", value: 5 },
    sourceAttribute: "value",
    destinationObject: { _type: "Tr2FloatParameter", value: 0 },
    destinationAttribute: "value"
  });
  assert.equal(binding.IsValid(), true);
  assert.equal(binding.CopyValue(), true);
  assert.equal(binding.destinationObject.value, 5);
});

test("a binding built by the graph from values copies on its first CopyValue", () =>
{
  // Values name the PERSISTONLY rows (`sourceObject` -> _sourceObject). A new object without IInitialize is told of
  // its NOTIFY members, and OnModified initializes, as Carbon's reader does (TriValueBinding_Blue.cpp:40-48;
  // DictReader.cpp:157-168; TriValueBinding.cpp:93-103, 350-365).
  const binding = TriValueBinding.from({
    sourceObject: { _type: "Tr2FloatParameter", value: 6 },
    sourceAttribute: "value",
    destinationObject: { _type: "Tr2FloatParameter", value: 0 },
    destinationAttribute: "value"
  });
  assert.equal(binding.IsValid(), true);
  assert.equal(binding.CopyValue(), true);
  assert.equal(binding.destinationObject.value, 6);
});

test("a binding read from black copies on its first CopyValue", () =>
{
  const written = new TriValueBinding();
  written.SetSource("value", floatParameter(7));
  written.SetDestination("value", floatParameter(0));
  // The writer passes a byte count with each Write (BlackWriter.cpp:18-114), so the stream must honour it: MemStream.
  const out = new MemStream();
  new BlackWriter().WriteObjectToStream(written, out);
  const bytes = out.LockData().slice(0, out.GetSize());
  out.UnlockData();

  const reader = new BlackReader();
  const binding = reader.ReadFromStream(bytes);
  assert.notEqual(binding, null, reader.GetErrorMessage());
  assert.equal(binding.IsValid(), true);
  assert.equal(binding.CopyValue(), true);
  assert.equal(binding.destinationObject.value, 7);
});

test("a linked dynamic binding copies on its first update", t =>
{
  // Link builds a weak binding, and CreateWeakBinding initializes it (Tr2DynamicBinding.cpp:245; TriValueBinding.cpp:840).
  t.mock.method(blue.os, "GetCurrentFrameTime", () => 100_000_000);
  const destination = floatParameter(0);
  const binding = new Tr2DynamicBinding();
  binding.sourceObjectPath = "Source";
  binding.sourceObjectAttribute = "value";
  binding.destinationObjectPath = "Destination";
  binding.destinationObjectAttribute = "value";
  binding.SetOwner({ GetParameterMap: () => ({ Source: floatParameter(8), Destination: destination }) });
  assert.equal(binding.Link(), true);
  assert.equal(binding.Update(100_000_000), true);
  assert.equal(destination.value, 8);
});

test("a socket parameter bound to an external parameter copies on its first Propagate", () =>
{
  // CreateBinding sets the destination, then the socket sets the source and initializes (EveSocketParameter.cpp:36-39).
  const destination = floatParameter(0);
  const external = new Tr2ExternalParameter();
  external.SetName("power");
  external.SetDestinationObject(destination);
  external.SetDestinationAttribute("value");
  external.Initialize();
  const socket = new EveSocketParameterFloat();
  socket.name = "power";
  assert.equal(socket.BindToExternalParameter(external), true);
  socket.value = 9;
  socket.Propagate();
  assert.equal(destination.value, 9);
});

test("an attribute with no row warns once, at Initialize, and not on copy", () =>
{
  const warnings = [];
  const sink = (channel, type, userData, message) => warnings.push(message);
  const binding = new TriValueBinding();
  binding.SetSource("missing", floatParameter(1));
  binding.SetDestination("value", floatParameter(0));
  CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_WARN);
  try
  {
    binding.Initialize();
    assert.deepEqual(warnings, [ "TriValueBinding: Source attribute 'missing' not valid" ]);
    assert.equal(binding.IsValid(), false);
    assert.equal(binding.CopyValue(), false);
    assert.equal(binding.CopyValue(), false);
  }
  finally
  {
    CcpLog.UnregisterLogEcho(sink);
  }
  assert.equal(warnings.length, 1);
});
