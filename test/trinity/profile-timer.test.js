// Tr2ProfileTimer (trinity/Tr2ProfileTimer.cpp): CPU and GPU spans, their statistics entries, and the GPU timer's
// release. The GPU timer is a fake with Tr2GpuTimerAL's calls, so no device is needed.
import test from "node:test";
import assert from "node:assert/strict";
import { Tr2ProfileTimer } from "../../npm/dist/trinity/core/Tr2ProfileTimer.js";
import { CcpStatistics } from "../../npm/dist/global/statistics/CcpStatistics.js";
import { CcpStatisticsType_t } from "../../npm/dist/global/consts/ccpStatistics.js";

/** The registered entry of a name, or null. */
const Entry = name => CcpStatistics.GetEntryArray().find(entry => entry.GetName() === name) ?? null;

/** Unregisters the entries of these names when the test ends. */
function Forget(t, ...names)
{
  t.after(() =>
  {
    for (const name of names)
    {
      const entry = Entry(name);
      if (entry !== null) CcpStatistics.Unregister(entry);
    }
  });
}

/** A GPU timer with Tr2GpuTimerAL's calls, which records them and answers a fixed time in seconds. */
function FakeGpuTimer(time, memoryClass = 1)
{
  const calls = [];
  return {
    calls,
    IsValid: () => true,
    Begin: context => { calls.push([ "Begin", context ]); return true; },
    End: context => { calls.push([ "End", context ]); },
    GetTime: context => { calls.push([ "GetTime", context ]); return time; },
    GetMemoryClass: () => memoryClass,
    Destroy: () => { calls.push([ "Destroy" ]); }
  };
}

const Wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test("CPU time is kept in seconds, read in milliseconds, and written to <name>/cpuTime from the second end", async t =>
{
  Forget(t, "ProfileProbe/cpuTime");
  const timer = new Tr2ProfileTimer();
  assert.equal(timer.CpuTime(), -1, "nothing captured");
  timer.SetCaptureCpuTime(true);
  timer.SetStatName("ProfileProbe");

  timer.Begin(null);
  await Wait(20);
  timer.End(null);
  assert.ok(timer.CpuTime() >= 15, String(timer.CpuTime()));
  const entry = Entry("ProfileProbe/cpuTime");
  assert.notEqual(entry, null, "the first end makes the entry (cpp:74-80)");
  assert.equal(entry.GetType(), CcpStatisticsType_t.CST_TIME);
  entry.Capture();
  assert.equal(entry.GetValue(), 0, "and writes nothing into it yet");

  timer.Begin(null);
  await Wait(20);
  timer.End(null);
  entry.Capture();
  assert.ok(entry.GetValue() >= 0.015, "the next end writes the span in seconds: " + entry.GetValue());
});

test("an entry already registered under the name is found, not made again", t =>
{
  Forget(t, "ProfileShared/cpuTime");
  const first = new Tr2ProfileTimer(), second = new Tr2ProfileTimer();
  for (const timer of [ first, second ])
  {
    timer.SetCaptureCpuTime(true);
    timer.SetStatName("ProfileShared");
    timer.Begin(null);
    timer.End(null);
  }
  assert.equal(CcpStatistics.GetEntryArray().filter(entry => entry.GetName() === "ProfileShared/cpuTime").length, 1);
});

test("GPU time goes through the GPU timer into <name>/gpuTime, never below zero", t =>
{
  Forget(t, "ProfileGpu/gpuTime");
  const timer = new Tr2ProfileTimer(), gpu = FakeGpuTimer(-0.5);
  assert.equal(timer.GpuTime(), -1, "no GPU timer");
  timer._gpuTimer = gpu;
  timer.SetStatName("ProfileGpu");

  timer.Begin("context");
  timer.End("context");
  timer.Begin("context");
  timer.End("context");
  assert.deepEqual(gpu.calls, [ [ "Begin", "context" ], [ "End", "context" ], [ "Begin", "context" ], [ "End", "context" ], [ "GetTime", "context" ] ],
    "the first end makes the entry, the second writes the timer's time");
  const entry = Entry("ProfileGpu/gpuTime");
  entry.Capture();
  assert.equal(entry.GetValue(), 0, "a negative time writes 0 (cpp:111)");
});

test("without a name, or once capture is off, an entry is let go of", t =>
{
  Forget(t, "ProfileDrop/cpuTime");
  const timer = new Tr2ProfileTimer();
  timer.SetCaptureCpuTime(true);
  timer.SetStatName("ProfileDrop");
  timer.Begin(null);
  timer.End(null);
  assert.notEqual(timer._statEntryCpu, null);

  timer.SetStatName("");
  timer.Begin(null);
  timer.End(null);
  assert.equal(timer._statEntryCpu, null, "an empty name lets go of it (cpp:81-84)");

  timer.SetStatName("ProfileDrop");
  timer.Begin(null);
  timer.End(null);
  timer.SetCaptureCpuTime(false);
  timer.End(null);
  assert.equal(timer._statEntryCpu, null, "capture off lets go of it (cpp:90-93)");
  assert.equal(timer.CpuTime(), -1);
});

test("Quirk: ReleaseResources lets go of the GPU timer whatever the storage (Tr2ProfileTimer.cpp:37-40; CE-321)", () =>
{
  const timer = new Tr2ProfileTimer(), gpu = FakeGpuTimer(0, 1);
  timer._gpuTimer = gpu;
  timer.ReleaseResources(2);
  assert.deepEqual(gpu.calls, [ [ "Destroy" ] ], "storage its memory class does not name: let go of once, unconditionally");

  const matched = FakeGpuTimer(0, 1);
  timer._gpuTimer = matched;
  timer.ReleaseResources(1);
  assert.deepEqual(matched.calls, [ [ "Destroy" ], [ "Destroy" ] ], "storage it names: the conditional reset, then the unconditional one");
});

test("SetCaptureGpuTime off lets go of the GPU timer; the same value again does nothing", () =>
{
  const timer = new Tr2ProfileTimer(), gpu = FakeGpuTimer(0);
  timer._gpuTimer = gpu;
  timer.SetCaptureGpuTime(false);
  assert.deepEqual(gpu.calls, [], "already off: nothing (cpp:129-132)");
  timer._captureGpuTime = true;
  timer.SetCaptureGpuTime(false);
  assert.deepEqual(gpu.calls, [ [ "Destroy" ] ]);
  assert.equal(timer.GetCaptureGpuTime(), false);
});
