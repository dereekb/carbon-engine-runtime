// Source: blue/src/BlueStatistics_Blue.cpp:653

/**
 * Raised when a telemetry category cannot be registered, or the active categories cannot be set: Carbon's
 * BLUE_DEFINE_EXCEPTION over BlueStdRuntimeError.
 *
 * Carbon: TelemetryCategoryError (blue/src/BlueStatistics_Blue.cpp:653)
 */
export class TelemetryCategoryError extends Error
{
  /** The error's name. */
  name = "TelemetryCategoryError";
}
