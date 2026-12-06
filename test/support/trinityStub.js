// TEST HELPER, not a runtime API.
//
// Starts Trinity on the stub backend for a test that reads the device (the
// renderer's animation time and frame counter read `trinity.device`, which is
// null until a host starts Trinity). The main render context already drives the
// headless AL stub, so this starts Trinity and hands it a device, as the library's
// start-up does. Once per process: a second call returns the device already in place.
import { trinity, TriDevice } from "../../npm/dist/trinity/index.js";

/**
 * Starts Trinity with a backend-less device, once.
 *
 * @returns {TriDevice} `trinity.device`.
 */
export function InitializeTrinityStub()
{
  if (!trinity.device) trinity.Initialize().SetDevice(new TriDevice());
  return trinity.device;
}
