// Tr2RenderContext.js first: Tr2RenderContextBase's imports (the state manager, per-object data, the ring buffer)
// reach Tr2RenderContext_GetMainThreadRenderContext, so entering Base first would evaluate
// `class Tr2RenderContext extends Tr2RenderContextBase` before Base exists.
export * from "./Tr2RenderContext.js";
export * from "./Tr2RenderContextBase.js";
export * from "./Tr2VisibilityResults/index.js";
export * from "./CjsDirectTrinityStepExecutor.js";
export * from "./CjsTrinityStepExecutor.js";
// The stub render context is a BACKEND and lives with the other backends now,
// in src/trinityal/stub. Re-exported here only so existing consumers keep
// working; see the note in trinity/core/index.js.
export * from "../../../trinityal/stub/Tr2RenderContextALStub/index.js";
