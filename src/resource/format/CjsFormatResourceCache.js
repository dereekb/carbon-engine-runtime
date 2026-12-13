/**
 * Plain resource metadata retained by one format class until explicitly cleared.
 * @adapted Standalone browser formats retain parsed metadata without resource ownership.
 * Callers supply plain data and do not mutate it after storing it; bytes and resources stay elsewhere.
 */
export class CjsFormatResourceCache
{
  /** The stored metadata by lower-cased resource path. */
  _entries = new Map();

  /**
   * Replaces the metadata for a resource path.
   * @param {string} resPath Resource path.
   * @param {*} value Caller-owned plain data, retained unchanged.
   * @returns {void}
   */
  Set(resPath, value)
  {
    this._entries.set(resPath.toLowerCase(), value);
  }

  /**
   * Returns the stored metadata without copying it.
   * @param {string} resPath Resource path.
   * @returns {*} Stored data, or undefined when absent.
   */
  Get(resPath)
  {
    return this._entries.get(resPath.toLowerCase());
  }

  /**
   * Reports whether a resource path has metadata.
   * @param {string} resPath Resource path.
   * @returns {boolean} Whether an entry exists.
   */
  Has(resPath)
  {
    return this._entries.has(resPath.toLowerCase());
  }

  /**
   * Removes every entry owned by this format cache.
   * @returns {void}
   */
  Clear()
  {
    this._entries.clear();
  }
}
