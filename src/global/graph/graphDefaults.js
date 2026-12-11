import { EDITFLAGS } from "../consts/blue.js";
import { GraphMemberFlags } from "../blueexposure/graphTraits.js";
import { getGraphObjectInfo, readGraphMember } from "./graphClassInfo.js";

/** Reused empty declaration list for actual object-class admission. */
const noTypes = [];

/**
 * Records what a new instance holds, for leaving defaults out of a bag. A reader calls this on
 * the first object it creates of a class, straight after the constructor and before any value.
 * Modelled on: IRootWriter::WriteMembers's default instance (blue/src/IRootWriter.cpp:25-37).
 *
 * The first real construction stands in for Carbon's spare instance. A class with none by the time a writer needs it gets one spare, once, without Initialize, so a bag does not depend on what was built before it.
 * @param {object} object Newly constructed object.
 * @returns {void}
 */
export function captureGraphDefaults(object)
{
  const info = getGraphObjectInfo(object, noTypes);
  info.compiled.defaults = captureGraphDefaultValues(object, info);
}

/**
 * What each member row of a new instance holds; two rows of one name each keep their own default.
 * @param {object} object The instance to capture.
 * @param {ClassInfo} info Its compiled class record.
 * @param {Set<object>} [seen] Objects already captured in this snapshot.
 * @returns {Map<VarEntry, *>} Defaults keyed by canonical member rows.
 */
export function captureGraphDefaultValues(object, info, seen = new Set())
{
  const values = new Map(); // alloc: once per class, keyed by the canonical member rows.
  seen.add(object);

  for (const member of info.compiled.members)
  {
    // CjsGraph reads a property row only when it persists or is runtime-only.
    if (member.role === "property" && member.isProperty && (member.editFlags & EDITFLAGS.PERSIST) === 0
      && (member.flags & GraphMemberFlags.RUNTIMEONLY) === 0) continue;
    const stored = readGraphMember(object, member);
    values.set(member, captureDefaultValue(stored, member, seen));
  }

  return values;
}

/**
 * One member's default. A list is only compared with nothing, as AreEqual does
 * (BlueVariable.cpp:274-349), so it keeps its size.
 *
 * A held object keeps its values and class: _isDefault recurses into an embedded one, and _getWriteDefaults writes a referenced one against them.
 * @param {*} stored Current member storage.
 * @param {VarEntry} member Its declared row.
 * @param {Set<object>} seen Objects already captured.
 * @returns {*} The detached value, collection size or held-object snapshot.
 */
function captureDefaultValue(stored, member, seen)
{
  if (stored === null || stored === undefined) return null;

  if (member.edgeKind === null) return copyDefaultValue(stored);

  if (member.collection === "map") return stored.size;
  if (member.collection !== null) return stored.length;
  if ((member.flags & EDITFLAGS.PERSIST) === 0 || typeof stored !== "object" || seen.has(stored)) return true;

  const info = getGraphObjectInfo(stored, member.edgeType);
  return { info, compiled: info.compiled, values: captureGraphDefaultValues(stored, info, seen) };
}

/**
 * A copy of a value member's default, down to its elements: a write fills the storage an object holds, so a
 * default that shared it would change with the object it was captured from.
 *
 * Once per class, at capture.
 * @param {*} stored Value storage to copy.
 * @returns {*} The copied storage or scalar.
 */
function copyDefaultValue(stored)
{
  if (ArrayBuffer.isView(stored)) return stored.slice(); // alloc: the class's default.
  if (Array.isArray(stored))
  {
    const copy = new Array(stored.length); // alloc: the class's default.
    for (let i = 0; i < stored.length; i++) copy[i] = stored[i] === null ? null : copyDefaultValue(stored[i]);
    return copy;
  }
  if (stored instanceof Map)
  {
    const copy = new Map(); // alloc: the class's default; a load refills the Map it finds.
    for (const [ key, value ] of stored) copy.set(key, value === null ? null : copyDefaultValue(value));
    return copy;
  }
  return stored;
}
