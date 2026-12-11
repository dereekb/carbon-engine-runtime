// Source: core/include/CcpTelemetry.h:91-113
// Source: core/CcpTelemetry.cpp:1039-1110

import { CcpTelemetry } from "./CcpTelemetry.js";

/**
 * @typedef {import("./CcpTelemetry.js").CcpTelemetryCategory} CcpTelemetryCategory
 */

/**
 * A named, timed span of work in a category: begun where it is made, ended by `End`. Whether it is recorded is decided
 * once, when it is made: a capture must be running and its category active.
 *
 * Carbon: TelemetryZone (core/include/CcpTelemetry.h:91-113)
 *
 * @adapted a recorded zone is a `performance.mark` where it begins and a `performance.measure` from it where it ends,
 *   in place of Tracy's zone (projects/blue-statistics.md § 4, cppctamber's yes); JavaScript has no destructor at scope
 *   end, so the span ends with `End()`. The legacy constructor that takes a capture bit is not ported.
 */
export class TelemetryZone
{
  /** @type {PerformanceMark|null} The zone's beginning while it is recorded: Carbon's `Private::telemetryContext`. */
  _mark = null;

  /** @type {string} The name shown. */
  _name = "";

  /** @type {string[]} The text attached with `text`, shown beside the zone. */
  _text = [];

  /**
   * Begins the zone, recorded only while a capture runs and its category is active (cpp:1039-1050).
   *
   * @param {CcpTelemetryCategory} category The category.
   * @param {string} name The name shown.
   * @param {string} [filename=""] The source file, as Carbon's `__FILE__`.
   * @param {number} [lineno=0] The source line, as Carbon's `__LINE__`.
   */
  constructor(category, name, filename = "", lineno = 0)
  {
    if (!CcpTelemetry.ccpTelemetryIsStarted()) return;

    // Tracy keeps an inactive zone and draws nothing; ours makes no mark.
    if (!CcpTelemetry._isProfilerCategoryActive(category.captureBit)) return;

    this._name = name;
    this._mark = performance.mark(name, { detail: { category: category.name, filename, lineno } });
  }

  /**
   * Attaches text to the zone, shown beside it; nothing unless it is recorded and the capture runs (cpp:1104-1110).
   *
   * Carbon: TelemetryZone::text
   *
   * @param {string} text The text.
   * @returns {void}
   */
  text(text)
  {
    if (CcpTelemetry.ccpTelemetryIsStarted() && this._mark !== null) this._text.push(text);
  }

  /**
   * Ends the zone: a recorded one becomes a measure from its beginning, whatever the capture's state (cpp:1075-1089).
   *
   * Carbon: ~TelemetryZone
   *
   * @returns {void}
   */
  End()
  {
    if (this._mark === null) return;

    performance.measure(this._name, { start: this._mark.startTime, detail: { ...this._mark.detail, text: this._text.join("\n") } });
    this._mark = null;
  }
}
