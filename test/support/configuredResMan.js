import { after, beforeEach, afterEach } from "node:test";
import { cjs, DefaultConfiguration } from "../../npm/dist/core/index.js";
import { CopyConfiguration } from "../../npm/dist/core/configurationValues.js";
import { TriSettingsRegistrar } from "../../npm/dist/trinity/core/TriSettingsRegistrar.js";
import { blue, BlueOS, BluePaths } from "../../npm/dist/blue/index.js";
import { BeCallbackMan } from "../../npm/dist/blue/services/BlueCallbackMan.js";

// Node has no host frame loop. Pump the same background callback queue while
// these resource tests await loads; real worker tests retain their worker path.
const pump = setInterval(() =>
{
  if (!BeCallbackMan.IsRunningOwnThreads()) BeCallbackMan.Update();
}, 5);
after(() => clearInterval(pump));

/**
 * Configure a borrowed test manager with the library's registrations: its configuration step on the manager, Blue's
 * start and the character builders, without the backend, Trinity or audio that a library start brings. Test setup
 * only: a host starts the library once, with `cjs.Initialize`.
 */
export async function configureResourceManager(resMan, configuration = {})
{
  // Tests select their isolated references; production Library never replaces core services.
  blue.resMan = resMan;
  blue.paths = new BluePaths();
  blue.os = new BlueOS();
  blue.settings = TriSettingsRegistrar.getSettings();
  const requested = CopyConfiguration(DefaultConfiguration);
  for (const [section, entries] of Object.entries(CopyConfiguration(configuration)))
    requested[section] = { ...requested[section], ...entries };
  cjs._ApplyConfiguration(requested);
  await blue.Initialize({ sof: null });
  await cjs.character.Initialize();
  return resMan;
}

let previousServices;
beforeEach(() =>
{
  previousServices = Object.fromEntries([ "resMan", "paths", "os", "sof" ]
    .map(name => [ name, blue[name] ]));
});
afterEach(() => {
  try { if (blue.resMan !== previousServices.resMan) blue.resMan.Clear(); }
  finally { Object.assign(blue, previousServices); }
});
