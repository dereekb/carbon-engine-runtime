import { SettingCategory } from "../../global/blueexposure/meta.js";

/** The category keys `SetValues` reads a group of settings under. */
const CATEGORIES = new Set(Object.values(SettingCategory));

/**
 * Our record of a setting, as `GetSettingInfo` returns it: the global record without its owner.
 *
 * @typedef {object} CjsSettingInfo
 * @property {string} name The setting's name.
 * @property {string} key The owner's property holding the value.
 * @property {boolean} carbon Whether the name is one Carbon registers.
 * @property {string} category A `SettingCategory` value.
 * @property {string|null} backend A `SettingBackend` value, or null for every backend.
 * @property {boolean} user Whether a user may change it.
 * @property {string} applies A `SettingApplies` value.
 * @property {object|null} enum The registered enum its value comes from, or null.
 * @property {Array<*>|null} values The values it takes, or null: any, or any of its enum's.
 * @property {*} default The value it held when it registered.
 * @property {number} sequence Its place in the registration order across every owner.
 */

/**
 * The engine's settings, `blue.settings`: made with Blue, which hands it once to the setting registrations
 * (`initializeSettings`, global/blueexposure/meta.js), so every `be.setting` and `meta.setting` reaches it. Ours.
 *
 * Each entry names the object and property holding a setting's value, so writing a setting changes what the engine
 * reads, as Carbon's entry points at the engine's own global (TriSettings.h:62-76). Beside it, keyed by name, is what
 * a settings menu needs and Carbon records nowhere: category, backend, who may change it, when a change applies, its
 * choices and its default.
 *
 * Modelled on: TriSettings (trinity/trinity/TriSettings.h:9-77)
 */
export class CjsSettings
{
  static className = "CjsSettings";

  /** Each setting by name: its value's type, owner and key; the value is owner[key]. */
  _settings = new Map();

  /** Our record per setting name, without its owner (`CjsSettingInfo`). */
  _infos = new Map();

  /** Values supplied before their setting registers, keyed by name. */
  _heldValues = new Map();

  /**
   * g_eveReflectionMode, the "eveReflectionSetting" setting (EveSpaceScene.cpp:113-114): a ReflectionSetting, which
   * EntityComponents.shouldReflect (EveEntity.cpp:13-33) and the render driver's reflection quality (cpp:303-325) read.
   * Carbon's global sits in EveSpaceScene.cpp. It is here, on the settings themselves, to stop a module import cycle:
   * EveSpaceScene imports EntityComponents, so neither class can hold it for the other to read. EntityComponents
   * registers it, beside the ReflectionSetting enum it names.
   *
   * Quirk (EveSpaceScene.cpp:113; Carbon quirk, reproduced): Carbon starts it at EntityComponents::REFLECT_NEVER (3), a
   * ReflectionMode, which read as a ReflectionSetting is REFLECTION_SETTING_HIGH (3); it starts at 3 here.
   *
   * @type {number}
   */
  eveReflectionSetting = 3;

  /**
   * Registers a setting from its global record: the entry for its value, its type latched from the current value,
   * and our record beside it. A name registered again replaces both. A value supplied before registration is then
   * applied, the recorded default kept.
   *
   * @param {import("../../global/blueexposure/meta.js").SettingRecord} record The global record.
   * @returns {CjsSettings} This registry.
   * @throws {TypeError} For a value that is not a boolean, number or string, or a held value of another type.
   */
  RegisterSettingInfo(record)
  {
    const name = CjsSettings._GetKey(record.name);
    const valueType = typeof record.owner[record.key];
    if (valueType !== "boolean" && valueType !== "number" && valueType !== "string")
    {
      throw new TypeError(`Unsupported setting type for '${name}'`);
    }
    this._settings.set(name, { valueType, owner: record.owner, key: record.key });

    const { owner, ...info } = record;
    info.values = info.values === null ? null : [ ...info.values ];
    this._infos.set(name, info);
    if (this._heldValues.has(name))
    {
      this.SetValue(name, this._heldValues.get(name));
    }
    return this;
  }

  /**
   * The entry for a setting, or null when it is not registered.
   *
   * @param {string} name The setting's name.
   * @returns {{ valueType: string, owner: object, key: string }|null} The entry.
   * @throws {TypeError} When the name is not a string.
   */
  FindSetting(name)
  {
    return this._settings.get(CjsSettings._GetKey(name)) ?? null;
  }

  /**
   * A registered setting's current value.
   *
   * @param {string} name The setting's name.
   * @returns {boolean|number|string} The value.
   * @throws {RangeError} When the setting is not registered.
   * @throws {TypeError} When the name is not a string.
   */
  GetValue(name)
  {
    const setting = this._Require(name);
    return setting.owner[setting.key];
  }

  /**
   * Writes a registered setting through to the value it names, or holds the value until the setting registers.
   *
   * @param {string} name The setting's name.
   * @param {*} value The value, of the registered value's type.
   * @returns {void}
   * @throws {TypeError} For a name that is not a string, or a value of another type than the registered one.
   */
  SetValue(name, value)
  {
    const setting = this.FindSetting(name);
    if (setting === null)
    {
      this._heldValues.set(name, value);
      return;
    }
    if (typeof value !== setting.valueType)
    {
      throw new TypeError(`Setting '${name}' requires a ${setting.valueType} value`);
    }
    setting.owner[setting.key] = value;
    this._heldValues.delete(name);
  }

  /**
   * Writes settings in the shape `GetValues` gives: a category key holding `{ <name>: value }`, or a setting name
   * directly, since names are unique and a category only makes the JSON easier to read. Each value goes through
   * `SetValue`, so one for a setting not yet registered is held.
   *
   * @param {Object<string, *>} values Values by category or by name.
   * @returns {void}
   * @throws {TypeError} When a category key holds anything but an object of values, or a value is not of its
   *   setting's type.
   */
  SetValues(values)
  {
    for (const [ key, value ] of Object.entries(values))
    {
      if (!CATEGORIES.has(key))
      {
        this.SetValue(key, value);
        continue;
      }
      if (value === null || typeof value !== "object" || Array.isArray(value))
      {
        throw new TypeError(`Settings category '${key}' must hold { <name>: value }`);
      }
      for (const [ name, item ] of Object.entries(value)) this.SetValue(name, item);
    }
  }

  /**
   * Every setting's value, `{ <category>: { <name>: value } }` in name order, and each value held for a setting not
   * yet registered under its name, so a saved configuration goes straight back into `SetValues`. It gives what should
   * be set, not what an owner has applied.
   *
   * @returns {Object<string, *>} The values.
   */
  GetValues()
  {
    const values = {};
    for (const name of this.GetNames())
    {
      const { owner, key } = this._settings.get(name);
      (values[this._infos.get(name).category] ??= {})[name] = owner[key];
    }
    for (const [ name, value ] of this._heldValues) values[name] = value;
    return values;
  }

  /**
   * The registered names, in name order; a settings menu lists from here.
   *
   * @returns {string[]} The names.
   */
  GetNames()
  {
    return [ ...this._settings.keys() ].sort();
  }

  /**
   * Our record of a setting, a copy.
   *
   * @param {string} name The setting's name.
   * @returns {CjsSettingInfo} The record.
   * @throws {RangeError} When the setting is not registered.
   * @throws {TypeError} When the name is not a string.
   */
  GetSettingInfo(name)
  {
    const info = this._RequireInfo(name);
    return { ...info, values: info.values === null ? null : [ ...info.values ] };
  }

  /**
   * The value a setting held when it registered: its field's initial value.
   *
   * @param {string} name The setting's name.
   * @returns {boolean|number|string} The default.
   * @throws {RangeError} When the setting is not registered.
   * @throws {TypeError} When the name is not a string.
   */
  GetDefault(name)
  {
    return this._RequireInfo(name).default;
  }

  /**
   * The entry for a name, or a RangeError when it is not registered.
   *
   * @param {string} name The setting's name.
   * @returns {{ valueType: string, owner: object, key: string }} The entry.
   * @throws {RangeError} When the setting is not registered.
   * @throws {TypeError} When the name is not a string.
   */
  _Require(name)
  {
    const key = CjsSettings._GetKey(name);
    const setting = this._settings.get(key);
    if (!setting)
    {
      throw new RangeError(`Setting '${key}' is not registered`);
    }
    return setting;
  }

  /**
   * Our record for a name, or a RangeError when it is not registered, as `_Require`.
   *
   * @param {string} name The setting's name.
   * @returns {CjsSettingInfo} The held record, not a copy.
   * @throws {RangeError} When the setting is not registered.
   * @throws {TypeError} When the name is not a string.
   */
  _RequireInfo(name)
  {
    const key = CjsSettings._GetKey(name);
    const info = this._infos.get(key);
    if (!info)
    {
      throw new RangeError(`Setting '${key}' is not registered`);
    }
    return info;
  }

  /**
   * A setting's name as the table's key, checked to be a string.
   *
   * @param {string} name The setting's name.
   * @returns {string} The key.
   * @throws {TypeError} When the name is not a string.
   */
  static _GetKey(name)
  {
    if (typeof name !== "string")
    {
      throw new TypeError("Setting name must be a string");
    }
    return name;
  }
}
