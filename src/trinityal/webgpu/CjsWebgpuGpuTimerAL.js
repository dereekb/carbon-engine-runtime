// Source: trinity/trinityal/metal/Tr2GpuTimerALMetal.h
// Source: trinity/trinityal/metal/Tr2GpuTimerALMetal.mm
//
// The WebGPU GPU timer, on the `timestamp-query` feature, ported from Metal's: two timestamps sampled through the
// work queue (`MetalWorkQueue::SampleCounter`), their difference the time.
//
// - WITHOUT THE FEATURE, `Create` refuses with `E_FAIL`, as Metal's does on a device that cannot sample counters
//   (`Tr2GpuTimerALMetal.mm:48-51`), and the timer stays invalid.
// - WebGPU writes a timestamp only where a pass begins or ends, so each sample is a pass boundary
//   (`CjsWebgpuWorkQueue.SampleCounter`).
// - Metal reads its counter buffer on the CPU. Here the two timestamps are resolved into a buffer and mapped once
//   the frame is submitted, so a time arrives a frame or more after `End`; until then `GetTime` answers the last
//   one and `Begin` waits, as Metal's states have it.
import { meta } from "#schema";
import { Tr2ALMemoryType } from "#consts/graphics";
import { Tr2DeviceResourceAL } from "../Tr2DeviceResourceAL/index.js";
import { ALResult } from "../ALResult.js";
import { RenderContextALOf } from "../renderContextAL.js";

/** Metal's `m_state` values (`Tr2GpuTimerALMetal.h:44-49`). */
const READY = 0;
const BEGIN_ISSUED = 1;
const END_ISSUED = 2;

/** The two timestamps, 64 bits each. */
const TIMESTAMP_BYTES = 16;

/**
 * A GPU timer on a WebGPU device.
 *
 * Carbon: Tr2GpuTimerAL (trinity/trinityal/metal/Tr2GpuTimerALMetal.h:13-51)
 */
export class CjsWebgpuGpuTimerAL extends Tr2DeviceResourceAL
{
  /** m_buffer: the two-timestamp query set, null until created. */
  _querySet = null;

  /** The buffer the query set resolves into. */
  _resolveBuffer = null;

  /** The mappable copy of `_resolveBuffer`, which `GetTime` reads. */
  _readBuffer = null;

  /** Whether `_readBuffer` is mapped with the last span's timestamps. */
  _mapped = false;

  /** The context the timer was created on, which releases its storage after a submit. */
  _context = null;

  /** m_lastTime: seconds, or -1 before a time has arrived. */
  _lastTime = -1;

  /** m_state */
  _state = READY;

  /** m_name */
  _name = "";

  /**
   * Creates the timer (`Tr2GpuTimerALMetal.mm:25-79`): a timestamp query set of two, and the buffers it is read
   * through.
   *
   * @adapted the device's `timestamp-query` feature stands for Metal's counter-sampling support, and a query set
   *   for its counter sample buffer.
   * @param {object} renderContext The primary context.
   * @returns {number} An `ALResult` value.
   */
  Create(renderContext)
  {
    this._Reset();

    const al = RenderContextALOf(renderContext);
    if (!al.IsValid()) return ALResult.E_INVALIDARG;

    // A context composed without a device (its device-free mode) cannot sample either.
    const webgpu = al.GetWebgpu();
    if (webgpu === null || !webgpu.GetDevice().features.has("timestamp-query")) return ALResult.E_FAIL;
    const device = webgpu.GetDevice();

    this._querySet = device.createQuerySet({ label: "GPU Timer", type: "timestamp", count: 2 });
    this._resolveBuffer = device.createBuffer({ label: "GPU Timer resolve", size: TIMESTAMP_BYTES,
      usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    this._readBuffer = device.createBuffer({ label: "GPU Timer read", size: TIMESTAMP_BYTES,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    this._context = al;

    return ALResult.S_OK;
  }

  /**
   * Samples the first timestamp (`Tr2GpuTimerALMetal.mm:99-115`).
   *
   * @param {object} renderContext The context recording the work.
   * @returns {boolean} Whether the timer began.
   */
  Begin(renderContext)
  {
    const al = RenderContextALOf(renderContext);
    if (!this.IsValid() || !al.IsValid() || this._state !== READY) return false;

    al.GetWorkQueue().SampleCounter(this._querySet, 0);
    this._state = BEGIN_ISSUED;
    return true;
  }

  /**
   * Samples the second timestamp (`Tr2GpuTimerALMetal.mm:117-128`), then resolves both into the read buffer, which
   * is mapped once the frame is submitted.
   *
   * @adapted the resolve, the copy and the map are WebGPU's, where Metal reads its counter buffer on the CPU.
   * @param {object} renderContext The context recording the work.
   * @returns {void}
   */
  End(renderContext)
  {
    const al = RenderContextALOf(renderContext);
    if (!this.IsValid() || !al.IsValid() || this._state !== BEGIN_ISSUED) return;

    const queue = al.GetWorkQueue();
    queue.SampleCounter(this._querySet, 1);
    queue.ResolveCounters(this._querySet, this._resolveBuffer, this._readBuffer);
    this._state = END_ISSUED;

    // A timer destroyed before the map completes rejects it; there is then nothing to read.
    const buffer = this._readBuffer;
    al.ReleaseLater(() =>
    {
      buffer.mapAsync(GPUMapMode.READ).then(() => { if (this._readBuffer === buffer) this._mapped = true; }, () => {});
    });
  }

  /**
   * The last measured time (`Tr2GpuTimerALMetal.mm:130-163`): once the timestamps are mapped, their difference in
   * seconds; before, the last time.
   *
   * @adapted the timestamps are nanoseconds, so there is no timer rate; and a mapped pair is final, so a pair with a
   *   missing or out-of-order timestamp makes the timer ready again where Metal waits for the first.
   * @param {object} _renderContext The context whose results are read.
   * @returns {number} The time in seconds, or -1 before one has arrived.
   */
  GetTime(_renderContext)
  {
    if (!this.IsValid() || this._state !== END_ISSUED || !this._mapped) return this._lastTime;

    const timestamps = new BigUint64Array(this._readBuffer.getMappedRange(0, TIMESTAMP_BYTES)); // alloc: a view of this map.
    const begin = timestamps[0];
    const end = timestamps[1];
    this._readBuffer.unmap();
    this._mapped = false;
    this._state = READY;

    if (begin === 0n || end === 0n || begin > end) return this._lastTime;

    this._lastTime = Math.fround(Number(end - begin) / 1e9);
    return this._lastTime;
  }

  /**
   * Whether the timer was created (`Tr2GpuTimerALMetal.mm:94-97`).
   *
   * @returns {boolean}
   */
  IsValid()
  {
    return this._querySet !== null;
  }

  /**
   * Metal's memory class (`Tr2GpuTimerALMetal.h:34-37`).
   *
   * @returns {number} `AL_MEMORY_VIDEO`.
   */
  GetMemoryClass()
  {
    return Tr2ALMemoryType.AL_MEMORY_VIDEO;
  }

  /**
   * Describes the timer for the device-resource registry (`Tr2GpuTimerALMetal.mm:165-169`).
   *
   * @param {object} description The record to fill.
   * @returns {void}
   */
  Describe(description)
  {
    description.type = "Tr2GpuTimerAL";
    description.name = this._name;
  }

  /**
   * Names the timer (`Tr2GpuTimerALMetal.mm:171-175`).
   *
   * @param {string} name The name.
   * @returns {number} `S_OK`.
   */
  SetName(name)
  {
    this._name = name;
    return ALResult.S_OK;
  }

  /**
   * Releases the timer and leaves the device-resource registry (`Tr2GpuTimerALMetal.mm:81-92`).
   *
   * @returns {void}
   */
  Destroy()
  {
    this._Reset();
    super.Destroy();
  }

  /**
   * Metal's impl `Destroy` (`mm:81-92`), before the registry is left. The query set and buffers go after the frame's
   * submit, since its commands may still use them.
   *
   * @returns {void}
   */
  _Reset()
  {
    if (this._querySet !== null)
    {
      const querySet = this._querySet, resolveBuffer = this._resolveBuffer, readBuffer = this._readBuffer;
      this._context.ReleaseLater(() =>
      {
        querySet.destroy();
        resolveBuffer.destroy();
        readBuffer.destroy();
      });
    }

    this._querySet = null;
    this._resolveBuffer = null;
    this._readBuffer = null;
    this._mapped = false;
    this._context = null;
    this._state = READY;
    this._lastTime = -1;
  }
}

// Declared as a call for the reason recorded in Tr2BitmapDimensions.js. Donor: metal/Tr2GpuTimerALMetal.mm and .h.
meta.define({
  name: "CjsWebgpuGpuTimerAL",
  chainTo: Tr2DeviceResourceAL
})(CjsWebgpuGpuTimerAL);
