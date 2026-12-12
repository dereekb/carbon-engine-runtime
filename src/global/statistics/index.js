// Core's statistics (core/include/CcpStatistics.h): the registry and its entries, below Blue so any module can declare
// an entry, as Carbon's modules do with CCP_STATS_DECLARE.
export { CcpStatistics } from "./CcpStatistics.js";
export { CcpStaticStatisticsEntry } from "./CcpStaticStatisticsEntry.js";
export { CcpDerivedStatisticsEntry } from "./CcpDerivedStatisticsEntry.js";
export { CcpMeanStatisticsEntry } from "./CcpMeanStatisticsEntry.js";
export { CcpStdDevStatisticsEntry } from "./CcpStdDevStatisticsEntry.js";
export { CcpStatisticsStopwatch } from "./CcpStatisticsStopwatch.js";
// Core's telemetry (core/include/CcpTelemetry.h), as the browser's User Timing.
export { CcpTelemetry } from "./CcpTelemetry.js";
export { CcpTelemetryConfig } from "./CcpTelemetryConfig.js";
export { TelemetryZone } from "./TelemetryZone.js";
export { TrinityTelemetryCategory } from "./trinityTelemetryCategory.js";
