// The browser half of device startup: acquire WebGPU or WebGL2 on a canvas and
// hand its abstraction layer to CjsLibrary.AttachTrinity.
//
// Ours, with no Carbon counterpart: Carbon's host builds its device in client
// code (Python's `trinity.TriDevice()`), and the browser decides which graphics
// API a page may have. Lifted from Graphene's working viewport startup
// (graphene/src/features/viewport/runtime/demo/demo.js CreateWebgpuHost and
// webgl2/webgl2Host.js), without its diagnostics, so Tny and Graphene start the
// same way. Carbon has no browser backend selection; this is our extension.
import { Failed } from "../../trinityal/ALResult.js";
import { Tr2RenderContextALWebgl2 } from "../../trinityal/webgl2/Tr2RenderContextALWebgl2.js";
import { CjsWebgpuDevice } from "../../trinityal/webgpu/CjsWebgpuDevice.js";
import { CjsWebgpuRenderContextAL } from "../../trinityal/webgpu/CjsWebgpuRenderContextAL.js";
import { CjsWebgpuRenderTarget } from "../../trinityal/webgpu/core/CjsWebgpuRenderTarget.js";
import { CjsWebgpuFormat } from "../../resource/formats/webgpu/CjsWebgpuFormat.js";
import { CjsWebglFormat } from "../../resource/formats/webgl/CjsWebglFormat.js";
import { Tr2RenderTarget } from "../../trinity/core/device/Tr2RenderTarget.js";
import { Tr2StepExecuteRenderNode } from "../../trinity/renderJob/step/Tr2StepExecuteRenderNode.js";
import { Tr2VideoAdapter } from "./Tr2VideoAdapter.js";
import { Backend } from "../../global/blueexposure/meta.js";
import { Tr2RenderContextALStub } from "../../trinityal/stub/Tr2RenderContextALStub/Tr2RenderContextALStub.js";

export { CjsBackendPreference as CjsBrowserBackendPreference } from "./backendOptions.js";

/**
 * Dx11 effects lowered to GLSL with packed lights, within the texture units the
 * device reports for each stage. `LightProfileArray` stays its own sampler
 * array, the packager's default, and is dropped only where a stage would not
 * fit. `packedLightProfiles` stays off: it reads profiles from a region of the
 * packed light texture that the WebGL2 AL does not fill.
 *
 * @param {{vertex: number, pixel: number}} textureUnitBudget The device's
 *   MAX_VERTEX_TEXTURE_IMAGE_UNITS and MAX_TEXTURE_IMAGE_UNITS.
 * @returns {{buildEffect: Function}} The translator.
 */
function Webgl2Translator(textureUnitBudget)
{
  return {
    buildEffect(bytes, options)
    {
      return CjsWebglFormat.buildEffect(bytes, { ...options,
        localLights: "packed-texture", textureUnitBudget,
        emitterOptions: { lightPackedTexture: { dataTexelBase: 2097152 }, packedLightProfiles: false, depthRange: "forward", clipYFlip: true } });
    }
  };
}

/**
 * One acquired device backend on one canvas: its abstraction layer, the canvas
 * destination the scene driver draws into, and the effect policy that matches it.
 */
export class CjsBrowserBackend
{
  static className = "CjsBrowserBackend";

  /** The selected Backend constant, including GPU_FREE. */
  name = null;

  /** The abstraction layer to attach. */
  al = null;

  /** The canvas this backend draws to. */
  canvas = null;

  /** Whether block-compressed (BC) textures upload without decoding. */
  compressed = false;

  /** WebGPU: the device boundary. Null on WebGL2. */
  webgpu = null;

  /** The canvas destination: CjsWebgpuRenderTarget, or a Tr2RenderTarget over WebGL2's back buffer. */
  renderTarget = null;

  /** WebGL2: the step that runs the driver into the back buffer. Null on WebGPU. */
  _step = null;

  /** WebGL2: the translator, at this device's texture units. Null on WebGPU. */
  _webgl2Translator = null;

  /** Set by Destroy. */
  _destroyed = false;

  /** The owned WebGL context, released on failed creation and shutdown. */
  _gl = null;

  /**
   * Realizes exactly the selected backend; this boundary never probes or falls back.
   * @adapted Browser API acquisition consumes the library's prior decision.
   * @param {object} options Canvas, selected report and staged configuration.
   * @returns {Promise<CjsBrowserBackend>} One owned backend, including the live stub.
   */
  static async create({ canvas = null, report, alphaMode = "opaque" } = {})
  {
    const name = report.effective;
    const entry = report.candidates.find(candidate => candidate.name === name);
    if (name === Backend.GPU_FREE) return CjsBrowserBackend._createRaster(canvas, null, null);
    if (!canvas) throw new TypeError("A graphics backend requires a canvas.");
    if (name === Backend.WEBGPU)
    {
      const adapter = await globalThis.navigator.gpu.requestAdapter();
      if (!adapter) throw new Error("The selected WebGPU adapter is no longer available.");
      const actual = await Tr2VideoAdapter.FromGPUAdapter(adapter);
      const expected = entry.evidence.adapter;
      // Browsers can hide identity. Compare every exposed field and capability;
      // equality cannot establish a unique physical GPU where identity is withheld.
      if (actual.deviceIdentifier !== expected.deviceIdentifier || actual.description !== expected.description
          || actual.isFallbackAdapter !== expected.isFallbackAdapter
          || actual.features.length !== expected.features.length
          || actual.features.some((feature, index) => feature !== expected.features[index])
          || Object.keys(actual.limits).length !== Object.keys(expected.limits).length
          || Object.entries(expected.limits).some(([key, value]) => actual.limits[key] !== value))
        throw new Error("The fresh WebGPU adapter does not match the probe evidence.");
      const device = await adapter.requestDevice(entry.configuration.deviceDescriptor);
      return CjsBrowserBackend._createWebgpu(canvas, device, alphaMode);
    }
    if (name !== Backend.WEBGL2) throw new RangeError(`Unknown selected backend ${name}.`);
    const gl = canvas.getContext("webgl2", entry.evidence.contextAttributes);
    if (!gl) throw new Error("The selected WebGL2 context is no longer available.");
    try
    {
      for (const extension of entry.evidence.enabledExtensions)
        if (!gl.getExtension(extension)) throw new Error(`WebGL2 lost probed extension ${extension}.`);
      for (const [key, value] of Object.entries(entry.evidence.limits))
        if (gl.getParameter(gl[key]) !== value) throw new Error(`WebGL2 limit ${key} no longer matches the probe.`);
    }
    catch (error)
    {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      throw error;
    }
    return CjsBrowserBackend._createRaster(canvas, gl, entry.configuration.textureUnitBudget);
  }

  /** Composes WebGPU and unwinds partially acquired device/canvas resources on failure. */
  static _createWebgpu(canvas, device, alphaMode)
  {
    const backend = new CjsBrowserBackend();
    backend.name = Backend.WEBGPU;
    backend.canvas = canvas;
    try
    {
      backend.webgpu = new CjsWebgpuDevice({ device, shaderStage: globalThis.GPUShaderStage });
      const context = canvas.getContext("webgpu");
      if (!context) throw new Error("The canvas has no WebGPU context.");
      backend.compressed = device.features.has("texture-compression-bc");
      backend.renderTarget = new CjsWebgpuRenderTarget(backend.webgpu, {
        canvas, context, format: globalThis.navigator.gpu.getPreferredCanvasFormat(),
        depthFormat: "depth24plus", sampleCount: 1, alphaMode
      });
      backend.renderTarget.Configure({ width: canvas.width, height: canvas.height });
      backend.al = new CjsWebgpuRenderContextAL({ webgpu: backend.webgpu, renderTarget: backend.renderTarget });
      if (Failed(backend.al.CreateDevice())) throw new Error("WebGPU device creation failed");
      return backend;
    }
    catch (error)
    {
      try { backend.Destroy(); }
      finally { if (!backend.webgpu) device.destroy(); }
      throw error;
    }
  }

  /** Composes WebGL2 or Carbon's existing stub around its data-bearing back buffer. */
  static _createRaster(canvas, gl, textureUnitBudget)
  {
    const backend = new CjsBrowserBackend();
    backend.name = gl ? Backend.WEBGL2 : Backend.GPU_FREE;
    backend.canvas = canvas;
    backend._gl = gl;
    try
    {
      if (gl)
      {
        if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("Content HDR targets require EXT_color_buffer_float");
        backend.compressed = gl.getSupportedExtensions().includes("EXT_texture_compression_bptc");
        backend._webgl2Translator = Webgl2Translator(textureUnitBudget);
      }
      backend.al = gl ? new Tr2RenderContextALWebgl2({ gl }) : new Tr2RenderContextALStub();
      backend.renderTarget = new Tr2RenderTarget();
      backend._step = new Tr2StepExecuteRenderNode();
      backend._step.destinationTarget = backend.renderTarget;
      backend._step.clearTargetOnFailure = false;
      if (Failed(backend.al.CreateDevice({ mode: { width: canvas?.width ?? 1, height: canvas?.height ?? 1 } })))
        throw new Error(`${backend.name} device creation failed`);
      backend.renderTarget.Attach(backend.al.GetDefaultBackBuffer(), backend.al);
      return backend;
    }
    catch (error)
    {
      backend.Destroy();
      throw error;
    }
  }

  /**
   * The CjsLibrary `effects` configuration this backend draws: shipped dx11
   * containers translated for it as they load.
   *
   * @param {string} [shaderModel="depth"] The shader model `/effect/` paths resolve to.
   * @returns {object} The configuration's `effects` section.
   */
  GetEffectConfiguration(shaderModel = "depth")
  {
    if (this.name === Backend.GPU_FREE) return {};
    return this.name === "webgpu"
      ? { source: "dx11", target: "webgpu", translator: CjsWebgpuFormat, shaderModel }
      : { source: "dx11", target: "webgl", translator: this._webgl2Translator, shaderModel, permutations: "onDemand" };
  }

  /**
   * Resizes the canvas back buffer.
   *
   * @param {number} width Width in device pixels.
   * @param {number} height Height in device pixels.
   */
  Resize(width, height)
  {
    if (this.canvas)
    {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    if (this.name === "webgpu")
    {
      this.renderTarget.Configure({ width, height });
      return;
    }
    if (Failed(this.al.SetPresentParameters({ mode: { width, height } }))) throw new Error("WebGL2 resize failed");
    this.renderTarget.Attach(this.al.GetDefaultBackBuffer(), this.al);
  }

  /**
   * Draws a scene driver into the canvas. Runs inside the device's render job.
   *
   * @param {object} driver The scene render driver (EveSpaceSceneRenderDriver).
   * @param {bigint|number} realTime Blue real time.
   * @param {bigint|number} simTime Blue simulation time.
   * @param {object} renderContext The Trinity render context.
   */
  Render(driver, realTime, simTime, renderContext)
  {
    const backBuffer = this.name === "webgpu" ? this.renderTarget : this.al.GetDefaultBackBuffer();
    this.al.SetRenderTarget(0, backBuffer);
    // The canvas owns its depth attachment.
    this.al.SetDepthStencil(null);
    if (this.name === "webgpu") driver.Execute([ this.renderTarget ], null, realTime, simTime, null, renderContext);
    else
    {
      this._step.node = driver;
      this._step.Execute(realTime, simTime, renderContext);
    }
    this.al.SetRenderTarget(0, backBuffer);
    this.al.SetDepthStencil(null);
  }

  /** Releases the abstraction layer and, on WebGPU, the device and canvas configuration. */
  Destroy()
  {
    if (this._destroyed) return;
    this._destroyed = true;
    try
    {
      if (this.al) this.al.Destroy();
    }
    finally
    {
      try { if (this.renderTarget) this.renderTarget.Destruct(); }
      finally
      {
        if (this.webgpu) this.webgpu.Destruct();
        if (this._gl) this._gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    }
  }
}
