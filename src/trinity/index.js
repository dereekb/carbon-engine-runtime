// @carbonenginejs/runtime/trinity
/**
 * The Trinity and Eve object graph with its CPU-side behaviour. This root entry
 * aggregates every family; the focused subpaths (`/trinity/eve`,
 * `/trinity/core`, `/trinity/shader`, ...) let a consumer import one.
 *
 * Importing any of them creates no graphics device or backend context:
 * `trinity.device` (Carbon's `gTriDev`) is null until the library starts Trinity
 * (`trinity.Initialize()`) and hands it the device for the backend it chose
 * (`trinity.SetDevice`).
 *
 * This entry also hands TriDevice the classes it cannot import
 * (`TriDevice.registerClasses`), here and nowhere else. Trinity loads before anything
 * else: the package root, `/trinity`, `/core` and `/wrap` load this entry; a consumer
 * of a focused subpath loads `/trinity` first, as device-resource preparation and the
 * device's own methods need the classes it hands over.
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
// Each enum registers with Blue in the file that defines it; these are the ones Trinity's classes use.
import "#consts/graphics";
import "#consts/trinity";
import "#consts/render-context";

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
  Tr2Renderer,
  Tr2GpuProfiler
} from "./core/index.js";
import { TriGeometryRes } from "./resources/index.js";

// Ours (TriDevice.registerClasses): C++ links every class, so Carbon's TriDevice includes them; an ES module that imported
// them would import its own device resources in a cycle. ESM runs this body after every import above has evaluated.
TriDevice.registerClasses({
  Tr2GpuResourcePool,
  TriGeometryRes,
  Tr2RenderContext,
  Tr2RenderContext_GetMainThreadRenderContext,
  Tr2Renderer,
  Tr2GpuProfiler
});
