// Public surface of the WebGPU abstraction-layer backend.
//
// CjsWebgpuDevice owns the GPUDevice, its lifetime and loss. Live Trinity rendering goes through
// CjsWebgpuRenderContextAL in the private internal.js.

export { CjsWebgpuDevice } from "./CjsWebgpuDevice.js";
export {
  WebgpuVertexFormat,
  WebgpuVertexBufferLayout
} from "./core/vertexFormat.js";
export * from "./Tr2ReadbackALWebgpu.js";
