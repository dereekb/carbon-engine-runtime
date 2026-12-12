// Source: trinity/trinity/trinity.cpp:78-85, declared for TRINITY_STATS_ZONE in trinity/trinity/StdAfx.h:157-158
//
// Trinity's telemetry category, with the statistics so each module that uses Carbon's TRINITY_STATS_ZONE names it
// without importing Trinity: SOF sits inside trinity in Carbon and uses that macro, and layers.json keeps sof from
// importing trinity. It also keeps the zone sites clear of CjsTrinity.js and the device classes.

import { CcpTelemetry } from "./CcpTelemetry.js";
import { CcpColor } from "../consts/ccpColor.js";

/** @type {?import("./CcpTelemetry.js").CcpTelemetryCategory} The category, once registered. */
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
