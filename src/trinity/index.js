// @carbonenginejs/runtime/trinity
/**
 * The Trinity and Eve object graph with its CPU-side behaviour. This root entry
 * aggregates every family; the focused subpaths (`/trinity/eve`,
 * `/trinity/core`, `/trinity/shader`, ...) let a consumer import one.
 *
 * Importing any of them creates no graphics device or backend context:
 * `trinity.device` (Carbon's `gTriDev`) is null until the host calls
 * `trinity.Initialize({ renderContextAL })` with the backend it chose.
 *
 * This entry also hands TriDevice the classes it cannot import
 * (`TriDevice.registerClasses`). Only the entries that load it supply TriDevice: the
 * package root, `/trinity`, `/core` and `/wrap`. The focused subpaths do not, so
 * device-resource preparation and the device's own methods need one of those
 * entries loaded first.
 *
 * ```js
 * import { EveCamera } from "@carbonenginejs/runtime/trinity/eve";
 *
 * const camera = new EveCamera();
 * camera.translationFromParent = 100;
 * camera.Update(0, 16 / 9);
 * const view = camera.GetViewMatrix();
 * ```
 */
export * from "./controllers/index.js";
export * from "./curves/index.js";
export * from "./eve/index.js";
export * from "./particle/index.js";
export * from "./postProcess/index.js";
export * from "./sprite2d/index.js";
export * from "./renderJob/index.js";
export * from "./shader/index.js";
export * from "./utilities/index.js";
export * from "./core/index.js";
export * from "./ui/index.js";
export * from "./raytracing/index.js";
export * from "./generated/index.js";
export * from "./font/index.js";
export * from "./CjsTrinity.js";
export * from "./resources/index.js";

import {
  TriDevice,
  Tr2GpuResourcePool,
  Tr2RenderContext,
  Tr2RenderContext_GetMainThreadRenderContext,
  Tr2Renderer
} from "./core/index.js";
import { DestroyGlobalGpuResourcePool } from "./core/Tr2GpuResourcePool/Tr2GpuResourcePool.js";
import { TriGeometryRes } from "./resources/index.js";

// Ours (TriDevice.registerClasses): C++ links every class, so Carbon's TriDevice includes them; an ES module that imported
// them would import its own device resources in a cycle. ESM runs this body after every import above has evaluated.
TriDevice.registerClasses({
  Tr2GpuResourcePool,
  DestroyGlobalGpuResourcePool,
  TriGeometryRes,
  Tr2RenderContext,
  Tr2RenderContext_GetMainThreadRenderContext,
  Tr2Renderer
});
