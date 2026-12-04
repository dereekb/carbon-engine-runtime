import { after, beforeEach, afterEach } from "node:test";
import { CjsLibrary } from "../../npm/dist/core/index.js";
import { blue, BlueOS, BluePaths } from "../../npm/dist/blue/index.js";
import { BeCallbackMan } from "../../npm/dist/blue/services/BlueCallbackMan.js";

// Node has no host frame loop. Pump the same background callback queue while
// these resource tests await loads; real worker tests retain their worker path.
const pump = setInterval(() =>
{
  if (!BeCallbackMan.IsRunningOwnThreads()) BeCallbackMan.Update();
}, 5);
after(() => clearInterval(pump));

/** Configure a borrowed test manager through the public application startup. */
export async function configureResourceManager(resMan, configuration = {})
{
  const library = new CjsLibrary(configuration);
  try
  {
    // Tests select their isolated references; production Library never replaces core services.
    blue.resMan = resMan;
    blue.paths = new BluePaths();
    blue.os = new BlueOS();
    await library.Initialize({ sof: null });
  }
  finally
  {
    await library.Shutdown();
  }
  return resMan;
}

let previousServices;
beforeEach(() =>
{
  previousServices = Object.fromEntries([ "resMan", "paths", "os", "sof", "characterLibrary", "audio" ]
    .map(name => [ name, blue[name] ]));
});
afterEach(() => {
  try { if (blue.resMan !== previousServices.resMan) blue.resMan.Clear(); }
  finally { Object.assign(blue, previousServices); }
});
