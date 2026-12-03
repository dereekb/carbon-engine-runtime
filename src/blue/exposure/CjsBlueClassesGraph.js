import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { CjsByteWriter } from "../../resource/format/CjsByteWriter.js";
import { BlackReader } from "../formats/black/BlackReader.js";
import { BlackWriter } from "../formats/black/BlackWriter.js";
import { YamlReader } from "../formats/yaml/YamlReader.js";
import { YamlWriter } from "../formats/yaml/YamlWriter.js";
import { GraphUpdater } from "./GraphUpdater.js";

/**
 * The options of the values doors. `target` picks the form (`CjsBlueClassesGraph.Target`, values by default); the
 * rest are GraphUpdater's and apply to values. Red and Black take only `skipInitialize`.
 *
 * @typedef {object} CjsBlueClassesGraphOptions
 * @property {string} [target] `CjsBlueClassesGraph.Target`: values, JSON-safe values, Red or Black.
 * @property {number} [mask] The rows walked (`ClassInfo.RowMask` bits).
 * @property {boolean} [skipDefaults] Values out: members at their default left out.
 * @property {boolean} [skipGUIDs] Values out: `_guid` left out.
 * @property {boolean} [dryRun] Values in: nothing written, the change record only.
 * @property {boolean} [skipCommit] Values in: stored without telling the object.
 * @property {boolean} [skipInitialize] Objects made are not initialized.
 */

/**
 * Ours: the values doors of the graph root, `blue.classes.graph`. Each takes its call to a fresh GraphUpdater, or to
 * the Red or Black reader or writer `options.target` names, and does nothing else. `BlueClasses` keeps Carbon's own
 * methods and meanings (its `Copy` makes a new object); these hold our names (graph-methods-review.md § 7).
 *
 * `Target.VALUES_JSON` is values GraphUpdater writes and reads with each row's JSON conversion (non-finite floats as
 * text), ready for `JSON.stringify`; the caller stringifies and parses. Red and Black load through resMan's readers;
 * their targets here are for tests and special cases (§ 5 rule 1).
 */
export class CjsBlueClassesGraph
{

  /** The forms a door reads or writes. */
  static Target = {
    VALUES: "values",
    VALUES_JSON: "values_json",
    RED: "red",
    BLACK: "black"
  };

  /**
   * An object's values, or its Red text or Black bytes.
   *
   * @param {object} source The object.
   * @param {CjsBlueClassesGraphOptions} [options={}] The form, and GraphUpdater's options for values.
   * @returns {object|string|Uint8Array} The values, the Red text or the Black bytes.
   * @throws {TypeError} For a target that is not built.
   */
  GetValues(source, options = {})
  {
    switch (options.target ?? CjsBlueClassesGraph.Target.VALUES)
    {
      case CjsBlueClassesGraph.Target.VALUES:
      case CjsBlueClassesGraph.Target.VALUES_JSON:
        return new GraphUpdater().GetValues(source, options);

      case CjsBlueClassesGraph.Target.RED:
        return new YamlWriter().WriteObjectToString(source);

      case CjsBlueClassesGraph.Target.BLACK:
      {
        const out = new CjsByteWriter();
        new BlackWriter().WriteObjectToStream(source, { Write(bytes, size) { out.bytes(bytes); return size; } });
        return out.toBytes();
      }

      default:
        throw new TypeError(`GetValues: no ${options.target} target`);
    }
  }

  /**
   * Values taken into an object, whole or partial; or Red text or Black bytes, read into a new object that is not
   * initialized and copied whole into the target (Carbon's readers only create; its Copier fills an existing object).
   *
   * @param {object} target The object.
   * @param {object|string|Uint8Array} values Its values, Red text or Black bytes.
   * @param {CjsBlueClassesGraphOptions} [options={}] The form, and GraphUpdater's options.
   * @returns {Map<object, string[]>|false|?object} Values: each object changed to the keys of its changed members, or
   *   false. Red and Black: the target, or null when the copy failed.
   * @throws {TypeError} For a target that is not built, or a file of another class.
   */
  SetValues(target, values, options = {})
  {
    switch (options.target ?? CjsBlueClassesGraph.Target.VALUES)
    {
      case CjsBlueClassesGraph.Target.VALUES:
      case CjsBlueClassesGraph.Target.VALUES_JSON:
        return new GraphUpdater().Update(target, values, options);

      case CjsBlueClassesGraph.Target.RED:
      case CjsBlueClassesGraph.Target.BLACK:
        return new GraphUpdater().CopyTo(this._Read(values, options.target, false), target, options);

      default:
        throw new TypeError(`SetValues: no ${options.target} target`);
    }
  }

  /**
   * A new object of a class, from values, Red text or Black bytes. The root's `_type` may be left out of values;
   * given, or read, it is that class (graph-methods-review.md § 5 rule 3).
   *
   * @param {Function} clazz The class made.
   * @param {object|string|Uint8Array} values Its values, Red text or Black bytes.
   * @param {CjsBlueClassesGraphOptions} [options={}] The form, and GraphUpdater's options.
   * @returns {object} The new object.
   * @throws {TypeError} When the values name another class, or for a target that is not built.
   */
  From(clazz, values, options = {})
  {
    const classId = ClassInfo.exposeToBlue(clazz).classId;
    switch (options.target ?? CjsBlueClassesGraph.Target.VALUES)
    {
      case CjsBlueClassesGraph.Target.VALUES:
      case CjsBlueClassesGraph.Target.VALUES_JSON:
        if (!Object.hasOwn(values, "_type")) return new GraphUpdater().FromValues({ _type: classId, ...values }, options);
        if (values._type !== classId) throw new TypeError(`From: values of ${values._type} cannot make a ${classId}`);
        return new GraphUpdater().FromValues(values, options);

      case CjsBlueClassesGraph.Target.RED:
      case CjsBlueClassesGraph.Target.BLACK:
      {
        const read = this._Read(values, options.target, options.skipInitialize !== true);
        if (read.constructor !== clazz)
          throw new TypeError(`From: a ${ClassInfo.exposeToBlue(read.constructor).classId} cannot make a ${classId}`);
        return read;
      }

      default:
        throw new TypeError(`From: no ${options.target} target`);
    }
  }

  /**
   * A new object copied from a live one of a class, keeping its topology.
   *
   * @param {Function} clazz The class copied.
   * @param {object} source An object of exactly that class.
   * @param {CjsBlueClassesGraphOptions} [options={}] GraphUpdater's `mask` and `skipCommit`.
   * @returns {?object} The new object, or null when the copy failed.
   * @throws {TypeError} When the source is of another class.
   */
  Clone(clazz, source, options = {})
  {
    if (source.constructor !== clazz)
    {
      const name = ClassInfo.exposeToBlue(clazz).classId;
      throw new TypeError(`Clone: a ${ClassInfo.exposeToBlue(source.constructor).classId} is not a ${name}`);
    }

    return new GraphUpdater().CopyTo(source, null, options);
  }

  /**
   * A live object copied into another of its class.
   *
   * @param {object} dest The object copied into.
   * @param {object} source The object copied, of the destination's class.
   * @param {CjsBlueClassesGraphOptions} [options={}] GraphUpdater's `mask` and `skipCommit`.
   * @returns {?object} The destination, or null when the copy failed.
   * @throws {TypeError} When the classes differ, as `GraphUpdater.CopyTo` refuses it.
   */
  Copy(dest, source, options = {})
  {
    return new GraphUpdater().CopyTo(source, dest, options);
  }

  /**
   * Reads Red text or Black bytes into a new object with Carbon's readers, as resMan does.
   *
   * @param {string|Uint8Array} data The Red text or Black bytes.
   * @param {string} target `Target.RED` or `Target.BLACK`.
   * @param {boolean} initialize Whether the objects read are initialized.
   * @returns {object} The root object read.
   * @throws {Error} With the reader's message when the read fails.
   */
  _Read(data, target, initialize)
  {
    if (target === CjsBlueClassesGraph.Target.RED)
    {
      const reader = new YamlReader();
      reader.SetDoInitialize(initialize);
      return reader.CreateObjectFromString(data);
    }

    const reader = new BlackReader();
    reader.SetDoInitialize(initialize);
    if (!reader.ReadForCachingFromStream(data)) throw new Error(reader.GetErrorMessage() || "not a Black file");
    const root = reader.CreateObject(0);
    if (root === null) throw new Error(reader.GetErrorMessage() || "Black root object is null");
    return root;
  }

}
