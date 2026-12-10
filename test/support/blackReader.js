// Reads Black or Red bytes the way LoadObject does: resMan's GetReaderForStream picks BlackReader or YamlReader by
// the file's header, and the reader builds the registered Blue classes the file names (BlueResMan.cpp:777-842).
// Tests that read a file into objects use this rather than repeating the reader's caching and error handling.
import { BlueResMan } from "../../npm/dist/blue/resman/BlueResMan.js";
// The readers ask Blue's class registry (BeClasses) for each class, which BlueClasses sets up.
import "../../npm/dist/blue/exposure/BlueClasses.js";

/** A manager of the tests' own, so a test that swaps `blue.resMan` for a stub still reads through the real door. */
const resMan = new BlueResMan();

/**
 * The reader LoadObject would keep for one file.
 *
 * @param {ArrayBuffer|ArrayBufferView} bytes The file.
 * @param {{initialize?: boolean, path?: string}} [options] `initialize: false` skips Initialize on the objects built;
 *   `path` names the file in messages.
 * @returns {import("../../npm/dist/blue/format/IRootReader.js").IRootReader} The reader; `CreateObject(0)` builds a new
 *   graph each call.
 * @throws {Error} When the reader the bytes select cannot read them.
 */
export function blackBuilder(bytes, { initialize = true, path = "res:/test.black" } = {})
{
  const reader = resMan.GetReaderForStream(path, bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
  reader.SetDoInitialize(initialize);
  return reader;
}

/**
 * The file's root object.
 *
 * @param {ArrayBuffer|ArrayBufferView} bytes The file.
 * @param {{initialize?: boolean, path?: string}} [options] As `blackBuilder`.
 * @returns {object} The root object.
 * @throws {Error} With the reader's message when the read fails.
 */
export function readBlack(bytes, options = {})
{
  const reader = blackBuilder(bytes, options);
  const root = reader.CreateObject(0);
  if (root === null) throw new Error(reader.GetErrorMessage() || "root object is null");
  return root;
}
