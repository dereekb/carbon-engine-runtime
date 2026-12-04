// Source: trinity/trinity/TriSettingsRegistrar.h
//   trinity/trinity/Tr2Renderer.cpp:1398-1402 (GetSettings)
import { TriSettingNames } from "../../global/consts/trinity.js";
import { initializeSettings, registerSetting } from "../../global/blueexposure/meta.js";
import { CjsSettings } from "./CjsSettings.js";

/**
 * Carbon's `TRI_REGISTER_SETTING( name, value )` is a file-scope
 * `static TriSettingsRegistrar` that registers a global with the renderer's
 * settings.
 *
 * Here a class static is marked with `@be.setting({ ... })` (a Carbon name) or
 * `@meta.setting({ ... })` (ours) instead. Registration delivers each marked
 * static to the shared value owner. Constructing a registrar is left for a value that has no
 * decorator: a module variable reached through accessors, or a static on a
 * resource class.
 *
 * The registry itself is `Tr2Renderer::GetSettings()`'s function-local static.
 * It is held here, and `Tr2Renderer.getSettings()` returns it, so that
 * low-level classes such as TriFrustum can register without importing the
 * renderer and everything it imports.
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

    // Carbon registers straight into Tr2Renderer::GetSettings() (TriSettingsRegistrar.h:22).
    TriSettingsRegistrar.getSettings();
  }

  /**
   * The renderer's settings, created on first use as Carbon's function-local static is.
   *
   * @adapted Connects module metadata once; subsequent registrations deliver directly to this same owner.
   * @returns {CjsSettings} The registry.
   */
  static getSettings()
  {
    if (TriSettingsRegistrar._settings === null)
    {
      TriSettingsRegistrar._settings = new CjsSettings();
      initializeSettings(TriSettingsRegistrar._settings);
    }
    return TriSettingsRegistrar._settings;
  }

  static _settings = null;
}
