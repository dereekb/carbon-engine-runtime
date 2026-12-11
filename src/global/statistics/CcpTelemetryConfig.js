// Source: core/include/CcpTelemetry.h:54-60

/**
 * The configuration of a telemetry capture: its name and how long it runs.
 *
 * Carbon: CcpTelemetryConfig (core/include/CcpTelemetry.h:54-60)
 *
 * @adapted the duration is milliseconds, where Carbon's is a `std::chrono::milliseconds`; memory and lock tracking are
 *   kept, but nothing in the browser records allocations or locks.
 */
export class CcpTelemetryConfig
{
  /** @type {string} applicationName: the name shown for the capture. */
  applicationName = "";

  /** @type {number} captureDuration: milliseconds the capture runs once started; 0 until stopped. */
  captureDuration = 0;

  /** @type {boolean} trackMemoryAllocations. */
  trackMemoryAllocations = false;

  /** @type {boolean} trackLocks. */
  trackLocks = false;
}
