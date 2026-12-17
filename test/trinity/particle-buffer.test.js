import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";
import assert from "node:assert/strict";
import test from "node:test";
import { Tr2ParticleSystem, Tr2ParticleElementDeclaration, ITr2GenericEmitterUpdateArguments,
  Tr2RenderContext_GetMainThreadRenderContext, Tr2EffectStateManager } from "../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { Tr2CpuUsage, Tr2GpuUsage } from "../../npm/dist/global/consts/renderContext/index.js";

function setup(t, ready = true)
{
  const context = Tr2RenderContext_GetMainThreadRenderContext();
  const previous = context.GetRenderContextAL();
  const al = new Tr2RenderContextALStub();
  context.SetRenderContextAL(al);
  if (ready) al.CreateDevice();
  t.after(() => context.SetRenderContextAL(previous));
  return context;
}

function system(t)
{
  const value = new Tr2ParticleSystem();
  value.maxParticleCount = 4;
  for (const fields of [
    { elementType: 0 }, { customName: "size", dimension: 2, usageIndex: 3 },
    { elementType: 2 }, { elementType: 1 }, { elementType: 3, usedByGPU: false }
  ]) value.elements.push(Object.assign(new Tr2ParticleElementDeclaration(), fields));
  value.Initialize();
  // In use, as a drawn ship's is: nothing prepares during a build.
  value.IsGood();value.PrepareResources();
  t.after(() => value.ReleaseResources());
  return value;
}

test("particle allocation carries Carbon's aligned current/previous declaration and AL buffer", t =>
{
  setup(t);
  const value = system(t);
  assert.equal(value.GetElement(1).startOffset, 0, "Tr2ParticleSystem.cpp:935-985 POSITION aligned first");
  assert.equal(value.GetElement(2).startOffset, 4, "cpp:965-973 VELOCITY aligned second");
  assert.equal(value.GetElement(0).startOffset, 8);
  assert.equal(value.GetElement("size").startOffset, 10);
  assert.equal(value.GetElement(1).instanceStride, 24, "cpp:1243 doubles 12 floats for previous data");
  assert.equal(value.GetElement(3).instanceStride, 4, "CPU stream is padded, not doubled");
  const data = value.GetInstanceData();
  assert.equal(data.buffer, value.GetGpuBuffer());
  assert.equal(data.buffer.IsValid(), true, "cpp:276-289 creates a physical AL buffer");
  assert.deepEqual([data.offset, data.stride, data.count], [0, 96, 0], "cpp:306-308 instance record");
  const desc = data.buffer.GetDesc();
  assert.deepEqual([desc.stride, desc.count, desc.gpuUsage, desc.cpuUsage],
    [96, 4, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE_OFTEN]);
  const definition = Tr2EffectStateManager.getVertexDeclarationElements(value.GetInstanceBufferVertexDeclaration());
  assert.deepEqual(definition.items.map(i => [i.usage, i.usageIndex, i.offset, i.type]), [
    [3, 0, 32, "FLOAT32_2"], [3, 1, 80, "FLOAT32_2"],
    [0, 0, 0, "FLOAT32_3"], [0, 1, 48, "FLOAT32_3"],
    [2, 0, 16, "FLOAT32_3"], [2, 1, 64, "FLOAT32_3"],
    [5, 3, 40, "FLOAT32_2"]
  ], "cpp:884-927 map order and previous semantic copies; CUSTOM remains single");
  assert.equal(definition.nextOffset[0], 88);
  assert.equal(value.IsInstanceDataReady(), true);
});

test("only the live particles are uploaded, as Carbon copies m_aliveCount (Tr2ParticleSystem.cpp:1109-1131)", t =>
{
  setup(t);
  const value = system(t);
  const ranges = [];
  const vertexBuffer = value.GetGpuBuffer();
  const unmap = vertexBuffer.UnmapForWriting__WrittenRange;
  vertexBuffer.UnmapForWriting__WrittenRange = function(offset, size, context)
  {
    ranges.push([ offset, size ]);
    return unmap.call(this, offset, size, context);
  };
  value.SpawnParticle({ position: [2, 3, 4], velocity: [1, 0, 0], lifetime: [0, 10] });
  value.SpawnParticle({ position: [5, 6, 7], velocity: [1, 0, 0], lifetime: [0, 10] });
  value.SortParticles();
  assert.deepEqual(ranges, [ [ 0, 2 * 96 ] ], "two of the four 96-byte particles");
});

test("particle release preserves simulation; prepare and resize replace physical allocations", t =>
{
  setup(t);
  const value = system(t);
  value.SpawnParticle({ position: [2, 3, 4], velocity: [1, 0, 0], lifetime: [0, 10] });
  const original = value.GetGpuBuffer();
  const stream = value.GetElement(1).buffer;
  value.ReleaseResources();
  assert.equal(original.IsValid(), false);
  assert.equal(value.IsInstanceDataReady(), false, "cpp:251-255 resets declaration");
  assert.equal(value.GetInstanceBufferVertexDeclaration(), Tr2EffectStateManager.Unknown);
  assert.equal(value.aliveCount, 1);
  assert.equal(value.GetElement(1).buffer, stream, "cpp:251-255 does not destroy CPU particles");
  assert.equal(value._OnPrepareResources(), true);
  assert.equal(value.GetGpuBuffer().IsValid(), true);
  const replacement = value.GetGpuBuffer();
  value.SetMaxParticleCount(2);
  assert.equal(replacement.IsValid(), false);
  assert.equal(value.aliveCount, 0);
  assert.equal(value.GetGpuBuffer().GetDesc().count, 2);
});

test("particle readiness follows declaration even without a device; zero capacity allocates nothing", t =>
{
  setup(t, false);
  const value = system(t);
  assert.equal(value.GetGpuBuffer(), null);
  // Without a device the first use prepares nothing; Carbon's own Initialize calls
  // OnPrepareResources directly (cpp:1250), which builds the declaration alone.
  assert.equal(value._OnPrepareResources(), true);
  assert.equal(value.CreateVertexBuffer(), false);
  assert.equal(value.IsInstanceDataReady(), true, "cpp:301-303 deliberately checks declaration alone");
  value.SetMaxParticleCount(0);
  assert.equal(value.CreateVertexBuffer(), true, "cpp:279 zero-capacity buffer is unnecessary");
  assert.equal(value.GetGpuBuffer(), null);
});

test("particle Update preserves the prior GPU record before integrating the next frame", t =>
{
  setup(t);
  const value = system(t);
  value.SpawnParticle({ position: [2, 3, 4], velocity: [1, 0, 0], lifetime: [0, 10], size: [5, 6] });
  const args = new ITr2GenericEmitterUpdateArguments();
  // UpdateArguments::time is Be::Time ticks (ITr2GenericEmitter.h:42): 1 s, then 1.1 s.
  args.time = 10_000_000;
  value.Update(args);
  args.time = 11_000_000;
  value.Update(args);
  const position = value.GetElement(1);
  assert.ok(Math.abs(position.buffer[0] - 2.1) < 1e-6);
  assert.deepEqual(Array.from(position.buffer.subarray(12, 15)), [2, 3, 4], "cpp:493-510 previous half is before simulation");
  assert.deepEqual(Array.from(position.buffer.subarray(22, 24)), [5, 6], "native copies the entire current half, including CUSTOM");
});

/** A prepared system of two particles over these elements. */
function systemOf(t, elements)
{
  const value = new Tr2ParticleSystem();
  value.maxParticleCount = 2;
  for (const fields of elements) value.elements.push(Object.assign(new Tr2ParticleElementDeclaration(), fields));
  value.Initialize();
  value.IsGood();
  value.PrepareResources();
  t.after(() => value.ReleaseResources());
  return value;
}

test("a repeated custom name replaces the earlier element, and both take buffer space (Tr2ParticleSystem.cpp:1170-1247)", t =>
{
  setup(t);
  const value = systemOf(t, [
    { customName: "size", dimension: 2, usageIndex: 3 }, { elementType: 1 }, { customName: "size", dimension: 3, usageIndex: 4 }
  ]);
  assert.equal(value.IsValid(), true);
  assert.equal(value.GetElementDeclaration().size, 2);

  // Position moves to the front with one float of padding (cpp:935-957): 0-3 position, 4-5 the first size, 6-8 the second.
  const size = value.GetElement("size");
  assert.deepEqual([ size.dimension, size.usageIndex, size.startOffset ], [ 3, 4, 6 ]);
  assert.equal(size.instanceStride, 24, "nine floats padded to twelve, doubled for the previous frame");

  const definition = Tr2EffectStateManager.getVertexDeclarationElements(value.GetInstanceBufferVertexDeclaration());
  assert.deepEqual(definition.items.filter(item => item.usage === 5).map(item => [ item.usageIndex, item.offset, item.type ]), [ [ 4, 24, "FLOAT32_3" ] ]);

  value.SpawnParticle({ position: [ 1, 2, 3 ], size: [ 7, 8, 9 ] });
  assert.deepEqual(Array.from(size.buffer.subarray(0, 12)), [ 1, 2, 3, 0, 0, 0, 7, 8, 9, 0, 0, 0 ], "the replaced element's floats stay unwritten");
});

test("a repeated custom name may move to the other buffer, and the earlier element's buffer keeps its space", t =>
{
  setup(t);
  const value = systemOf(t, [ { customName: "size", dimension: 2, usageIndex: 1 }, { customName: "size", dimension: 1, usedByGPU: false } ]);
  assert.equal(value.IsValid(), true);
  const size = value.GetElement("size");
  assert.deepEqual([ size.usedByGPU, size.dimension, size.startOffset, size.instanceStride ], [ false, 1, 0, 4 ]);
  assert.equal(value.GetInstanceData().stride, 32, "two floats padded to four, doubled");
  assert.deepEqual(Tr2EffectStateManager.getVertexDeclarationElements(value.GetInstanceBufferVertexDeclaration()).items, []);
});

test("a repeated custom name with the same usage index on the GPU is refused and logged (cpp:1199-1203)", t =>
{
  setup(t);
  const messages = [], sink = (...args) => messages.push(args.join(" "));
  CcpLog.RegisterLogEcho(sink);
  t.after(() => CcpLog.UnregisterLogEcho(sink));
  const value = systemOf(t, [ { customName: "size", usageIndex: 2 }, { customName: "size", usageIndex: 2 } ]);
  assert.equal(value.IsValid(), false);
  assert.equal(value.GetElementDeclaration().size, 0);
  assert.ok(messages.some(message => message.includes("Duplicate usage index 2 for particle declaration element size")));
});
