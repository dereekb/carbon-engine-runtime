/**
 * Holds registered scene roots in identity order for readers such as the claims walk.
 * It has no dependency on scene implementations and never ends a registered object.
 * Tick initialization and automatic removal on ending are not connected yet.
 *
 * Modelled on: BlueOS::RegisterForTicks/UnregisterForTicks (blue/src/BlueOS.cpp:324-346)
 */
export class CjsBlueScenes
{
  /** Stable identity for this registry, which is not a graph object. */
  static className = "CjsBlueScenes";

  /** Registered scene identities in insertion order. @type {object[]} */
  _scenes = [];

  /**
   * Registers a scene once, leaving an existing registration in its position.
   * @adapted BlueOS's callback/cookie identity pair becomes a single scene identity.
   * @param {object} scene The scene root.
   * @returns {void}
   */
  Register(scene)
  {
    if (this._scenes.indexOf(scene) === -1)
    {
      this._scenes.push(scene);
    }
  }

  /**
   * Removes a scene's registration without ending it; an absent scene has no effect.
   * @adapted BlueOS's callback/cookie identity pair becomes a single scene identity.
   * @param {object} scene The scene root.
   * @returns {void}
   */
  Unregister(scene)
  {
    const index = this._scenes.indexOf(scene);
    if (index !== -1)
    {
      this._scenes.splice(index, 1);
    }
  }

  /**
   * Reads the current registrations in insertion order without copying the array.
   * @adapted JavaScript iteration exposes registry membership without mutable array access.
   * @returns {ArrayIterator<object>} Iterator over registered scenes.
   */
  [Symbol.iterator]()
  {
    return this._scenes[Symbol.iterator]();
  }
}
