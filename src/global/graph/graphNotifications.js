import { EDITFLAGS } from "../consts/blue.js";
import { ClassInfo } from "../blueexposure/ClassInfo.js";
import { findGraphMember, getGraphObjectInfo } from "./graphClassInfo.js";

/** Reused empty declaration list for actual object-class admission. */
const noTypes = [];

/**
 * Tells an object about its own members; it never reaches children. Calls OnModified once per
 * NOTIFY member, in member-table order: every one when names is null, otherwise those named.
 * A named member without NOTIFY is skipped. An unknown name throws unless
 * options.skipValidation, which SetValues passes for names it has already checked.
 *
 * Our helper over Carbon's per-member INotify, for SetValues and for direct writes. It keeps no baseline and compares nothing. Options are opt-outs (skip...). Engine code never calls it.
 *
 * @param {object} object The object whose members changed.
 * @param {string|string[]|null} [names=null] One member, several, or null for all.
 * @param {{skipValidation?: boolean}} [options={}] Opt-outs.
 * @returns {void}
 */
export function commitGraphValues(object, names = null, options = {})
{
  const info = getGraphObjectInfo(object, noTypes);
  const list = typeof names === "string" ? [ names ] : names;

  if (list !== null && !options.skipValidation)
  {
    for (let i = 0; i < list.length; i++)
    {
      if (!findGraphMember(info, list[i])) throw new TypeError(`Unknown graph member: ${info.classId}.${list[i]}`);
    }
  }

  notifyGraphMembers(object, info, list);
}

/**
 * Fires OnModified in member-table order for the NOTIFY members among names (every NOTIFY
 * member when names is null). Names that are not members are skipped; commitValues validates them first.
 * One scan of the rows per row told: a class has few NOTIFY rows.
 *
 * Carbon's per-member INotify, found as DictReader finds it: a cast to the INotify base (BlueCastPtr, DictReader.cpp:164). A class that maps INotify has that base too, as MAP_INTERFACE needs its offset.
 * @param {object} object The object to notify.
 * @param {ClassInfo} info Its compiled class record.
 * @param {string[]|null} names Selected members, or null for all.
 * @returns {void}
 */
export function notifyGraphMembers(object, info, names)
{
  const INotify = ClassInfo._byName.get("INotify")?.ctor;
  const notify = info.compiled.interfaces.has("INotify") || (INotify !== undefined && info.compiled.bases.includes(INotify));
  if (!notify) return;

  const { members } = info.compiled;

  for (let i = 0; i < members.length; i++)
  {
    const member = members[i];
    if ((member.editFlags & EDITFLAGS.NOTIFY) === 0) continue;
    if (names !== null && names.indexOf(member.name) === -1) continue;
    // A name's first row answers for it, as lookups do: a second row of the name (an attribute beside a property)
    // tells nothing.
    if (findGraphMember(info, member.name) === member) object.OnModified(member.name);
  }
}
