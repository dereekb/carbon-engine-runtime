// Source: blue/include/BlueStatistics.h:61-73
// Source: blue/src/BlueStatistics_Blue.cpp:99-137
import { exposure as be } from "#be";
import { type } from "#schema";
import { IRoot } from "../exposure/IRoot.js";

/**
 * The configuration of a telemetry capture, for `blue.statistics.StartTelemetryFromConfig`.
 *
 * Carbon: BlueStatisticsTelemetryConfig (blue/include/BlueStatistics.h:61-73)
 */
@be.define({
  name: "BlueStatisticsTelemetryConfig",
  // BlueStatistics.h:62: the C++ base list.
  inherit: [ IRoot ],
  // BlueStatistics_Blue.cpp:103-137, in Carbon's order.
  members: [
    [ be.ATTR, "applicationName", be.READWRITE ],
    [ be.ATTR, "captureDuration", be.READWRITE, "captureDurationSec" ],
    [ be.ATTR, "trackMemory", be.READWRITE, "trackMemoryAllocations" ],
    [ be.ATTR, "trackLocks", be.READWRITE ]
  ]
})
export class BlueStatisticsTelemetryConfig extends IRoot
{
  /** m_applicationName (h:67): the name the capture goes under. */
  @type.string
  applicationName = "";

  /** m_captureDurationSec (h:68): how long the capture runs, in seconds; 0 until stopped. */
  @type.float32
  captureDurationSec = 0;

  /** m_trackMemoryAllocations (h:69): whether allocations are recorded; nothing in the browser records them. */
  @type.boolean
  trackMemoryAllocations = false;

  /** m_trackLocks (h:70): whether lock contention is recorded; nothing in the browser records it. */
  @type.boolean
  trackLocks = false;
}
