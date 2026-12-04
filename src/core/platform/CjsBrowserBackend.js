import { CjsLibraryBackendWebgpu } from "../CjsLibraryBackendWebgpu.js";
import { CjsLibraryBackendWebgl } from "../CjsLibraryBackendWebgl.js";
import { CjsLibraryBackendStub } from "../CjsLibraryBackendStub.js";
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
import { CjsWebgpuFormat } from "../../resource/formats/webgpu/CjsWebgpuFormat.js";
import { Tr2RenderTarget } from "../../trinity/core/device/Tr2RenderTarget.js";
import { Tr2StepExecuteRenderNode } from "../../trinity/renderJob/step/Tr2StepExecuteRenderNode.js";
import { Backend } from "../../global/blueexposure/meta.js";

export { CjsBackendPreference as CjsBrowserBackendPreference } from "./backendOptions.js";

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
    if (name === Backend.GPU_FREE) return CjsLibraryBackendStub.create({ canvas });
    if (!canvas) throw new TypeError("A graphics backend requires a canvas.");
    if (name === Backend.WEBGPU) return CjsLibraryBackendWebgpu.create({ canvas, entry, alphaMode });
    if (name !== Backend.WEBGL2) throw new RangeError(`Unknown selected backend ${name}.`);
    return CjsLibraryBackendWebgl.create({ canvas, entry });
  }

  /**
   * Composes the shared raster destination around an already-created AL.
   * @adapted WebGL and stub owners supply the AL; this helper does not select an API.
   * @param {CjsBrowserBackend} backend Prepared host and abstraction layer.
   * @returns {CjsBrowserBackend} The same host with its sized back buffer attached.
   */
  static _createRaster(backend)
  {
    const canvas = backend.canvas;
    backend.renderTarget = new Tr2RenderTarget();
    backend._step = new Tr2StepExecuteRenderNode();
    backend._step.destinationTarget = backend.renderTarget;
    backend._step.clearTargetOnFailure = false;
    if (Failed(backend.al.CreateDevice({ mode: { width: canvas?.width ?? 1, height: canvas?.height ?? 1 } })))
      throw new Error(`${backend.name} device creation failed`);
    backend.renderTarget.Attach(backend.al.GetDefaultBackBuffer(), backend.al);
    return backend;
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
