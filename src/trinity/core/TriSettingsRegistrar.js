// Source: trinity/trinity/TriSettingsRegistrar.h
import { TriSettingNames } from "../../global/consts/trinity.js";
import { registerSetting } from "../../global/blueexposure/meta.js";

/**
 * Carbon's `TRI_REGISTER_SETTING( name, value )` is a file-scope
 * `static TriSettingsRegistrar` that registers a global with the renderer's
 * settings.
 *
 * Here a class static is marked with `@be.setting({ ... })` (a Carbon name) or
 * `@meta.setting({ ... })` (ours) instead, and registration delivers each
 * marked static to Blue's settings (`blue.settings`). Constructing a
 * registrar registers a value with no decorator.
 */
export class TriSettingsRegistrar
{
  /**
   * Carbon TriSettingsRegistrar( name, T* value ) (TriSettingsRegistrar.h:19-23).
   *
   * @adapted A JavaScript value has no address, so the owner and key stand for
   *   `value`, and the name sits in the decorators' bag; whether it is Carbon's
   *   comes from Carbon's name list.
   * @param {object|Function} owner The object holding the value.
   * @param {string} key The owner's property holding the value.
   * @param {import("../../global/blueexposure/meta.js").SettingBag} bag The setting's description.
   * @throws {TypeError} For a malformed bag (`registerSetting`).
   */
  constructor(owner, key, bag)
  {
    registerSetting(owner, key, bag, TriSettingNames.includes(bag.name));
  }
}
