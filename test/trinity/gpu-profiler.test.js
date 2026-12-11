// Tr2GpuProfiler (trinity/Tr2GpuProfiler.cpp): a frame captured on request as a tree of zones, read once the frame's
// fence is reached; and the batch walks' pass labels (Tr2RenderContext.cpp:334-349). GPU-free, on the stub backend.
import test from "node:test";
import assert from "node:assert/strict";
import { Tr2GpuProfiler, Tr2RenderContextBase } from "../../npm/dist/trinity/index.js";
import { MainStubContext } from "../support/stubContext.js";

/** The main context, on the stub backend with a device, where the profiler makes its queries, timers and fence. */
const context = MainStubContext();

/** The stub's fence is reached only once waited on (stub/Tr2FenceALStub.cpp:57-79), as a GPU passing it. */
function PassFence(profiler)
{
  profiler._frameFence.Wait(context);
}

test("a frame is captured only when asked for, and the capture ends with the frame (cpp:26-68)", () =>
{
  const profiler = new Tr2GpuProfiler();

  profiler.BeginFrame(1);
  profiler.Begin(null, "ignored", context);
  assert.equal(profiler.IsCapturing(), false, "no capture was asked for");
  assert.equal(profiler._zones.length, 0, "Begin outside a capture records nothing");

  profiler.Capture();
  assert.equal(profiler.IsCapturing(), false, "the capture starts with the next frame");
  profiler.BeginFrame(7);
  assert.equal(profiler.IsCapturing(), true);
  assert.equal(profiler._zones[0].message, "Frame 7", "the frame's root zone (cpp:46-50)");

  profiler.Begin(null, "open", context);
  profiler.EndFrame();
  assert.equal(profiler.IsCapturing(), false);
  assert.equal(profiler._stack.length, 0, "EndFrame closes every zone still open (cpp:62-65)");

  profiler.BeginFrame(8);
  assert.equal(profiler.IsCapturing(), false, "one capture per Capture");
});

test("the report is a tree of (owner, label, stats, children), read once the fence is reached (cpp:113-204)", () =>
{
  const profiler = new Tr2GpuProfiler();
  const a = { name: "a" }, b = { name: "b" }, c = { name: "c" };

  profiler.Capture();
  profiler.BeginFrame(3);
  profiler.Begin(a, "A", context);
  profiler.Begin(b, "B", context);
  profiler.End(context);
  profiler.End(context);
  profiler.Begin(c, "C", context);
  profiler.EndFrame();

  assert.equal(profiler.IsDataReady(), false, "not before the GPU passes the fence");
  assert.throws(() => profiler.GetFrameReport(), /Data is not ready/);

  PassFence(profiler);
  assert.equal(profiler.IsDataReady(), true);
  const [ owner, label, stats, children ] = profiler.GetFrameReport();
  assert.equal(owner, null, "the frame zone has no owner");
  assert.equal(label, "Frame 3");
  assert.equal(typeof stats["GPU Time"], "number");
  assert.deepEqual(children.map(([ zoneOwner, zoneLabel ]) => [ zoneOwner, zoneLabel ]), [ [ a, "A" ], [ c, "C" ] ]);
  assert.deepEqual(children[0][3].map(([ zoneOwner, zoneLabel, , grandchildren ]) => [ zoneOwner, zoneLabel, grandchildren ]), [ [ b, "B", [] ] ]);
  assert.deepEqual(children[1][3], [], "C was closed by EndFrame");
});

test("ClearData lets go of the zones, and a cleared capture reports nothing (cpp:206-210)", () =>
{
  const profiler = new Tr2GpuProfiler();
  profiler.Capture();
  profiler.BeginFrame(1);
  profiler.EndFrame();
  PassFence(profiler);

  const zones = profiler._zones.slice();
  profiler.ClearData();
  assert.equal(profiler._zones.length, 0);
  assert.ok(zones.every(zone => !zone.timer.IsValid() && !zone.query.IsValid()), "each zone's timer and query are let go of");
  assert.equal(profiler.GetFrameReport(), null);
});

test("the shared profiler is one instance (cpp:21-24)", () =>
{
  assert.equal(Tr2GpuProfiler.GetProfiler(), Tr2GpuProfiler.GetProfiler());
});

test("a pass is labelled by its index; Bug: past the table the label is read out of range (Tr2RenderContext.cpp:346-349; CE-322)", () =>
{
  assert.equal(Tr2RenderContextBase._GetPassName(0), "Pass #1");
  assert.equal(Tr2RenderContextBase._GetPassName(7), "Pass #8");
  assert.equal(Tr2RenderContextBase._GetPassName(8), "Pass #...");
  assert.equal(Tr2RenderContextBase._GetPassName(9), undefined, "clamped to the table's length, one past its end");
  assert.equal(Tr2RenderContextBase._GetPassName(20), undefined);
});
