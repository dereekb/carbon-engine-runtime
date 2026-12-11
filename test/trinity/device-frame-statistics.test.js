import assert from "node:assert/strict";
import { test } from "node:test";

import { TriDevice } from "../../npm/dist/trinity/index.js";
import { g_statistics } from "../../npm/dist/blue/index.js";

test("OnTick sets the frame statistics from the time since the last tick, one capture a frame (TriDevice.cpp:697-803)", t =>
{
  let now = 1000;
  t.mock.method(performance, "now", () => now);

  const device = new TriDevice();
  t.mock.method(device, "Update", () => device);
  t.mock.method(device, "HandleRenderTick", () => device);

  const [ frameTime, min, max, above200, above500, fpsRaw, fps, smoothed ] = [
    "Trinity/FrameTime", "Trinity/FrameTime/Min", "Trinity/FrameTime/Max", "Trinity/FrameTimeAbove200ms",
    "Trinity/FrameTimeAbove500ms", "FPSRaw", "FPS", "Trinity/SmoothedFrameTime"
  ].map(name => g_statistics.Find(name));

  // BlueOS captures once a frame, after the tick; Min and Max compare against the last capture.
  const frame = milliseconds =>
  {
    now += milliseconds;
    device.OnTick(0, 0);
    g_statistics.Update();
  };

  // The timer starts on the first tick, so its frame takes no time.
  frame(0);
  assert.equal(frameTime.value, 0);
  assert.equal(fps.value, 0);

  frame(250);
  frame(50);
  assert.equal(frameTime.value, 0.05);
  assert.equal(min.value, 0.05, "Min takes the smaller once a nonzero minimum is captured (cpp:716-723)");
  assert.equal(max.value, 0.25);
  assert.equal(above200.value, 1);
  assert.equal(fpsRaw.value, 20);
  // 64 frames are averaged (cpp:703, :783-800): 0.3 s over 64, kept in whole microseconds; FPS is a hundred times the rate.
  assert.equal(smoothed.value, 0.004687);
  assert.equal(fps.value, 21333);

  // A stall fills the window with its own time (cpp:756-765).
  frame(600);
  assert.equal(above500.value, 1);
  assert.equal(smoothed.value, 0.6);
  assert.equal(fps.value, 166);
});
