import { beMapMemberOffset } from "../blueexposure/blueUtil.js";
import { ClassInfo } from "../blueexposure/ClassInfo.js";

/**
 * Returns a class's record, built. A class with no definition of its own answers with its nearest defined
 * ancestor's, as a C++ subclass with no exposure inherits its parent's ExposeToBlue.
 *
 * Accepts a registered constructor or stable declared name; unknown classes fail.
 * @param {Function|string} type Constructor or declared name.
 * @returns {ClassInfo} The ready class record.
 */
export function getGraphClassInfo(type)
{
  let info = null;
  if (typeof type === "string") info = ClassInfo._byName.get(type);
  else for (let ctor = type; typeof ctor === "function" && ctor !== Function.prototype && !info?.exposed; ctor = Object.getPrototypeOf(ctor)) info = ClassInfo._byType.get(ctor);
  if (!info?.exposed) throw new TypeError(typeof type === "string" ? `Unknown graph class: ${type}` : "Unknown graph class.");
  return ClassInfo.ready(info);
}

/**
 * Resolves actual classes, using the declared type only for plain struct storage.
 * Modelled on: IRootReaderBase::HandlePropertyIRootPtr (blue/src/IRootReader.cpp:203).
 * @adapted JavaScript accepts exact records and explicit member-chain parents without a self IID; interface targets use the compiled IID set.
 * @param {object} object The value to admit.
 * @param {Array<Function|string>} types Declared slot types, or an empty array.
 * @returns {ClassInfo} The admitted class record.
 */
export function getGraphObjectInfo(object, types)
{
  if (typeof object !== "object") throw new TypeError("Graph edge requires an object.");
  const prototype = Object.getPrototypeOf(object);
  const plain = prototype === Object.prototype || prototype === null;

  if (types.length !== 0)
  {
    if (plain) return getGraphClassInfo(types[0]);

    const info = getGraphClassInfo(prototype.constructor);
    for (let i = 0; i < types.length; i++)
    {
      const declared = getGraphClassInfo(types[i]);
      if (info === declared || info.compiled.interfaces.has(declared.classId)) return info;
      if (!declared.compiled.interfaces.has(declared.classId) && info.compiled.chain.includes(declared)) return info;
    }

    throw new TypeError(`Graph edge is not assignable to ${getGraphClassInfo(types[0]).classId}: holds ${info.classId}.`);
  }

  if (plain) throw new TypeError("Graph edge has no declared type for a plain object.");
  return getGraphClassInfo(prototype.constructor);
}

/**
 * The row a name finds: the class's own, else the nearest along its exposure chain; undefined for no member.
 * Modelled on: IRootReaderBase::FindEntry (blue/src/IRootReader.cpp:304-320), without its PERSIST test.
 *
 * A scan of the rows, as Carbon's is. A map by name was measured against it and bought nothing: the value operations read the per-operation tables.
 *
 * @param {ClassInfo} info The class.
 * @param {string} name A member name.
 * @returns {VarEntry|undefined} The row.
 */
export function findGraphMember(info, name)
{
  const { members } = info.compiled;

  for (let i = 0; i < members.length; i++)
  {
    if (members[i].name === name) return members[i];
  }

  return undefined;
}

/**
 * Reads a member's storage: its slot in the holder BLUEMAPMEMBEROFFSET gives (blueUtil.js).
 * @param {object} object The storage owner.
 * @param {VarEntry} member The declared row.
 * @returns {*} The stored value.
 */
export function readGraphMember(object, member)
{
  return beMapMemberOffset(object, member)[member.slot];
}
