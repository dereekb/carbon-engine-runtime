// Telemetry as User Timing (projects/blue-statistics.md § 4, step 7): Carbon's CcpTelemetry (core/CcpTelemetry.cpp)
// and the door's telemetry members (blue/src/BlueStatistics.cpp, BlueStatistics_Blue.cpp).
import test from "node:test";
import assert from "node:assert/strict";
import { CcpTelemetry } from "../../../npm/dist/global/statistics/CcpTelemetry.js";
import { TelemetryZone } from "../../../npm/dist/global/statistics/TelemetryZone.js";
import { CcpColor } from "../../../npm/dist/global/consts/ccpColor.js";
import { g_statistics, BlueTelemetryCategory, BlueTelemetryColor, BlueStatisticsTelemetryConfig, TelemetryCategoryError } from "../../../npm/dist/blue/index.js";
import { TriDevice } from "../../../npm/dist/trinity/index.js";

const measures = name => performance.getEntriesByType("measure").filter(entry => entry.name === name);

/** Starts a capture of the given categories, and stops it and clears the timeline after the test. */
function Capture(t, categories)
{
  CcpTelemetry.ccpStartTelemetry({ applicationName: "test", captureDuration: 0 });
  CcpTelemetry.ccpTelemetryTick();
  CcpTelemetry.ccpTelemetrySetActiveCategories(categories);
  t.after(() =>
  {
    CcpTelemetry.ccpStopTelemetry();
    CcpTelemetry.ccpTelemetryTick();
    CcpTelemetry.ccpTelemetrySetActiveCategories([]);
    performance.clearMarks();
    performance.clearMeasures();
  });
}

test("the registry starts with general, cpp and core, and registering a name again answers the same category (cpp:152-156, :244-276)", () =>
{
  const names = CcpTelemetry.ccpTelemetryGetRegisteredCategories().map(category => category.name);
  assert.deepEqual(names.slice(0, 3), [ "general", "cpp", "core" ]);

  const [ physics, ok ] = CcpTelemetry.ccpTelemetryCategoryRegister("test-physics", CcpColor.Orange);
  assert.equal(ok, true);
  const [ again ] = CcpTelemetry.ccpTelemetryCategoryRegister("test-physics", CcpColor.Green);
  assert.equal(again, physics);
  assert.equal(again.color, CcpColor.Orange, "an existing category keeps its colour");

  assert.deepEqual(CcpTelemetry.ccpTelemetryCategoryRegister(""), [ CcpTelemetry._emptyCategory, false ]);
});

test("the capture mask is replaced, read back in registry order, and refuses more categories than slots (cpp:333-379)", () =>
{
  const [ a ] = CcpTelemetry.ccpTelemetryCategoryRegister("test-mask-a");
  const [ b ] = CcpTelemetry.ccpTelemetryCategoryRegister("test-mask-b");
  assert.equal(CcpTelemetry.ccpTelemetrySetActiveCategories([ b, a ]), true);
  assert.deepEqual(CcpTelemetry.ccpTelemetryGetActiveCategories(), [ a, b ]);
  assert.equal(CcpTelemetry.ccpTelemetrySetActiveCategories(Array(65).fill(a)), false);
  assert.deepEqual(CcpTelemetry.ccpTelemetryGetActiveCategories(), [ a, b ], "a refused mask leaves it as it was");
  CcpTelemetry.ccpTelemetrySetActiveCategories([]);
  assert.deepEqual(CcpTelemetry.ccpTelemetryGetActiveCategories(), []);
});

test("a capture starts and stops at the next tick, telling the handlers, and a timed one stops itself (cpp:564-718)", t =>
{
  const events = [];
  const handler = event => events.push(event);
  CcpTelemetry.ccpRegisterTelemetryEventHandler(handler, null);
  t.after(() => CcpTelemetry.ccpUnregisterTelemetryEventHandler(handler, null));
  const { CCP_TELEMETRY_STARTED, CCP_TELEMETRY_STOPPED } = CcpTelemetry.CcpTelemetryEvent;

  assert.equal(CcpTelemetry.ccpStartTelemetry({ applicationName: "test", captureDuration: 0 }), true);
  assert.equal(CcpTelemetry.ccpTelemetryIsConnectionRequested(), true);
  assert.equal(CcpTelemetry.ccpStartTelemetry({ applicationName: "test", captureDuration: 0 }), false, "already pending");
  CcpTelemetry.ccpTelemetryTick();
  assert.equal(CcpTelemetry.ccpTelemetryIsStarted(), true);
  assert.equal(CcpTelemetry.ccpTelemetryIsConnected(), true);
  CcpTelemetry.ccpStopTelemetry();
  assert.equal(CcpTelemetry.ccpTelemetryIsStarted(), false);
  assert.equal(CcpTelemetry.ccpTelemetryIsStopped(), false, "a requested stop is not yet stopped");
  CcpTelemetry.ccpTelemetryTick();
  assert.equal(CcpTelemetry.ccpTelemetryIsStopped(), true);
  assert.deepEqual(events, [ CCP_TELEMETRY_STARTED, CCP_TELEMETRY_STOPPED ]);

  let now = 1000;
  t.mock.method(performance, "now", () => now);
  CcpTelemetry.ccpStartTelemetry({ applicationName: "test", captureDuration: 30 });
  CcpTelemetry.ccpTelemetryTick();
  now += 10;
  assert.equal(CcpTelemetry.ccpTelemetryRemainingCaptureDuration(), 20);
  CcpTelemetry.ccpTelemetryTick();
  now += 25;
  CcpTelemetry.ccpTelemetryTick();
  CcpTelemetry.ccpTelemetryTick();
  assert.equal(CcpTelemetry.ccpTelemetryIsStopped(), true, "the timed capture stopped itself");
  assert.equal(CcpTelemetry.ccpTelemetryRemainingCaptureDuration(), 0);
});

test("a zone is recorded only while a capture runs and its category is active, as a mark and a measure (cpp:1039-1110)", t =>
{
  const [ active ] = CcpTelemetry.ccpTelemetryCategoryRegister("test-zone-active");
  const [ inactive ] = CcpTelemetry.ccpTelemetryCategoryRegister("test-zone-inactive");

  assert.equal(TelemetryZone.begin(active, "test-before-start"), null, "no capture, no zone");
  TelemetryZone.end(null);
  assert.equal(measures("test-before-start").length, 0, "no capture, no zone");

  Capture(t, [ active ]);
  assert.equal(TelemetryZone.begin(inactive, "test-inactive"), null, "an inactive category makes no zone");
  assert.equal(measures("test-inactive").length, 0, "an inactive category records nothing");

  const zone = TelemetryZone.begin(active, "test-active", "file.cpp", 12);
  zone.text("first");
  zone.text("second");
  TelemetryZone.end(zone);
  const [ measure ] = measures("test-active");
  assert.equal(performance.getEntriesByName("test-active", "mark").length, 1);
  assert.deepEqual(measure.detail, { category: "test-zone-active", filename: "file.cpp", lineno: 12, text: "first\nsecond" });
});

test("the deprecated handle form records in the built-in category with that bit (cpp:1005-1021)", t =>
{
  assert.equal(TelemetryZone.begin__Handle(CcpTelemetry.TMCM_CPP, "test-handle-before"), null, "no capture, no zone");

  const cpp = CcpTelemetry.ccpTelemetryGetRegisteredCategories().find(category => category.name === "cpp");
  Capture(t, [ cpp ]);
  assert.equal(TelemetryZone.begin__Handle(CcpTelemetry.TMCM_GENERAL, "test-handle-general"), null, "an inactive bit makes no zone");
  const zone = TelemetryZone.begin__Handle(CcpTelemetry.TMCM_CPP, "test-handle-cpp", "file.cpp", 7, CcpColor.Yellow);
  TelemetryZone.end(zone);
  const [ measure ] = measures("test-handle-cpp");
  assert.deepEqual(measure.detail, { category: "cpp", filename: "file.cpp", lineno: 7, text: "" });
});

test("the door registers categories as interned-colour wrappers and sets the mask through them (_Blue.cpp:885-1024)", t =>
{
  const category = g_statistics.RegisterTelemetryCategory("test-door", BlueTelemetryColor.Orange);
  assert.ok(category instanceof BlueTelemetryCategory);
  assert.equal(category.name, "test-door");
  assert.equal(category.color, BlueTelemetryColor.Orange, "colours are interned");
  assert.equal(BlueTelemetryColor.Aqua.name, "Aqua / Cyan");
  assert.equal(BlueTelemetryColor.get(CcpColor.SteelBlue).value, 0x4682b4);
  assert.equal(g_statistics.RegisterTelemetryCategory("test-door-default").color, BlueTelemetryColor.SteelBlue);
  assert.throws(() => g_statistics.RegisterTelemetryCategory(""), TelemetryCategoryError);

  g_statistics.SetActiveTelemetryCategories([ category ]);
  t.after(() => g_statistics.SetActiveTelemetryCategories([]));
  assert.deepEqual(g_statistics.GetActiveTelemetryCategories().map(active => active.name), [ "test-door" ]);
  assert.throws(() => g_statistics.SetActiveTelemetryCategories([ {} ]), TypeError);
  assert.ok(g_statistics.GetRegisteredTelemetryCategories().some(registered => registered.name === "test-door"));
});

test("script zones nest on the door's stack, take text, and end when the capture stops (cpp:34-80, :214-239)", t =>
{
  const config = new BlueStatisticsTelemetryConfig();
  config.applicationName = "test";
  g_statistics.StartTelemetryFromConfig(config);
  assert.equal(g_statistics.isTelemetryConnectionRequested, true);
  g_statistics.UpdateTelemetry();
  assert.equal(g_statistics.isTelemetryStarted, true);
  g_statistics.SetActiveTelemetryCategories([ g_statistics.RegisterTelemetryCategory("blue") ]);
  t.after(() =>
  {
    g_statistics.SetActiveTelemetryCategories([]);
    performance.clearMarks();
    performance.clearMeasures();
  });

  g_statistics.EnterZone("test-outer");
  g_statistics.EnterZone("test-inner");
  g_statistics.AppendToZone("inner text");
  g_statistics.LeaveZone();
  assert.equal(measures("test-inner")[0].detail.text, "inner text");
  assert.equal(measures("test-outer").length, 0, "the outer zone is still open");

  g_statistics.StopTelemetry();
  g_statistics.UpdateTelemetry();
  assert.equal(g_statistics.isTelemetryStarted, false);
  assert.equal(measures("test-outer").length, 1, "stopping ends the zones scripts left open");
  assert.equal(g_statistics.isTelemetryPaused, false);
});

test("a time span is a measure between its calls while a capture runs (_Blue.cpp:719-766, adapted)", t =>
{
  Capture(t, []);
  const id = g_statistics.BeginTimeSpan("test-span");
  assert.ok(id > 0xf00000000);
  g_statistics.EndTimeSpan(id, "test-span");
  assert.equal(measures("test-span").length, 1);
  g_statistics.EndTimeSpan(id, "test-span");
  assert.equal(measures("test-span").length, 1, "a span ends once");
});

test("TriDevice's tick is a Trinity zone under its statistic's name (TriDevice.cpp:699; trinity.cpp:80-85)", t =>
{
  const device = new TriDevice();
  t.mock.method(device, "Update", () => device);
  t.mock.method(device, "HandleRenderTick", () => device);
  // The first tick registers Trinity's category, as Carbon's first use does.
  device.OnTick(0, 0);
  const trinity = CcpTelemetry.ccpTelemetryGetRegisteredCategories().find(category => category.name === "trinity");
  Capture(t, [ trinity ]);
  device.OnTick(0, 0);
  const [ measure ] = measures("Trinity/device/OnTick");
  assert.equal(measure.detail.category, "trinity");
  assert.equal(trinity.color, CcpColor.PowderBlue, "Trinity registers its category in powder blue");
});
