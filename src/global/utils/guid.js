// A graph root gets its session number on the first ICjsGraphRoot.GetGuid call.
// All roots use one process-local counter, and the number is never saved.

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
