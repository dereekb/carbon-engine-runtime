// Core's statistics registry and entries, case for case Carbon's own tests (core/tests/CcpStatistics.cpp). Carbon's
// entries unregister in their destructors; here each test unregisters what it made (Entry, Mean, StdDev).
import test from "node:test";
import assert from "node:assert/strict";
import { CcpStatisticsType_t } from "../../../npm/dist/global/consts/ccpStatistics.js";
import { CcpStatistics } from "../../../npm/dist/global/statistics/CcpStatistics.js";
import { CcpStaticStatisticsEntry } from "../../../npm/dist/global/statistics/CcpStaticStatisticsEntry.js";
import { CcpMeanStatisticsEntry } from "../../../npm/dist/global/statistics/CcpMeanStatisticsEntry.js";
import { CcpStdDevStatisticsEntry } from "../../../npm/dist/global/statistics/CcpStdDevStatisticsEntry.js";
import { CcpStatisticsStopwatch } from "../../../npm/dist/global/statistics/CcpStatisticsStopwatch.js";

const { CST_COUNTER_HIGH, CST_COUNTER_LOW, CST_TIME } = CcpStatisticsType_t;

/** An entry, unregistered when the test ends, as Carbon's destructor would. */
function Entry(t, resetPerFrame = false, type = CST_COUNTER_LOW)
{
    const entry = new CcpStaticStatisticsEntry("entryName", resetPerFrame, type, "entry description");
    t.after(() => CcpStatistics.Unregister(entry));
    return entry;
}

/** A derived entry of a class, unregistered from both arrays when the test ends. */
function Derived(t, Type)
{
    const entry = new Type();
    t.after(() =>
    {
        CcpStatistics.UnregisterDerived(entry);
        CcpStatistics.Unregister(entry);
    });
    return entry;
}

test("CanCreateEntry", t =>
{
    const e = new CcpStaticStatisticsEntry("entryName", false, CST_COUNTER_LOW, "entry description");
    t.after(() => CcpStatistics.Unregister(e));
    assert.equal(e.GetName(), "entryName");
    assert.equal(e.GetResetPerFrame(), false);
    assert.equal(e.GetType(), CST_COUNTER_LOW);
    assert.equal(e.GetDescription(), "entry description");
});

test("CanSetEntryName, ResetPerFrameFlag, Type and Description", t =>
{
    const e = Entry(t);
    e.SetName("aaa");
    assert.equal(e.GetName(), "aaa");
    e.SetResetPerFrame(true);
    assert.equal(e.GetResetPerFrame(), true);
    e.SetType(CST_COUNTER_HIGH);
    assert.equal(e.GetType(), CST_COUNTER_HIGH);
    e.SetDescription("aaa");
    assert.equal(e.GetDescription(), "aaa");
});

test("EntryInitialValueIsZero; EntryValueDoesNotChangeUntilCaptureIsCalled", t =>
{
    const e = Entry(t);
    assert.equal(e.GetValue(), 0);
    assert.equal(e.GetPeak(), 0);
    e.Inc();
    assert.equal(e.GetValue(), 0);
});

test("CanIncreaseEntryValue; CanDecreaseEntryValue; IncreasingValueUpdatesItsPeak", t =>
{
    const inc = Entry(t);
    inc.Inc();
    inc.Capture();
    assert.equal(inc.GetValue(), 1);

    const dec = Entry(t);
    dec.Inc();
    dec.Inc();
    dec.Inc();
    dec.Dec();
    assert.equal(dec.GetPeak(), 3, "Dec leaves the peak");
    dec.Capture();
    assert.equal(dec.GetValue(), 2);
});

test("CanAddToEntyValue; CanSubtractFromEntyValue", t =>
{
    const e = Entry(t);
    e.Add(123);
    assert.equal(e.GetPeak(), 123);
    assert.equal(e.GetValue(), 0);
    e.Capture();
    assert.equal(e.GetValue(), 123);

    const s = Entry(t);
    s.Add(123);
    s.Add(-31);
    assert.equal(s.GetPeak(), 123);
    assert.equal(s.GetValue(), 0);
    s.Capture();
    assert.equal(s.GetValue(), 123 - 31);
});

test("CanSetEntyValue; CanResetEntryPeak", t =>
{
    const e = Entry(t);
    e.Set(123);
    assert.equal(e.GetPeak(), 123);
    assert.equal(e.GetValue(), 0);
    e.Capture();
    assert.equal(e.GetValue(), 123);
    e.ResetPeak();
    assert.equal(e.GetPeak(), 0);
});

test("CanAddDoubleToEntryValue; CanSetDoubleAsEntryValue: a counter truncates", t =>
{
    const add = Entry(t);
    add.Add__double(123.1);
    add.Capture();
    assert.equal(add.GetPeak(), 123);
    assert.equal(add.GetValue(), 123);

    const set = Entry(t);
    set.Set__double(123.1);
    set.Capture();
    assert.equal(set.GetPeak(), 123);
    assert.equal(set.GetValue(), 123);
});

test("CanAddDoubleToTimeEntryValue; CanSetDoubleAsTimeEntryValue: a time keeps microseconds and reads seconds", t =>
{
    const add = Entry(t, false, CST_TIME);
    add.Add__double(100.5);
    add.Add__double(123.1);
    add.Capture();
    assert.equal(add.GetPeak(), 223.6);
    assert.equal(add.GetValue(), 223.6);

    const set = Entry(t, false, CST_TIME);
    set.Set__double(123.1);
    set.Capture();
    assert.equal(set.GetPeak(), 123.1);
    assert.equal(set.GetValue(), 123.1);

    // The integer form of a time is microseconds (CCP_STATS_ADD; the plan's note on BlueRemoteStream.cpp:678).
    const micro = Entry(t, false, CST_TIME);
    micro.Add(1500000);
    micro.Capture();
    assert.equal(micro.GetValue(), 1.5);
});

test("NonAutoResetEntyValueIsNotResetOnCapture; AutoResetEntyValueIsResetOnCapture", t =>
{
    const kept = Entry(t, false);
    kept.Set(123);
    kept.Capture();
    assert.equal(kept.GetValue(), 123);
    kept.Capture();
    assert.equal(kept.GetValue(), 123);

    const reset = Entry(t, true);
    reset.Set(123);
    reset.Capture();
    assert.equal(reset.GetValue(), 123);
    reset.Capture();
    assert.equal(reset.GetValue(), 0);
});

test("UnattachedMeanEntryValueIsZero; CanGetMeanEntrySource; CanResetMeanEntrySource", t =>
{
    const mean = Derived(t, CcpMeanStatisticsEntry);
    mean.CalcDerivedStats();
    mean.Capture();
    assert.equal(mean.GetValue(), 0);

    const e = Entry(t, true);
    mean.SetSource(e);
    assert.equal(mean.GetSource(), e);
    mean.SetSource(null);
    assert.equal(mean.GetSource(), null);
});

test("MeanEntryValueIsMeanOfBaseEntryValues; CanResetMeanEntry", t =>
{
    const e = Entry(t, true);
    const mean = Derived(t, CcpMeanStatisticsEntry);
    mean.SetSource(e);

    for (const [ value, expected ] of [ [ 1, 1 ], [ 2, 1 ], [ 3, 2 ] ])
    {
        e.Set(value);
        e.Capture();
        mean.CalcDerivedStats();
        mean.Capture();
        assert.equal(mean.GetValue(), expected, "the mean of the values to " + value + ", truncated as Set takes it");
    }

    mean.Reset();
    mean.CalcDerivedStats();
    mean.Capture();
    assert.equal(mean.GetValue(), 3, "after Reset, the one sample is the source's value");
});

test("UnattachedStdDevEntryValueIsZero; CanGetStdDevEntrySource; CanResetStdDevEntrySource", t =>
{
    const stdDev = Derived(t, CcpStdDevStatisticsEntry);
    stdDev.CalcDerivedStats();
    stdDev.Capture();
    assert.equal(stdDev.GetValue(), 0);

    const e = Entry(t, true);
    stdDev.SetSource(e);
    assert.equal(stdDev.GetSource(), e);
    stdDev.SetSource(null);
    assert.equal(stdDev.GetSource(), null);
});

test("StdDevEntryValueIsStdDevOfBaseEntryValues; CanResetStdDevEntry", t =>
{
    const e = Entry(t, true);
    const stdDev = Derived(t, CcpStdDevStatisticsEntry);
    stdDev.SetSource(e);

    e.Set(1);
    e.Capture();
    stdDev.CalcDerivedStats();
    stdDev.Capture();
    assert.equal(stdDev.GetValue(), 0);
    e.Set(5);
    e.Capture();
    stdDev.CalcDerivedStats();
    stdDev.Capture();
    assert.equal(stdDev.GetValue(), 2, "the sample deviation of 1 and 5 is sqrt(8), truncated as Set takes it");

    stdDev.Reset();
    stdDev.CalcDerivedStats();
    stdDev.Capture();
    assert.equal(stdDev.GetValue(), 0);
});

test("a derived entry of a time source keeps seconds", t =>
{
    const e = Entry(t, true, CST_TIME);
    const mean = Derived(t, CcpMeanStatisticsEntry), stdDev = Derived(t, CcpStdDevStatisticsEntry);
    mean.SetSource(e);
    stdDev.SetSource(e);
    assert.equal(mean.GetType(), CST_TIME, "SetSource takes the source's type");

    // Exact in binary: a time is truncated to whole microseconds (cpp:176-188), so 0.03 s would read 0.029999.
    for (const seconds of [ 0.25, 0.75 ])
    {
        e.Set__double(seconds);
        e.Capture();
        for (const entry of [ mean, stdDev ])
        {
            entry.CalcDerivedStats();
            entry.Capture();
        }
    }
    assert.equal(mean.GetValue(), 0.5);
    assert.equal(stdDev.GetValue(), Math.trunc(Math.sqrt(0.125) * 1e6) / 1e6);
});

test("EntryIsAutoRegisteredWithCcpStatistics; an owner unregisters it, as Carbon's destructor does", t =>
{
    const entries = CcpStatistics.GetEntryArray(), prevSize = entries.length;
    const e = new CcpStaticStatisticsEntry("entryName", true, CST_COUNTER_LOW, "entry description");
    assert.equal(entries.length, prevSize + 1);
    assert.ok(entries.includes(e));

    CcpStatistics.Unregister(e);
    assert.equal(entries.length, prevSize);
    assert.ok(!entries.includes(e));
});

test("Unregister moves the last entry into the removed one's place (cpp:46-56)", t =>
{
    const entries = CcpStatistics.GetEntryArray();
    const [ a, b, c ] = [ Entry(t), Entry(t), Entry(t) ];
    const at = entries.indexOf(a);
    CcpStatistics.Unregister(a);
    assert.equal(entries[at], c);
    assert.equal(entries[at + 1], b);
});

test("CanRegisterDerivedEntryWithCcpStatistics; CanUnregisterDerivedEntryWithCcpStatistics", t =>
{
    const entries = CcpStatistics.GetDerivedEntryArray(), prevSize = entries.length;
    const mean = Derived(t, CcpMeanStatisticsEntry);
    CcpStatistics.RegisterDerived(mean);
    assert.equal(entries.length, prevSize + 1);
    assert.ok(entries.includes(mean));

    CcpStatistics.UnregisterDerived(mean);
    assert.equal(entries.length, prevSize);
    assert.ok(!entries.includes(mean));
});

test("UpdateCapturesEntryValue; UpdateCapturesDerivedEntryValue", t =>
{
    const e = Entry(t, false);
    e.Inc();
    const mean = Derived(t, CcpMeanStatisticsEntry);
    mean.SetSource(e);
    CcpStatistics.RegisterDerived(mean);

    CcpStatistics.Update();
    assert.equal(e.GetValue(), 1);
    assert.equal(mean.GetValue(), 1);
});

test("CE-319: a derived entry is in both arrays and Update captures it twice", t =>
{
    const mean = Derived(t, CcpMeanStatisticsEntry);
    CcpStatistics.RegisterDerived(mean);
    assert.ok(CcpStatistics.GetEntryArray().includes(mean), "made: an entry");
    assert.ok(CcpStatistics.GetDerivedEntryArray().includes(mean), "RegisterDerived: a derived entry");

    const captures = t.mock.method(mean, "Capture");
    CcpStatistics.Update();
    assert.equal(captures.mock.callCount(), 2);
});

test("Init resets every entry's peak", t =>
{
    const e = Entry(t);
    e.Set(7);
    CcpStatistics.Init();
    assert.equal(e.GetPeak(), 0);
});

test("CanMeasureTimeWithStopwatch", async t =>
{
    const e = Entry(t, false, CST_TIME);
    const stopwatch = new CcpStatisticsStopwatch(e);
    await new Promise(resolve => setTimeout(resolve, 100));
    stopwatch.End();

    e.Capture();
    assert.ok(e.GetValue() > 0.05, String(e.GetValue()));
    assert.ok(e.GetValue() < 0.25, String(e.GetValue()));
});

test("the stopwatch statics time a span without an object, as the instance does", async t =>
{
    const e = Entry(t, false, CST_TIME);
    const start = CcpStatisticsStopwatch.begin();
    assert.equal(typeof start, "number");
    await new Promise(resolve => setTimeout(resolve, 100));
    CcpStatisticsStopwatch.end(e, start);

    e.Capture();
    assert.ok(e.GetValue() > 0.05, String(e.GetValue()));
    assert.ok(e.GetValue() < 0.25, String(e.GetValue()));
});
