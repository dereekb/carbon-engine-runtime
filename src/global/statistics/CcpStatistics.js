// Source: core/include/CcpStatistics.h
// Source: core/CcpStatistics.cpp

/**
 * @typedef {import("./CcpStaticStatisticsEntry.js").CcpStaticStatisticsEntry} CcpStaticStatisticsEntry
 * @typedef {import("./CcpDerivedStatisticsEntry.js").CcpDerivedStatisticsEntry} CcpDerivedStatisticsEntry
 */

/**
 * Core's registry of statistics: every entry registers itself when made, and `Update` captures them all once a frame,
 * then calculates and captures the derived ones. Used through its statics, as Carbon's is.
 *
 * Carbon: CcpStatistics (core/include/CcpStatistics.h:147-167)
 * Its body: core/CcpStatistics.cpp:13-93.
 *
 * @adapted each JavaScript realm has its own registry: a worker's entries stay in its realm.
 */
export class CcpStatistics
{
    /** @type {CcpStaticStatisticsEntry[]} s_entries (cpp:13-17): every entry, in the order they registered. */
    static _entries = [];

    /** @type {CcpDerivedStatisticsEntry[]} s_derivedEntries (cpp:19-23): the derived entries `Update` calculates. */
    static _derivedEntries = [];

    /**
     * Adds an entry; each entry calls this when made (cpp:39-42).
     * @param {CcpStaticStatisticsEntry} entry The entry.
     * @returns {void}
     * @carbon
     */
    static Register(entry)
    {
        CcpStatistics._entries.push(entry);
    }

    /**
     * Takes an entry out, moving the last entry into its place (cpp:44-57). An entry it does not hold is ignored.
     * @param {CcpStaticStatisticsEntry} entry The entry.
     * @returns {void}
     * @carbon
     */
    static Unregister(entry)
    {
        const a = CcpStatistics._entries, index = a.indexOf(entry);
        if (index === -1) return;

        a[index] = a[a.length - 1];
        a.pop();
    }

    /**
     * Adds a derived entry for `Update` to calculate (cpp:59-62). It is in the entry array already, from when it was
     * made.
     * @param {CcpDerivedStatisticsEntry} entry The entry.
     * @returns {void}
     * @carbon
     */
    static RegisterDerived(entry)
    {
        CcpStatistics._derivedEntries.push(entry);
    }

    /**
     * Takes a derived entry out, moving the last one into its place (cpp:64-77). It stays in the entry array.
     * @param {CcpDerivedStatisticsEntry} entry The entry.
     * @returns {void}
     * @carbon
     */
    static UnregisterDerived(entry)
    {
        const a = CcpStatistics._derivedEntries, index = a.indexOf(entry);
        if (index === -1) return;

        a[index] = a[a.length - 1];
        a.pop();
    }

    /**
     * Resets every entry's peak (cpp:25-32).
     * @returns {void}
     * @carbon
     */
    static Init()
    {
        for (const entry of CcpStatistics._entries) entry.ResetPeak();
    }

    /**
     * Does nothing, as Carbon's (cpp:34-37).
     * @returns {void}
     * @carbon
     */
    static Shutdown()
    {
    }

    /**
     * Captures every entry, then calculates and captures every derived entry (cpp:79-93).
     *
     * Quirk (CcpStatistics.cpp:61, :105; Carbon known defect CE-319): a derived entry is in both arrays, so it is
     * captured twice a frame, once before its calculation and once after.
     * @returns {void}
     * @carbon
     */
    static Update()
    {
        for (const entry of CcpStatistics._entries) entry.Capture();

        for (const entry of CcpStatistics._derivedEntries)
        {
            entry.CalcDerivedStats();
            entry.Capture();
        }
    }

    /**
     * The entry array itself (cpp:13-17).
     * @returns {CcpStaticStatisticsEntry[]}
     * @carbon
     */
    static GetEntryArray()
    {
        return CcpStatistics._entries;
    }

    /**
     * The derived entry array itself (cpp:19-23).
     * @returns {CcpDerivedStatisticsEntry[]}
     * @carbon
     */
    static GetDerivedEntryArray()
    {
        return CcpStatistics._derivedEntries;
    }
}
