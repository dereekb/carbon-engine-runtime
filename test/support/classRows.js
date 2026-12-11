// Row lookups for tests: what a class's record (ClassInfo) holds under a member name. A test passes its own realm's
// ClassInfo (the built dist or src), so each lookup reads the records its classes were defined in.

/**
 * The row readers over one realm's class records.
 *
 * @param {Function} ClassInfo The realm's ClassInfo.
 * @returns {{rowsOf: Function, fieldRow: Function, memberRows: Function, propertyRows: Function, methodRow: Function}}
 *   The readers.
 */
export function classRows(ClassInfo)
{
    /**
     * Every row of a class: along its exposure chain (`parentClassInfo`), the class first, each level's exposed rows
     * (`memberTable`) and then its typed fields with no exposure (the CJS rows of `compiled.ownMembers`).
     *
     * @param {Function} Constructor The class.
     * @returns {object[]} The rows.
     */
    function rowsOf(Constructor)
    {
        const rows = [], listed = new Set();
        for (let level = ClassInfo.exposeToBlue(Constructor); level !== null; level = level.parentClassInfo)
        {
            for (const row of level.memberTable) { listed.add(row); rows.push(row); }
            for (const row of level.compiled.ownMembers) if (!listed.has(row)) rows.push(row);
        }
        return rows;
    }

    /**
     * The row a name names: the first row with that exposed name, else the row that stores the whole member under
     * that key; null when there is none.
     *
     * @param {Function} Constructor The class.
     * @param {string} name The exposed name or storage key.
     * @returns {object|null} The row.
     */
    function fieldRow(Constructor, name)
    {
        const rows = rowsOf(Constructor);
        return rows.find(row => row.name === name) ?? rows.find(row => row.key === name && row.index === -1) ?? null;
    }

    /**
     * A class's rows along its exposure chain, each name's from the nearest class that has it, that are not property
     * rows.
     *
     * @param {Function} Constructor The class.
     * @returns {object[]} The rows.
     */
    function memberRows(Constructor)
    {
        const rows = ClassInfo.exposeToBlue(Constructor).GetEntries(ClassInfo.allEditFlags, ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS);
        const owners = new Map();
        for (const row of rows) if (!owners.has(row.name)) owners.set(row.name, row.owner);
        return rows.filter(row => owners.get(row.name) === row.owner && row.role !== "property");
    }

    /**
     * The property rows (MAP_PROPERTY*) along a class's exposure chain, persisted or not.
     *
     * @param {Function} Constructor The class.
     * @returns {object[]} The rows.
     */
    function propertyRows(Constructor)
    {
        return rowsOf(Constructor).filter(row => row.role === "property");
    }

    /**
     * The method row a class's method table (`pyMethodTable`, the parents' appended) holds for a JS method, by its
     * key; null when the method is not exposed.
     *
     * @param {Function} Constructor The class.
     * @param {string} key The JS method name.
     * @returns {{name: string, key: string, origin: string, macro: (string|null), numOptional: number}|null} The row.
     */
    function methodRow(Constructor, key)
    {
        return ClassInfo.exposeToBlue(Constructor).pyMethodTable.find(row => row.key === key) ?? null;
    }

    return { rowsOf, fieldRow, memberRows, propertyRows, methodRow };
}

/**
 * Copies only shared type facts for comparisons between separately declared fixture classes.
 * No descriptor names, owners, handlers or conversion functions are introduced.
 * @param {object} row The compiled VarEntry.
 * @returns {object} Its storage and edge facts, including an item row when declared.
 */
export function rowTypeFacts(row)
{
    const { type, iid, signed, length, bits, ctor, structClass, edgeKind, edgeType, collection, item } = row;
    return { type, iid, signed, length, bits, ctor, structClass, edgeKind, edgeType, collection,
        item: item === null ? null : rowTypeFacts(item) };
}
