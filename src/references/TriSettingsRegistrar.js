// Carbon's TriSettingsRegistrar, ported line for line as a reference. The library never imports this file; our
// settings register through `be.setting` / `meta.setting` and meta's `registerSetting` (scripts/lib/unshipped-source.js).
//
// Carbon: TriSettingsRegistrar (trinity/trinity/TriSettingsRegistrar.h:16-24). TRI_REGISTER_SETTING( name_, value_ )
// (:13-14) is a file-scope `static TriSettingsRegistrar value_##Registration( name_, &value_ )`.

/**
 * Carbon: TriSettingsRegistrar (trinity/trinity/TriSettingsRegistrar.h:16-24): registers a value with the renderer's
 * settings when it is constructed.
 */
export class TriSettingsRegistrar
{
  /**
   * Carbon: TriSettingsRegistrar( const char* name, T* value ) (TriSettingsRegistrar.h:19-23):
   * `Tr2Renderer::GetSettings().RegisterSetting( name, value );`.
   *
   * A JavaScript value has no address, so the owner and key stand for `value`, as TriSettings.RegisterSetting takes
   * them. The renderer's settings, `Tr2Renderer::GetSettings()`, are given, since a reference imports nothing of the
   * library.
   *
   * @param {{ RegisterSetting: function(string, object, string): * }} settings The renderer's settings, a TriSettings.
   * @param {string} name The setting's name.
   * @param {object} owner The object holding the value.
   * @param {string} key The owner's property holding the value.
   */
  constructor(settings, name, owner, key)
  {
    settings.RegisterSetting(name, owner, key);
  }
}
