// Source: trinity/trinityal/include/Tr2RenderContextAL.h:5
// Source: trinity/trinityal/stub/Tr2RenderContextStub.h:52
// Source: trinity/trinityal/dx11/Tr2RenderContextDx11.h:59
// Source: trinity/trinityal/dx12/Tr2RenderContextDx12.h:49
// Source: trinity/trinityal/metal/Tr2RenderContextMetal.h:53
//
// Carbon has one `Tr2RenderContextAL` per backend, chosen at compile time by
// `TRINITY_AL_PLATFORM_INCLUDE( Tr2RenderContext )`. We ship every backend at
// once under its own class name, so this record is the name they share: each
// backend lists it in its define's `inherit`, and a member that holds "a
// backend" (Tr2RenderContext's `_al`) declares this type.
import { meta } from "#schema";
import { CcpStaticStatisticsEntry } from "../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../global/consts/ccpStatistics.js";

// Tr2RenderContextDx11.cpp:22-24 (and each backend's): the draws a frame makes. Each Carbon backend declares them in
// its own file, as only one is built; ours are all built, so they are declared once, here, for every backend.
export const g_ccpStatistics_primitiveCount = new CcpStaticStatisticsEntry("Trinity/AL/primitiveCount", true, CcpStatisticsType_t.CST_COUNTER_HIGH, "Primitive count in DrawPrimitive calls.");
export const g_ccpStatistics_vertexCount = new CcpStaticStatisticsEntry("Trinity/AL/vertexCount", true, CcpStatisticsType_t.CST_COUNTER_HIGH, "Vertex count in DrawPrimitive calls.");
export const g_ccpStatistics_sceneDrawcallCount = new CcpStaticStatisticsEntry("Trinity/AL/sceneDrawcallCount", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of DrawPrimitive calls.");

// Tr2PrimaryRenderContextDx11.cpp:32 (and dx12's :33, Metal's MetalWorkQueue.mm:22): the GPU time of a frame, set at
// Present from the primary context's frame timer.
export const g_ccpStatistics_gpuFrameTime = new CcpStaticStatisticsEntry("Trinity/AL/GpuFrameTime", false, CcpStatisticsType_t.CST_TIME, "Time spent on GPU processing a frame");

/**
 * The type every abstraction-layer backend context answers as: Carbon's
 * platform `Tr2RenderContextAL`, by name only. It has no body; each backend
 * class carries its own port.
 *
 * Modelled on: Tr2RenderContextAL (trinity/trinityal/stub/Tr2RenderContextStub.h:52)
 */
export class Tr2RenderContextAL
{
}

meta.define("Tr2RenderContextAL")(Tr2RenderContextAL);
