// The long animation frame counter (projects/blue-statistics.md § 4, an extension): the browser's long frames and
// their blocking time, counted into two entries reset every frame.
import test from "node:test";
import assert from "node:assert/strict";
import { g_statistics } from "../../../npm/dist/blue/index.js";
import { CjsLongAnimationFrames } from "../../../npm/dist/blue/services/CjsLongAnimationFrames.js";

/** A browser's observer that reports long animation frames, handing its callback to the test. */
function FakeObserver(t)
{
  const fake = { callback: null, observed: null };
  const saved = globalThis.PerformanceObserver;
  globalThis.PerformanceObserver = class
  {
    static supportedEntryTypes = [ "long-animation-frame" ];
    constructor(callback) { fake.callback = callback; }
    observe(options) { fake.observed = options; }
  };
  t.after(() => { globalThis.PerformanceObserver = saved; });
  return fake;
}

test("each frame counts the long animation frames the browser reported, with their blocking time", t =>
{
  const fake = FakeObserver(t);
  new CjsLongAnimationFrames().Initialize();
  assert.deepEqual(fake.observed, { type: "long-animation-frame" });

  const count = g_statistics.Find("Blue/longAnimationFrameCount");
  const blocking = g_statistics.Find("Blue/longAnimationFrameBlockingTime");
  g_statistics.Update();
  fake.callback({ getEntries: () => [ { blockingDuration: 30 }, { blockingDuration: 120 } ] });
  g_statistics.Update();
  assert.equal(count.value, 2);
  assert.equal(blocking.value, 0.15);

  g_statistics.Update();
  assert.equal(count.value, 0, "a frame with none reports none");
});

test("handed the top-level window, it observes that window, not its own frame's", t =>
{
  const fake = FakeObserver(t);
  const top = { PerformanceObserver: globalThis.PerformanceObserver };
  globalThis.PerformanceObserver = undefined;
  new CjsLongAnimationFrames().Initialize(top);
  assert.deepEqual(fake.observed, { type: "long-animation-frame" });
});

test("where the browser reports no long animation frames, nothing observes", t =>
{
  const fake = FakeObserver(t);
  globalThis.PerformanceObserver.supportedEntryTypes = [ "longtask" ];
  new CjsLongAnimationFrames().Initialize();
  assert.equal(fake.callback, null);
});
