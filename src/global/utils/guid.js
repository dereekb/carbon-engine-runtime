// Ours: how a guid is made, in one place (graph-methods-review.md § 4, decision 6; cppctamber, 2026-12-02). A guid
// is an object's session number: the next of one counter per process, never saved. Only a graph root has one, which
// its door makes on first ask (ICjsGraphRoot.GetGuid).

/** The last guid made; 0 before the first. */
let lastGuid = 0;

/**
 * The next guid.
 *
 * @returns {number} The guid, 1 or more.
 */
export function guid()
{
  return ++lastGuid;
}
