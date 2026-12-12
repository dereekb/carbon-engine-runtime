import { CcpStaticStatisticsEntry } from "../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../../global/consts/ccpStatistics.js";

// Ours (non-carbon-extensions: long animation frames): the frames the browser reports as long, and how long they
// blocked it, each frame.
const longAnimationFrameCount = new CcpStaticStatisticsEntry("Blue/longAnimationFrameCount", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Long animation frames the browser reported");
const longAnimationFrameBlockingTime = new CcpStaticStatisticsEntry("Blue/longAnimationFrameBlockingTime", true, CcpStatisticsType_t.CST_TIME, "Time the long animation frames the browser reported blocked it");

/**
 * Counts the long animation frames the browser reports, and their blocking time, into two statistics entries reset
 * every frame. The browser's frame is longer than Blue's pump: it holds rendering, input and every task between
 * pumps, so a long frame is time Carbon's frame cannot see. Chromium reports long animation frames only to the
 * top-level document, so a library running in a frame is handed the top window to observe (cppctamber, 2026-12-12).
 *
 * Ours, an extension (projects/blue-statistics.md § 4, cppctamber's yes, 2026-12-12). Carbon has no frame outside
 * its pump to observe; Tracy shows a frame's whole timeline instead.
 */
export class CjsLongAnimationFrames
{
  /** @type {?PerformanceObserver} The observer, while observing. */
  _observer = null;

  /**
   * Starts observing, where the browser reports long animation frames; elsewhere the entries stay at zero.
   * @param {Window|typeof globalThis} [view=globalThis] The window whose long animation frames are counted: the
   *   top-level window, as Chromium reports them to no other.
   * @returns {void}
   */
  Initialize(view = globalThis)
  {
    if (!view.PerformanceObserver?.supportedEntryTypes?.includes("long-animation-frame")) return;

    this._observer = new view.PerformanceObserver(list => this._OnEntries(list.getEntries()));
    this._observer.observe({ type: "long-animation-frame" });
  }

  /**
   * Counts reported frames and adds their blocking time.
   * @param {Array<{blockingDuration: number}>} entries The browser's entries, blocking times in milliseconds.
   * @returns {void}
   */
  _OnEntries(entries)
  {
    for (const entry of entries)
    {
      longAnimationFrameCount.Inc();
      longAnimationFrameBlockingTime.Add__double(entry.blockingDuration / 1000);
    }
  }
}
