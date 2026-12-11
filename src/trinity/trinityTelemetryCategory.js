// Source: trinity/trinity/trinity.cpp:78-85
//
// A module beside CjsTrinity.js (trinity.cpp's port), so TriDevice and the other Trinity zone sites name Trinity's
// telemetry category without importing CjsTrinity.js, which keeps clear of the device classes
// (core/device/deviceResourceState.js).

import { CcpTelemetry } from "../global/statistics/CcpTelemetry.js";
import { CcpColor } from "../global/consts/ccpColor.js";

/** @type {?import("../global/statistics/CcpTelemetry.js").CcpTelemetryCategory} The category, once registered. */
let category = null;

/**
 * The category of Trinity's zones: "trinity", in powder blue, registered on first use.
 *
 * Carbon: TrinityTelemetryCategory (trinity/trinity/trinity.cpp:80-85)
 *
 * @returns {import("../global/statistics/CcpTelemetry.js").CcpTelemetryCategory} The category.
 */
export function TrinityTelemetryCategory()
{
  return category ??= CcpTelemetry.ccpTelemetryCategoryRegister("trinity", CcpColor.PowderBlue)[0];
}
