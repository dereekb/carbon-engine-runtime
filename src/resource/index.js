/**
 * The resource API: shader formats, plain reflection, the format probe and base. Geometry, texture and
 * light-profile resources are Trinity's (`@carbonenginejs/runtime/trinity/resources`). Import individual
 * formats through their subpaths. Resource management and lifecycle are owned by Blue.
 */
export * from "./shader/index.js";
export * from "./format/CjsResourceProbe.js";
export * from "./format/CjsFormat.js";
// The manager core moved to Blue (blue/blue); re-exported for consumers of
// @carbonenginejs/runtime/resource.
export {
  CjsLoadingObject,
  BlueAsyncRes,

  ResourceHandlerMode,


  CjsFormatRoute,
  CjsFormatStore,
  MotherLode,
  getMotherLodeKey,
  CjsResManMainThreadLoader,
  CjsResManWorkerLoader,
  BlueResManQueue,
  BlueResMan
} from "#blue";
