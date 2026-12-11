// Source: blue/include/BlueStatistics.h:107-206
// Source: blue/src/BlueStatistics.cpp:14-17, :193-204, :354-447
// Source: blue/src/BlueStatistics_Blue.cpp:474-651, :768-883, :1030-1405
import { exposure as be } from "#be";
import { IRoot } from "../exposure/IRoot.js";
import { CcpStatistics } from "../../global/statistics/CcpStatistics.js";
import { CcpStaticStatisticsEntry } from "../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsEntry } from "./CcpStatisticsEntry.js";

/** Carbon's names for the entry types, by `CcpStatisticsType_t` (_Blue.cpp:478). */
const TYPE_NAMES = [ "counterHigh", "counterLow", "memory", "time" ];

/**
 * @typedef {object} BlueStatisticsAccumulatorEntry
 * @property {import("../interfaces/ICcpStatisticsAccumulator.js").ICcpStatisticsAccumulator} accumulator The
 *   accumulator that takes the entry's value every frame.
 * @property {CcpStaticStatisticsEntry} stat The entry.
 */

/**
 * Blue's statistics, the module object `statistics` (`blue.statistics`): the door to Core's registry
 * (`CcpStatistics`). Its `Update` runs at the end of every Blue pump: Core's capture, then each accumulator takes its
 * entry's value, then, between `BeginCapture` and `EndCapture`, every entry's value is recorded per frame.
 *
 * Carbon: BlueStatistics (blue/include/BlueStatistics.h:107-206)
 *
 * @adapted Carbon's telemetry members (_Blue.cpp:1151-1387) are User Timing here, not yet built
 *   (projects/blue-statistics.md § 4, step 7); their rows come with them.
 */
@be.define({
  name: "BlueStatistics",
  // BlueStatistics.h:107: the C++ base list.
  inherit: [ IRoot ],
  // BlueStatistics_Blue.cpp:1032-1150 and :1389-1402, in Carbon's order; the telemetry rows come with step 7.
  members: [
    [ be.METHOD, "Register" ],
    [ be.METHOD, "Unregister" ],
    [ be.METHOD, "RegisterDerived" ],
    [ be.METHOD, "UnregisterDerived" ],
    [ be.METHOD, "Find" ],
    [ be.METHOD, "GetDescriptions" ],
    [ be.METHOD, "GetStats" ],
    [ be.METHOD, "GetValues" ],
    [ be.METHOD, "ResetPeaks" ],
    [ be.METHOD, "ResetDerived" ],
    [ be.METHOD, "GetSingleStat" ],
    [ be.METHOD, "SetAccumulator", be.WRAP ],
    [ be.METHOD, "GetAccumulator", be.WRAP ],
    [ be.METHOD, "BeginCapture", be.WRAP ],
    [ be.METHOD, "EndCapture", be.WRAP ]
  ]
})
export class BlueStatistics extends IRoot
{
  /** @type {Map<string, BlueStatisticsAccumulatorEntry>} m_accumulators (h:198): each accumulator by its entry's name. */
  _accumulators = new Map();

  /** @type {Map<string, number[]>} m_capture (h:199): each entry's values, one per frame, while capturing. */
  _capture = new Map();

  /** @type {boolean} m_isCapturing (h:201). */
  _isCapturing = false;

  /**
   * Makes a Core entry, which registers it (cpp:201-204).
   * @param {string} name The name.
   * @param {boolean} reset Whether it resets every frame.
   * @param {number} type A `CcpStatisticsType_t`.
   * @param {string} desc The description.
   * @returns {CcpStaticStatisticsEntry} The entry.
   * @carbon
   */
  static createDynamicEntry(name, reset, type, desc)
  {
    return new CcpStaticStatisticsEntry(name, reset, type, desc);
  }

  /**
   * One frame of statistics, at the end of Blue's pump (cpp:371-394; BlueOS.cpp:767-772): Core's capture, each
   * accumulator takes its entry's value, then, while capturing, every entry's value is recorded under its name.
   * @returns {void}
   * @carbon
   */
  Update()
  {
    CcpStatistics.Update();

    for (const { accumulator, stat } of this._accumulators.values()) accumulator.Add(stat.GetValue());

    this.UpdateTelemetry();

    if (this._isCapturing)
    {
      for (const entry of CcpStatistics.GetEntryArray())
      {
        const name = entry.GetName();
        let values = this._capture.get(name);
        if (values === undefined) this._capture.set(name, values = []);
        values.push(entry.GetValue());
      }
    }
  }

  /**
   * Carbon ticks Tracy here (cpp:310-316).
   * @adapted User Timing, which stands in for Tracy (projects/blue-statistics.md § 4), needs no tick.
   * @returns {void}
   */
  UpdateTelemetry()
  {
  }

  /**
   * Starts recording every entry's value per frame, from an empty record (cpp:354-358).
   * @returns {void}
   * @carbon
   */
  BeginCapture()
  {
    this._isCapturing = true;
    this._capture.clear();
  }

  /**
   * Stops recording, and gives each entry's values per frame, by name in name order, as Carbon's `std::map` holds
   * them (cpp:360-369). The record stays until the next `BeginCapture`.
   * @returns {Object<string, number[]>} The values per frame, by entry name.
   * @carbon
   */
  EndCapture()
  {
    this._isCapturing = false;
    const result = {};
    for (const name of [ ...this._capture.keys() ].sort()) result[name] = this._capture.get(name).slice();
    return result;
  }

  /**
   * Gives an entry, looked up by name in the entries and then the derived entries, an accumulator that takes its
   * value every frame; a null accumulator takes it away (cpp:397-436). A name no entry has sets nothing.
   * @param {string} name The entry's name.
   * @param {?import("../interfaces/ICcpStatisticsAccumulator.js").ICcpStatisticsAccumulator} lg The accumulator.
   * @returns {void}
   * @carbon
   */
  SetAccumulator(name, lg)
  {
    if (lg === null)
    {
      this._accumulators.delete(name);
      return;
    }

    const stat = BlueStatistics._FindEntry(name);
    if (stat !== null) this._accumulators.set(name, { accumulator: lg, stat });
  }

  /**
   * The accumulator of an entry's name, or null (cpp:438-447).
   * @param {string} name The entry's name.
   * @returns {?import("../interfaces/ICcpStatisticsAccumulator.js").ICcpStatisticsAccumulator} The accumulator.
   * @carbon
   */
  GetAccumulator(name)
  {
    const entry = this._accumulators.get(name);
    return entry === undefined ? null : entry.accumulator;
  }

  /**
   * Registers a script's entry: makes its Core entry, which registers itself (_Blue.cpp:768-786).
   * @param {CcpStatisticsEntry} entry The entry.
   * @returns {void}
   * @carbon
   */
  Register(entry)
  {
    entry.GetAttachedStat();
  }

  /**
   * Unregisters nothing.
   *
   * Bug (BlueStatistics_Blue.cpp:788-804; Carbon known defect CE-318): Carbon casts the entry to a
   * `CcpStaticStatisticsEntry` and returns without unregistering it.
   * @param {CcpStatisticsEntry} _entry The entry.
   * @returns {void}
   * @carbon
   */
  Unregister(_entry)
  {
  }

  /**
   * Adds a derived entry for Core's `Update` to calculate (_Blue.cpp:806-824).
   * @param {import("../../global/statistics/CcpDerivedStatisticsEntry.js").CcpDerivedStatisticsEntry} entry The
   *   entry.
   * @returns {void}
   * @carbon
   */
  RegisterDerived(entry)
  {
    CcpStatistics.RegisterDerived(entry);
  }

  /**
   * Takes a derived entry out of Core's derived entries (_Blue.cpp:826-844).
   * @param {import("../../global/statistics/CcpDerivedStatisticsEntry.js").CcpDerivedStatisticsEntry} entry The
   *   entry.
   * @returns {void}
   * @carbon
   */
  UnregisterDerived(entry)
  {
    CcpStatistics.UnregisterDerived(entry);
  }

  /**
   * A script's entry attached to the entry of a name, looked up in the entries and then the derived entries, or null
   * (_Blue.cpp:846-883). Each call makes a new one.
   * @param {string} name The entry's name.
   * @returns {?CcpStatisticsEntry} The entry.
   * @carbon
   */
  Find(name)
  {
    const stat = BlueStatistics._FindEntry(name);
    if (stat === null) return null;

    const entry = new CcpStatisticsEntry();
    entry.AttachStat(stat);
    return entry;
  }

  /**
   * Each entry's description and type name, by its name: the entries, then the derived entries (_Blue.cpp:474-507).
   *
   * Quirk (CcpStatistics.cpp:61, :105; Carbon known defect CE-319): a derived entry is in both arrays.
   * @returns {Object<string, [string, string]>} `{ name: [description, type] }`.
   * @carbon
   */
  GetDescriptions()
  {
    const result = {};
    for (const entry of [ ...CcpStatistics.GetEntryArray(), ...CcpStatistics.GetDerivedEntryArray() ])
    {
      result[entry.GetName()] = [ entry.GetDescription(), TYPE_NAMES[entry.GetType()] ];
    }
    return result;
  }

  /**
   * Each entry's name, value and peak: the entries, then the derived entries (_Blue.cpp:510-547).
   *
   * Quirk (CcpStatistics.cpp:61, :105; Carbon known defect CE-319): a derived entry is in both arrays, so it is listed
   * twice.
   * @returns {Array<[string, number, number]>} `[name, value, peak]` per entry.
   * @carbon
   */
  GetStats()
  {
    const result = [];
    for (const entry of [ ...CcpStatistics.GetEntryArray(), ...CcpStatistics.GetDerivedEntryArray() ])
    {
      result.push([ entry.GetName(), entry.GetValue(), entry.GetPeak() ]);
    }
    return result;
  }

  /**
   * Each entry's value and peak, by its name: the entries, then the derived entries (_Blue.cpp:549-580).
   *
   * Quirk (CcpStatistics.cpp:61, :105; Carbon known defect CE-319): a derived entry is in both arrays.
   * @returns {Object<string, [number, number]>} `{ name: [value, peak] }`.
   * @carbon
   */
  GetValues()
  {
    const result = {};
    for (const entry of [ ...CcpStatistics.GetEntryArray(), ...CcpStatistics.GetDerivedEntryArray() ])
    {
      result[entry.GetName()] = [ entry.GetValue(), entry.GetPeak() ];
    }
    return result;
  }

  /**
   * Resets every entry's peak, then every derived entry's (_Blue.cpp:582-602).
   * @returns {void}
   * @carbon
   */
  ResetPeaks()
  {
    for (const entry of CcpStatistics.GetEntryArray()) entry.ResetPeak();
    for (const entry of CcpStatistics.GetDerivedEntryArray()) entry.ResetPeak();
  }

  /**
   * Resets every derived entry and its peak (_Blue.cpp:604-616).
   * @returns {void}
   * @carbon
   */
  ResetDerived()
  {
    for (const entry of CcpStatistics.GetDerivedEntryArray())
    {
      entry.Reset();
      entry.ResetPeak();
    }
  }

  /**
   * The value of the entry of a name, looked up in the entries and then the derived entries, or null
   * (_Blue.cpp:618-651).
   * @param {string} stat The entry's name.
   * @returns {?number} The value.
   * @throws {TypeError} For an empty name, where Carbon returns NULL with no exception set, which Python raises.
   * @carbon
   */
  GetSingleStat(stat)
  {
    if (!stat) throw new TypeError("GetSingleStat: the stat name is empty");

    const entry = BlueStatistics._FindEntry(stat);
    return entry === null ? null : entry.GetValue();
  }

  /**
   * The first entry of a name in the entries, then in the derived entries, or null: the search each of
   * `SetAccumulator`, `Find` and `GetSingleStat` writes out (cpp:409-430; _Blue.cpp:632-648, :856-880).
   * @param {string} name The name.
   * @returns {?CcpStaticStatisticsEntry} The entry.
   */
  static _FindEntry(name)
  {
    for (const entry of CcpStatistics.GetEntryArray()) if (entry.GetName() === name) return entry;
    for (const entry of CcpStatistics.GetDerivedEntryArray()) if (entry.GetName() === name) return entry;
    return null;
  }
}

/**
 * `g_statistics` (cpp:14-17): the one BlueStatistics, Blue's `statistics` module object, which `PumpOS` updates.
 * `blue.statistics` is this object.
 */
export const g_statistics = new BlueStatistics();
