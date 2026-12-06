/**
 * The scenes Blue holds, in the order they were added: the roots the claims walk reads, and the list libraries and
 * UIs read. A scene adds itself when it is made and removes itself when it ends; Update drops any scene that ended
 * without removing itself. It knows nothing of scene classes and never ends a scene. Carbon keeps no scene list: its
 * reference count stands in for one. The list follows resMan.notify (CjsBlueResManNotify), whose links Add, Remove
 * and Update keep in the same way.
 *
 * Modelled on: BlueAsyncRes::AddNotifyTarget (blue/src/BlueAsyncRes.cpp:262-347)
 */
export class CjsBlueScenes
{
  /** Stable identity for this registry, which is not a graph object. */
  static className = "CjsBlueScenes";

  /** The scenes, in the order they were added. @type {object[]} */
  _scenes = [];

  /**
   * Adds a scene once, leaving one already added in its position.
   * @param {object} scene The scene.
   * @returns {void}
   */
  Add(scene)
  {
    if (this._scenes.indexOf(scene) === -1)
    {
      this._scenes.push(scene);
    }
  }

  /**
   * Removes a scene without ending it; a scene not in the list has no effect.
   * @param {object} scene The scene.
   * @returns {void}
   */
  Remove(scene)
  {
    const index = this._scenes.indexOf(scene);
    if (index !== -1)
    {
      this._scenes.splice(index, 1);
    }
  }

  /**
   * Drops every scene that has ended, keeping the order of the rest.
   * @returns {void}
   */
  Update()
  {
    const scenes = this._scenes;
    let kept = 0;
    for (let i = 0; i < scenes.length; i++)
    {
      if (!scenes[i].IsDestructed()) scenes[kept++] = scenes[i];
    }
    scenes.length = kept;
  }

  /**
   * Reads the current scenes in order without copying the array.
   * @returns {ArrayIterator<object>} Iterator over the scenes.
   */
  [Symbol.iterator]()
  {
    return this._scenes[Symbol.iterator]();
  }
}
