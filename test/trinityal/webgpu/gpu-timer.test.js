// CjsWebgpuGpuTimerAL (metal/Tr2GpuTimerALMetal.mm): two timestamps sampled through the work queue, resolved and
// mapped once the frame is submitted, their difference the time. The device and context are fakes with WebGPU's calls.
import assert from "node:assert/strict";
import test from "node:test";

import { CjsWebgpuGpuTimerAL } from "../../../npm/dist/trinityal/webgpu/internal.js";
import { ALResult } from "../../../npm/dist/trinityal/index.js";

// The browser's constants, which Node does not have.
globalThis.GPUBufferUsage ??= { MAP_READ: 0x1, COPY_SRC: 0x4, COPY_DST: 0x8, QUERY_RESOLVE: 0x200 };
globalThis.GPUMapMode ??= { READ: 0x1 };

/** A context on a fake device, recording the samples, resolves and releases the timer asks for. */
function FakeContext({ features = [ "timestamp-query" ], valid = true } = {})
{
  const samples = [];
  const resolves = [];
  const released = [];
  const buffers = [];
  const querySets = [];
  const device = {
    features: new Set(features),
    createQuerySet(descriptor)
    {
      const querySet = { descriptor, destroyed: false, destroy() { this.destroyed = true; } };
      querySets.push(querySet);
      return querySet;
    },
    createBuffer(descriptor)
    {
      const buffer = {
        descriptor, timestamps: new BigUint64Array(2), destroyed: false,
        mapAsync: () => Promise.resolve(),
        getMappedRange() { return this.timestamps.buffer; },
        unmap() {},
        destroy() { this.destroyed = true; }
      };
      buffers.push(buffer);
      return buffer;
    }
  };
  const queue = {
    SampleCounter: (querySet, index) => { samples.push(index); return true; },
    ResolveCounters: (querySet, resolveBuffer, readBuffer) => resolves.push(readBuffer)
  };
  return {
    samples, resolves, released, buffers, querySets,
    IsValid: () => valid,
    GetWebgpu: () => ({ GetDevice: () => device }),
    GetWorkQueue: () => queue,
    ReleaseLater: release => released.push(release),
    /** The frame is submitted: what waited for it runs. */
    async Submit()
    {
      for (const release of released.splice(0)) release();
      await new Promise(resolve => setImmediate(resolve));
    }
  };
}

test("without timestamp-query the timer refuses, as Metal's does without counter sampling (mm:48-51)", () =>
{
  const timer = new CjsWebgpuGpuTimerAL();

  assert.equal(timer.Create(FakeContext({ features: [] })), ALResult.E_FAIL);
  assert.equal(timer.IsValid(), false);
  assert.equal(timer.Create(FakeContext({ valid: false })), ALResult.E_INVALIDARG);
  assert.equal(timer.Create({ IsValid: () => true, GetWebgpu: () => null }), ALResult.E_FAIL, "a context with no device");
  assert.equal(timer.Begin(FakeContext()), false, "an invalid timer does not begin");
  assert.equal(timer.GetTime(FakeContext()), -1);
});

test("a span's time arrives once its timestamps are mapped after the submit (mm:99-163)", async () =>
{
  const context = FakeContext();
  const timer = new CjsWebgpuGpuTimerAL();
  assert.equal(timer.Create(context), ALResult.S_OK);
  const [ , readBuffer ] = context.buffers;

  assert.equal(timer.Begin(context), true);
  assert.equal(timer.Begin(context), false, "one span at a time");
  timer.End(context);
  assert.deepEqual(context.samples, [ 0, 1 ]);
  assert.deepEqual(context.resolves, [ readBuffer ]);

  assert.equal(timer.GetTime(context), -1, "nothing before the frame is submitted");
  assert.equal(timer.Begin(context), false, "the timer waits for its result");

  readBuffer.timestamps[0] = 1_000n;
  readBuffer.timestamps[1] = 251_000n;
  await context.Submit();
  assert.equal(timer.GetTime(context), Math.fround(0.00025), "nanoseconds to seconds");
  assert.equal(timer.Begin(context), true, "ready again once read");
});

test("an unwritten or out-of-order pair keeps the last time and readies the timer", async () =>
{
  const context = FakeContext();
  const timer = new CjsWebgpuGpuTimerAL();
  timer.Create(context);
  const [ , readBuffer ] = context.buffers;

  timer.Begin(context);
  timer.End(context);
  readBuffer.timestamps[0] = 5_000n;
  readBuffer.timestamps[1] = 1_000n;
  await context.Submit();

  assert.equal(timer.GetTime(context), -1);
  assert.equal(timer.Begin(context), true);
});

test("Destroy lets go of the query set and buffers after the frame's submit (mm:81-92)", async () =>
{
  const context = FakeContext();
  const timer = new CjsWebgpuGpuTimerAL();
  timer.Create(context);

  timer.Destroy();
  assert.equal(timer.IsValid(), false);
  assert.equal(context.querySets[0].destroyed, false, "the frame's commands may still use them");
  await context.Submit();
  assert.ok(context.querySets[0].destroyed && context.buffers.every(buffer => buffer.destroyed));
});
