/**
 * The resource API: shader formats, plain reflection, the format probe and base. Geometry, texture and
 * light-profile resources are Trinity's (`@carbonenginejs/runtime/trinity/resources`). Import individual
 * formats through their subpaths. Resource management and lifecycle are Blue's (`@carbonenginejs/runtime/blue`).
 */
export * from "./shader/index.js";
export * from "./format/CjsResourceProbe.js";
export * from "./format/CjsFormat.js";
