import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { GraphUpdater } from "./GraphUpdater.js";

/**
 * The options of the values doors. `target` picks the form (`CjsBlueClassesGraph.Target`, values by default); the
 * rest are GraphUpdater's.
 *
 * @typedef {object} CjsBlueClassesGraphOptions
 * @property {string} [target] `CjsBlueClassesGraph.Target`: "values", or "json" for JSON-safe values; "red" and
 *   "black" are not built and throw.
 * @property {number} [mask] The rows walked (`ClassInfo.RowMask` bits).
 * @property {boolean} [skipDefaults] Values out: members at their default left out.
 * @property {boolean} [skipGUIDs] Values out: `_guid` left out.
 * @property {boolean} [dryRun] Values in: nothing written, the change record only.
 * @property {boolean} [skipCommit] Values in: stored without telling the object.
 * @property {boolean} [skipInitialize] Objects made are not initialized.
 */

/**
 * Ours: the values doors of the graph root, `blue.classes.graph`. Each takes its call to a fresh GraphUpdater and
 * does nothing else. `BlueClasses` keeps Carbon's own methods and meanings (its `Copy` makes a new object); these
 * hold our names (graph-methods-review.md § 7).
 *
 * `Target.JSON` is values GraphUpdater writes and reads with each row's JSON conversion (non-finite floats as
 * text), ready for `JSON.stringify`; the caller stringifies and parses.
 */
export class CjsBlueClassesGraph
{

  /** The forms a door reads or writes. */
  static Target = {
    VALUES: "values",
    JSON: "json",
    RED: "red",
    BLACK: "black"
  };

  /**
   * An object's values.
   *
   * @param {object} source The object.
   * @param {CjsBlueClassesGraphOptions} [options={}] The form, and GraphUpdater's options.
   * @returns {object} The values.
   * @throws {TypeError} For a target that is not built.
   */
  GetValues(source, options = {})
  {
    switch (options.target ?? CjsBlueClassesGraph.Target.VALUES)
    {
      case CjsBlueClassesGraph.Target.VALUES:
      case CjsBlueClassesGraph.Target.JSON:
        return new GraphUpdater().GetValues(source, options);

      default:
        throw new TypeError(`GetValues: no ${options.target} target`);
    }
  }

  /**
   * Values taken into an object, whole or partial.
   *
   * @param {object} target The object.
   * @param {object} values Its values.
   * @param {CjsBlueClassesGraphOptions} [options={}] The form, and GraphUpdater's options.
   * @returns {Map<object, string[]>|false} Each object changed to the keys of its changed members, or false.
   * @throws {TypeError} For a target that is not built.
   */
  SetValues(target, values, options = {})
  {
    switch (options.target ?? CjsBlueClassesGraph.Target.VALUES)
    {
      case CjsBlueClassesGraph.Target.VALUES:
      case CjsBlueClassesGraph.Target.JSON:
        return new GraphUpdater().Update(target, values, options);

      default:
        throw new TypeError(`SetValues: no ${options.target} target`);
    }
  }

  /**
   * A new object of a class, from values. The root's `_type` may be left out; given, it is that class
   * (graph-methods-review.md § 5 rule 3).
   *
   * @param {Function} clazz The class made.
   * @param {object} values Its values.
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
      case CjsBlueClassesGraph.Target.JSON:
        if (!Object.hasOwn(values, "_type")) return new GraphUpdater().FromValues({ _type: classId, ...values }, options);
        if (values._type !== classId) throw new TypeError(`From: values of ${values._type} cannot make a ${classId}`);
        return new GraphUpdater().FromValues(values, options);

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

}
