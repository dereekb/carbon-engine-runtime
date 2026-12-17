import assert from "node:assert/strict";
import test from "node:test";

import { blue } from "../../npm/dist/blue/index.js";
import { CcpStatistics } from "../../npm/dist/global/statistics/CcpStatistics.js";
import { trinity, Tr2RenderContext_GetMainThreadRenderContext, TriDevice } from "../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { CjsWebgpuDevice } from "../../npm/dist/trinityal/webgpu/index.js";
import { CjsWebgpuRenderContextAL } from "../../npm/dist/trinityal/webgpu/internal.js";

// Carbon's Metal context starts m_frameSemaphore at 2 (MetalWorkQueue.mm:97), waits on it for every frame (:557) and
// signals it when the GPU finishes one (:654-667). Ours skips the tick instead of waiting.

const flush = () => new Promise(resolve => setImmediate(resolve));

/** A main context on WebGPU whose queue finishes a frame only when `finish` says so, and a device drawing one job. */
async function withSlowGpu(body)
{
  const waiting = [];
  const gpuDevice = {
    features: new Set(),
    lost: new Promise(() => {}),
    queue: { writeBuffer() {}, writeTexture() {}, submit() {}, onSubmittedWorkDone: () => new Promise(resolve => waiting.push(resolve)) },
    pushErrorScope() {},
    popErrorScope: () => Promise.resolve(null),
    createShaderModule: () => ({}),
    createSampler: () => ({}),
    createBuffer: () => ({ destroy() {} }),
    createCommandEncoder: () => ({ beginRenderPass() {}, finish: () => "commands" }),
    destroy() {}
  };
  const webgpu = new CjsWebgpuDevice({
    device: gpuDevice,
    shaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 },
    bufferUsage: { MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256 }
  });
  const al = new CjsWebgpuRenderContextAL({
    webgpu,
    dispatcher: { PrepareAccumulator: () => null, EncodeAccumulator() {} },
    renderTarget: {
      Configure() {},
      GetWidth: () => 64,
      GetHeight: () => 64,
      GetFormat: () => "bgra8unorm",
      GetDepthFormat: () => null,
      GetSampleCount: () => 1
    }
  });
  const previousDevice = trinity.device;
  const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
  renderContext.SetRenderContextAL(al);
  const device = new TriDevice();
  trinity.device = device;
  const frames = { updated: 0, drawn: 0 };
  const finish = async () => { waiting.shift()(); await flush(); };

  try
  {
    assert.equal(device.CreateSimpleDevice({ canvas: true }, 64, 64), true);
    device.SetRenderJobs({ RunUpdate() { frames.updated += 1; }, Run() { frames.drawn += 1; } });
    await body({ device, al, frames, finish, waiting });
  }
  finally
  {
    blue.os.UnregisterForTicks(device, TriDevice.TICK_COOKIE);
    trinity.device = previousDevice;
    renderContext.SetRenderContextAL(new Tr2RenderContextALStub());
  }
}

test("a frame is not started while the GPU has two unfinished, and is once it finishes one", async () =>
{
  await withSlowGpu(async ({ device, al, frames, finish, waiting }) =>
  {
    device.HandleRenderTick(0, 0);
    device.HandleRenderTick(0, 0);
    assert.deepEqual(frames, { updated: 2, drawn: 2 });
    assert.equal(waiting.length, 2, "both are with the GPU");

    device.HandleRenderTick(0, 0);
    device.HandleRenderTick(0, 0);
    assert.deepEqual(frames, { updated: 2, drawn: 2 }, "neither updated nor drawn");

    let settled = false;
    const wait = al.WaitForFrame().then(() => { settled = true; });
    await flush();
    assert.equal(settled, false, "WaitForFrame holds while the oldest frame is unfinished");
    await finish();
    await wait;

    device.HandleRenderTick(0, 0);
    device.HandleRenderTick(0, 0);
    assert.deepEqual(frames, { updated: 3, drawn: 3 }, "one finished, so one starts");
  });
});

test("Trinity/AL/FramesInFlight counts the submitted frames the GPU has not finished", async () =>
{
  const entry = blue.statistics.Find("Trinity/AL/FramesInFlight");
  const read = () => { CcpStatistics.Update(); return entry.GetValue(); };

  await withSlowGpu(async ({ device, finish }) =>
  {
    device.HandleRenderTick(0, 0);
    assert.equal(read(), 1);
    device.HandleRenderTick(0, 0);
    assert.equal(read(), 2);

    await finish();
    assert.equal(read(), 1);
    await finish();
    assert.equal(read(), 0);
  });
});

test("webgpuMaxFramesInFlight is 2 and takes effect on the next frame", async () =>
{
  assert.equal(blue.settings.GetDefault("webgpuMaxFramesInFlight"), 2);

  await withSlowGpu(async ({ device, frames }) =>
  {
    try
    {
      blue.settings.SetValue("webgpuMaxFramesInFlight", 1);
      for (let i = 0; i < 4; i++) device.HandleRenderTick(0, 0);
      assert.equal(frames.drawn, 1);

      blue.settings.SetValue("webgpuMaxFramesInFlight", 3);
      for (let i = 0; i < 4; i++) device.HandleRenderTick(0, 0);
      assert.equal(frames.drawn, 3);
    }
    finally
    {
      blue.settings.SetValue("webgpuMaxFramesInFlight", 2);
    }
  });
});

test("a hidden window draws one tick in 50 (TriDevice.cpp:1262-1276)", () =>
{
  const device = new TriDevice();
  const { WINDOW_HIDDEN, WINDOW_OUT_OF_FOCUS } = TriDevice.ThrottlingReason;
  const drawnIn = ticks => { let drawn = 0; for (let i = 0; i < ticks; i++) if (!device.ShouldSkipFrame()) drawn += 1; return drawn; };

  assert.equal(drawnIn(100), 100);

  device.SetThrottling(WINDOW_HIDDEN, true);
  device.SetThrottling(WINDOW_OUT_OF_FOCUS, true);
  assert.equal(device.GetThrottling(WINDOW_HIDDEN), true);
  assert.equal(drawnIn(100), 2);

  device.allowThrottling = false;
  assert.equal(drawnIn(100), 100);
  device.allowThrottling = true;

  device.SetThrottling(WINDOW_HIDDEN, false);
  assert.equal(device.GetThrottling(WINDOW_HIDDEN), false);
  assert.equal(device.GetThrottling(WINDOW_OUT_OF_FOCUS), true, "the other reason stays");
  assert.equal(drawnIn(100), 100);
});
