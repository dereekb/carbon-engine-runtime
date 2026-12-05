import { meta } from "#schema";
import { VarEntry } from "../global/blueexposure/VarEntry.js";
import { EDITFLAGS, VARTYPE } from "../global/consts/blue.js";
import { ClassInfo } from "../global/blueexposure/ClassInfo.js";
import { GraphMemberFlags } from "../global/blueexposure/graphTraits.js";

/**
 * One synchronous receipt point for authored SOF edits, independent of UI and storage.
 * Ours: Carbon's INotify and IListNotify retain their native mutation duties;
 * this manager reports completed edits to one consumer.
 * It neither dispatches events nor applies DNA changes to scene objects.
 */
@meta.define("CjsSOFEditManager")
export class CjsSOFEditManager
{
  /** One direct receiver, or null when only mutation results are needed. */
  _receive = null;

  /** Creates an edit manager with an optional receipt callback. */
  constructor({ receive = null } = {})
  {
    if (receive !== null && typeof receive !== "function") throw new TypeError("SOF edit receiver must be a function.");
    this._receive = receive;
  }

  /**
   * Writes live authoring properties through their setters and stored fields through the object's SetValues.
   * The caller targets the actual edited object, not a nested graph patch.
   * @param {object} target Authored object.
   * @param {object} values Declared field names and replacement values.
   * @param {*} context Caller-owned record context, returned untouched.
   * @returns {boolean|Set<string>} SetValues' answer, whether anything changed, for stored-only edits; changed names
   *   for property or mixed edits.
   */
  SetValues(target, values, context = null)
  {
    const names = Object.keys(values);
    const fields = names.map(name => this._Field(target, name));
    for (const field of fields)
    {
      const name = field.name;
      if ((field.flags & EDITFLAGS.WRITE) === 0)
        throw new TypeError(`SOF field is not editable: ${name}`);
      // Structural editing has its own capability/ownership rules. A nested
      // values patch would hide which descendants changed from this receipt.
      if (field.edgeKind !== null || field.collection !== null || field.type === VARTYPE.RAWSTRUCT)
        throw new TypeError(`Use a structural edit for SOF field: ${name}`);
    }
    if (!fields.some(field => field.isProperty))
    {
      const patch = {};
      for (const field of fields) this._Patch(target, field, values[field.name], patch);
      return this.Apply(target, names, () => target.SetValues(patch), context, "set");
    }
    return this.Apply(target, names, () =>
    {
      const changed = new Set();
      for (const field of fields)
      {
        const before = this._Read(target, field), value = values[field.name];
        if (field.isProperty)
        {
          if (field.index === -1) target[field.key] = value;
          else target[field.key][field.index] = value;
        }
        else target.SetValues(this._Patch(target, field, value, {}));
        if (!this._Equal(before, this._Read(target, field))) changed.add(field.name);
      }
      return changed;
    }, context, "set");
  }

  /**
   * Runs an admitted operation and reports its actual direct field changes once.
   * Providers retain creation, ownership and list admission policy. No-op and
   * rejected operations report nothing; a partial mutation is reported even if
   * the operation then throws. This is not a rollback transaction.
   * @param {object} target Object whose declared fields are affected.
   * @param {string[]} names Direct field names; collection edits name the owner field.
   * @param {Function} mutate Synchronous operation, already admitted by its provider.
   * @param {*} context Caller-owned context.
   * @param {string} operation Descriptive operation such as add, delete or move.
   * @returns {*} The operation's result.
   */
  Apply(target, names, mutate, context = null, operation = "set")
  {
    const fields = [...new Set(names)].map(name => this._Field(target, name));
    const before = fields.map(field => this._Read(target, field));
    let result, failure = null;
    try { result = mutate(); }
    catch (error) { failure = error; }
    const changes = [];
    fields.forEach((field, index) =>
    {
      const after = this._Read(target, field), previous = before[index];
      if (!this._Equal(previous, after)) changes.push({ name: field.name, kind: field.collection === "set" ? "set" : VarEntry.typeNameOf(field), before: previous, after });
    });
    if (changes.length && this._receive)
    {
      try { this._receive({ target, context, operation, changes }); }
      catch (error)
      {
        if (failure) throw new AggregateError([failure, error], "SOF edit and its receiver both failed.");
        throw error;
      }
    }
    if (failure) throw failure;
    return result;
  }

  /** Reports a newly admitted root without inventing field changes. */
  Added(target, context = null)
  {
    if (this._receive) this._receive({ target, context, operation: "addRoot", changes: [] });
  }

  /**
   * The row an edit names: the live authoring property (a property row along the exposure chain, persisted or not)
   * before a same-name stored row, then a stored row by exposed name, then by its storage key; renamed and indexed
   * rows included. A runtime-only row is not authored.
   *
   * @param {object} target The edited object.
   * @param {string} name The edit's name.
   * @returns {import("../global/blueexposure/VarEntry.js").VarEntry} The row.
   * @throws {TypeError} When the class has no such row.
   */
  _Field(target, name)
  {
    const info = ClassInfo.exposeToBlue(target.constructor);
    let field = null;
    for (let level = info; level !== null && field === null; level = level.parentClassInfo)
    {
      for (const row of level.memberTable) if (row.name === name && row.role === "property") { field = row; break; }
    }
    const members = info.compiled.members;
    for (let i = 0; i < members.length && field === null; i++) if (members[i].name === name) field = members[i];
    for (let i = 0; i < members.length && field === null; i++) if (members[i].key === name && members[i].index === -1) field = members[i];
    if (field === null || (field.flags & GraphMemberFlags.RUNTIMEONLY) !== 0) throw new TypeError(`Unknown authored SOF field: ${name}`);
    return field;
  }

  /**
   * Adds one stored field's value to a SetValues patch, which is keyed by JavaScript key: a row that names one
   * element of an array member gives the whole array, with that element replaced.
   *
   * @param {object} target The edited object.
   * @param {import("../global/blueexposure/VarEntry.js").VarEntry} field The field's row.
   * @param {*} value The field's new value.
   * @param {object} patch The patch written into.
   * @returns {object} The patch.
   */
  _Patch(target, field, value, patch)
  {
    if (field.index === -1) patch[field.key] = value;
    else (patch[field.key] ??= Array.from(target[field.key]))[field.index] = value;
    return patch;
  }

  /** Snapshots direct values; list items remain object identities, never cloned graphs. */
  _Read(target, field)
  {
    const stored = target[field.key];
    const value = field.index === -1 ? stored : stored[field.index];
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return Array.from(value);
    if (value instanceof Map) return new Map(value);
    if (value instanceof Set) return new Set(value);
    return value;
  }

  /** Compares scalar/vector values and collection membership/order. */
  _Equal(a, b)
  {
    if (Object.is(a, b)) return true;
    if (a instanceof Map && b instanceof Map)
    {
      if (a.size !== b.size) return false;
      const entries = [...b];
      return [...a].every(([key, value], index) => Object.is(key, entries[index][0]) && Object.is(value, entries[index][1]));
    }
    if (a instanceof Set && b instanceof Set) return this._Equal([...a], [...b]);
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
  }
}
