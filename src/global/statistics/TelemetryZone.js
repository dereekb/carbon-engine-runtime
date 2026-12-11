// Source: core/include/CcpTelemetry.h:91-113
// Source: core/CcpTelemetry.cpp:1005-1110

import { CcpTelemetry } from "./CcpTelemetry.js";
import { CcpColor } from "../consts/ccpColor.js";

/**
 * @typedef {import("./CcpTelemetry.js").CcpTelemetryCategory} CcpTelemetryCategory
 */

/**
 * A named, timed span of work in a category, recorded while a capture runs and its category is active. A site begins
 * one with `TelemetryZone.begin` and ends it with `TelemetryZone.end`; outside a capture there is no zone, and the two
 * calls allocate nothing.
 *
 * Carbon: TelemetryZone (core/include/CcpTelemetry.h:91-113)
 *
 * @adapted a recorded zone is a `performance.mark` where it begins and a `performance.measure` from it where it ends,
 *   in place of Tracy's zone (projects/blue-statistics.md § 4, cppctamber's yes). Carbon's zone is a stack object that
 *   costs nothing when inactive and ends at scope end; JavaScript has neither, so an inactive zone is null and the site
 *   ends it, in a `finally` where it returns early or throws between the two.
 */
export class TelemetryZone
{
  /** @type {PerformanceMark} The zone's beginning: Carbon's `Private::telemetryContext`. */
  _mark;

  /** @type {string} The name shown. */
  _name;

  /** @type {?string[]} The text attached with `text`, shown beside the zone; made on the first. */
  _text = null;

  /**
   * Begins a recorded zone. Only `begin` makes one, once it has decided there is a zone.
   *
   * @param {CcpTelemetryCategory} category The category.
   * @param {string} name The name shown.
   * @param {string} filename The source file, as Carbon's `__FILE__`.
   * @param {number} lineno The source line, as Carbon's `__LINE__`.
   */
  constructor(category, name, filename, lineno)
  {
    this._name = name;
    this._mark = performance.mark(name, { detail: { category: category.name, filename, lineno } });
  }

  /**
   * Begins a zone where Carbon makes one: a zone while a capture runs and its category is active, else null
   * (cpp:1039-1050).
   *
   * Carbon: TelemetryZone::TelemetryZone
   *
   * @param {CcpTelemetryCategory} category The category.
   * @param {string} name The name shown.
   * @param {string} [filename=""] The source file, as Carbon's `__FILE__`.
   * @param {number} [lineno=0] The source line, as Carbon's `__LINE__`.
   * @returns {?TelemetryZone} The zone, or null when none is recorded.
   */
  static begin(category, name, filename = "", lineno = 0)
  {
    if (!CcpTelemetry.ccpTelemetryIsStarted()) return null;

    // Tracy keeps an inactive zone and draws nothing; ours makes none.
    if (!CcpTelemetry._isProfilerCategoryActive(category.captureBit)) return null;

    return new TelemetryZone(category, name, filename, lineno);
  }

  /**
   * Begins a zone through Carbon's deprecated handle form, as `CCP_STATS_ZONE` does
   * (blue/include/BlueStatistics.h:226-227): its category is the built-in one whose capture bit is `handle`, so it
   * records exactly when that category's zones do (cpp:1005-1021).
   *
   * Carbon: TelemetryZone::TelemetryZone (the `uint32_t handle` overload)
   *
   * @param {number} handle A built-in category's capture bit: `CcpTelemetry.TMCM_GENERAL` or `TMCM_CPP`.
   * @param {string} name The name shown.
   * @param {string} [filename=""] The source file, as Carbon's `__FILE__`.
   * @param {number} [lineno=0] The source line, as Carbon's `__LINE__`.
   * @param {number} [color=CcpColor.White] The zone's colour, which Tracy draws; a measure has none.
   * @returns {?TelemetryZone} The zone, or null when none is recorded.
   */
  static begin__Handle(handle, name, filename = "", lineno = 0, color = CcpColor.White)
  {
    if (!CcpTelemetry.ccpTelemetryIsStarted()) return null;

    const captureBit = BigInt(handle);
    if (!CcpTelemetry._isProfilerCategoryActive(captureBit)) return null;

    const categories = CcpTelemetry._registeredProfilerCategories;
    const category = categories.find(entry => entry !== null && entry.captureBit === captureBit);
    return new TelemetryZone(category, name, filename, lineno);
  }

  /**
   * Ends a zone `begin` made: a recorded one becomes a measure from its beginning, whatever the capture's state
   * (cpp:1075-1089); null does nothing.
   *
   * Carbon: ~TelemetryZone
   *
   * @param {?TelemetryZone} zone The zone, or null.
   * @returns {void}
   */
  static end(zone)
  {
    if (zone === null) return;

    const detail = { ...zone._mark.detail, text: zone._text === null ? "" : zone._text.join("\n") };
    performance.measure(zone._name, { start: zone._mark.startTime, detail });
  }

  /**
   * Attaches text to the zone, shown beside it; nothing once the capture has stopped (cpp:1104-1110).
   *
   * Carbon: TelemetryZone::text
   *
   * @param {string} text The text.
   * @returns {void}
   */
  text(text)
  {
    if (CcpTelemetry.ccpTelemetryIsStarted()) (this._text ??= []).push(text);
  }
}
