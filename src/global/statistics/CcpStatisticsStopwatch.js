// Source: core/include/CcpStatistics.h

/**
 * @typedef {import("./CcpStaticStatisticsEntry.js").CcpStaticStatisticsEntry} CcpStaticStatisticsEntry
 */

/**
 * Times a span into an entry: made at its start, it adds the seconds since then to the entry at its end.
 *
 * Carbon: CcpStatisticsStopwatch (core/include/CcpStatistics.h:171-191)
 *
 * @adapted JavaScript has no destructor at scope end: the span ends with `End()`. Timed by `performance.now()`, in
 *   milliseconds, where Carbon reads `CcpGetTimestamp` over its frequency.
 */
export class CcpStatisticsStopwatch
{
    /** @type {CcpStaticStatisticsEntry|null} m_stat (h:189): the entry the span is added to. */
    _stat = null;

    /** @type {number} m_timestamp (h:190): the span's start, in `performance.now()` milliseconds. */
    _timestamp = 0;

    /**
     * Starts the span (h:175-178).
     * @param {CcpStaticStatisticsEntry} s The entry the span is added to.
     */
    constructor(s)
    {
        this._stat = s;
        this._timestamp = performance.now();
    }

    /**
     * Ends the span: adds its seconds to the entry, Carbon's destructor (h:180-186).
     * @returns {void}
     */
    End()
    {
        const deltaInSeconds = (performance.now() - this._timestamp) / 1000;
        this._stat.Add__double(deltaInSeconds);
    }
}
