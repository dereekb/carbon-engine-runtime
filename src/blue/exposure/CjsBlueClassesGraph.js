import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { GraphUpdater } from "./GraphUpdater.js";

/**
 * Ours: the values doors of the graph root, `blue.classes.graph`. Each takes its call to a fresh GraphUpdater and
 * does nothing else: `BlueClasses` keeps Carbon's own methods and meanings (its `Copy` makes a new object), and these
 * hold our names (graph-methods-review.md § 7).
 *
 * The routing by `options.target` (values, JSON, Red, Black; § 5 rule 1) is not built: every door reads and writes
 * values.
 */
export class CjsBlueClassesGraph
{

  /**
   * An object's values.
   *
   * @param {object} source The object.
   * @param {{mask?: number, skipDefaults?: boolean, skipGUIDs?: boolean}} [options={}] See `GraphUpdater.GetValues`.
   * @returns {object} The values.
   */
  GetValues(source, options = {})
  {
    return new GraphUpdater().GetValues(source, options);
  }

  /**
   * Values taken into an object, whole or partial.
   *
   * @param {object} target The object.
   * @param {object} values Its values.
   * @param {{mask?: number, dryRun?: boolean, skipCommit?: boolean, skipInitialize?: boolean}} [options={}] See
   *   `GraphUpdater.Update`.
   * @returns {Map<object, string[]>|false} Each object changed to the keys of its changed members, or false.
   */
  SetValues(target, values, options = {})
  {
    return new GraphUpdater().Update(target, values, options);
  }

  /**
   * A new object of a class, from values. The root's `_type` may be left out; given, it is that class
   * (graph-methods-review.md § 5 rule 3).
   *
   * @param {Function} clazz The class made.
   * @param {object} values Its values.
   * @param {{mask?: number, skipCommit?: boolean, skipInitialize?: boolean}} [options={}] See `GraphUpdater.FromValues`.
   * @returns {object} The new object.
   * @throws {TypeError} When the values name another class.
   */
  From(clazz, values, options = {})
  {
    const classId = ClassInfo.exposeToBlue(clazz).classId;
    if (!Object.hasOwn(values, "_type")) return new GraphUpdater().FromValues({ _type: classId, ...values }, options);

    if (values._type !== classId) throw new TypeError(`From: values of ${values._type} cannot make a ${classId}`);
    return new GraphUpdater().FromValues(values, options);
  }

  /**
   * A new object copied from a live one of a class, keeping its topology.
   *
   * @param {Function} clazz The class copied.
   * @param {object} source An object of exactly that class.
   * @param {{mask?: number, skipCommit?: boolean}} [options={}] See `GraphUpdater.CopyTo`.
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
   * @param {{mask?: number, skipCommit?: boolean}} [options={}] See `GraphUpdater.CopyTo`.
   * @returns {?object} The destination, or null when the copy failed.
   * @throws {TypeError} When the classes differ, as `GraphUpdater.CopyTo` refuses it.
   */
  Copy(dest, source, options = {})
  {
    return new GraphUpdater().CopyTo(source, dest, options);
  }

}
