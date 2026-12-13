import {BlueAsyncRes} from "./BlueAsyncRes.js";
import {ICacheable} from "../interfaces/ICacheable.js";
import {blue} from "../blue.js";
import {meta} from "#schema";

/**
 * Whole or partial physical bytes, or a window borrowing another buffer.
 * Modelled on: BlueAsyncRes (blue/include/BlueAsyncRes.h:30-191)
 * @adapted Browsers read remote byte intervals rather than seek native files.
 * Paths owns acquisition; this resource slices and accounts its retained bytes.
 */
export class BufferRes extends BlueAsyncRes
{
  /** The bytes read, released with the cached data. */
  _bytes = null;
  /** The offset of _bytes in the source file. */
  _sourceOffset = 0;
  /** The source file's total length, or null when unknown. */
  _sourceLength = null;
  /** The requested offset, from the path's offset query. */
  _offset = 0;
  /** The requested length, from the path's bytelength query; null reads to the end. */
  _byteLength = null;
  /** The buffer whose bytes a window borrows, held through a notify link; null for its own bytes. */
  _backing = null;
  /** Whether the warning that the server ignored a range request has been logged. */
  _rangeWarning = false;

  /**
   * @adapted Browser interval parameters select the bytes this resource represents.
   * @returns {Promise<boolean>} Whether the requested bytes opened.
   */
  async _DoOpenStream()
  {
    const attempt = blue.resMan._GetResourceLoad(this);
    const query = new URLSearchParams(this.GetQuery());
    this._offset = BufferRes.normalizeByteCount(query.get("offset") ?? 0);
    this._byteLength = query.has("bytelength") ? BufferRes.normalizeByteCount(query.get("bytelength")) : null;
    const result = await this._ReadPhysical(this._offset, this._byteLength, attempt);
    blue.resMan._AssertResourceLoad(this, attempt);
    this._Adopt(result);
    return true;
  }

  /**
   * @adapted Bytes were acquired by the resource-specific open.
   * @returns {number} Successful loading result.
   */
  _DoLoad() { return BlueAsyncRes.LoadingResult.LR_SUCCESS; }

  /**
   * @adapted Preparation succeeds only with the selected bytes present.
   * @returns {boolean} Whether selected bytes have an owner.
   */
  _DoPrepare() { return this._bytes !== null || this._backing !== null; }

  /**
   * Read physical bytes through the existing operation and Paths owner.
   * @adapted Browser files are asynchronous and report the interval actually returned.
   * @param {number} offset Physical byte offset.
   * @param {number|null} byteLength Requested length, or the complete source.
   * @param {object} attempt The originating resource load, never a later replacement.
   * @returns {Promise<object>} Bytes and physical coverage.
   */
  async _ReadPhysical(offset, byteLength, attempt)
  {
    const manager = blue.resMan;
    manager._AssertResourceLoad(this, attempt);
    BufferRes.normalizeByteCount(offset);
    if (byteLength !== null) BufferRes.normalizeByteCount(byteLength);
    if (byteLength === 0) return {data:new Uint8Array(0), offset, totalByteLength:this._sourceLength}; // alloc: owned empty interval
    // Explicit offset distinguishes the coverage-bearing result from ordinary raw reads.
    const path = this.GetFilePath() + `?offset=${offset}` + (byteLength === null ? "" : `&byteLength=${byteLength}`);
    const options = {...manager._GetResourceRequest(this), offset, byteLength};
    const result = await manager.ReadResource(path, options);
    manager._AssertResourceLoad(this, attempt);
    if (!(result.data instanceof Uint8Array)) throw new TypeError("BufferRes requires bytes from Paths");
    const origin = result.offset ?? 0;
    const total = result.totalByteLength ?? result.data.byteLength;
    BufferRes.normalizeByteCount(origin);
    BufferRes.normalizeByteCount(total);
    if (origin + result.data.byteLength > total) throw new RangeError("BufferRes response exceeds source length");
    const count = byteLength ?? total - offset;
    if (offset < origin || offset + count > origin + result.data.byteLength) throw new RangeError("BufferRes response does not cover requested bytes");
    if (byteLength !== null && origin === 0 && result.data.byteLength === total && result.rangeIgnored && !this._rangeWarning)
    {
      this._rangeWarning = true;
      console.warn(`Range ignored for ${this.GetFilePath()}; retaining whole backing (${total} bytes)`);
    }
    return {data:result.data, offset:origin, totalByteLength:total};
  }

  /**
   * @adapted Own the actual returned allocation, retaining truthful coverage.
   * @param {object} result Bytes and validated physical coverage.
   * @returns {void}
   */
  _Adopt(result)
  {
    this._bytes = result.data;
    this._sourceOffset = result.offset;
    this._sourceLength = result.totalByteLength;
  }

  /**
   * @adapted A window holds its backing through the existing notify owner link.
   * @param {BufferRes|null} backing The resource owning the borrowed bytes.
   * @returns {void}
   */
  _BindBacking(backing)
  {
    if (this._backing === backing) return;
    if (this._backing !== null) blue.resMan.notify.Remove(this, this._backing);
    this._backing = backing;
    if (backing !== null) blue.resMan.notify.Add(this, backing);
  }

  /**
   * @returns {BufferRes|null} The actual backing owner.
   */
  GetBackingResource() { return this._backing; }

  /**
   * @returns {number} This window's physical offset.
   */
  GetSourceOffset() { return this._offset; }

  /**
   * @returns {number|null} This window's declared byte length.
   */
  GetByteLength() { return this._byteLength; }

  /**
   * @adapted Renew the actual dependent owner independently of this resource's readiness.
   * @param {object} [owner] Actual registered dependent owner.
   * @returns {boolean} Whether this resource and its backing are good.
   */
  IsGood(owner)
  {
    const backingGood = this._backing === null || this._backing.IsGood(this);
    const good = super.IsGood(owner);
    return good && backingGood;
  }

  /**
   * @adapted A borrowed window has no independent derived payload to rebuild.
   * @returns {void}
   */
  RebuildCachedData() {}

  /**
   * @adapted Backing replacement invalidates the old derived bytes.
   * @returns {void}
   */
  ReleaseCachedData() { this._bytes = null; }

  /**
   * @adapted Release payload and clear an expired backing slot.
   * @param {BufferRes} [resource] Backing whose owner link expired.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    this._bytes = null;
    if (resource !== undefined && resource === this._backing) this._BindBacking(null);
  }

  /**
   * @adapted Resource shutdown releases only bytes and dependency links.
   * @returns {void}
   */
  _OnShutdown()
  {
    this.RemoveCachedData();
    this._BindBacking(null);
  }

  /**
   * @returns {boolean} Whether accounting can be read.
   */
  IsMemoryUsageKnown() { return !this.IsLoading(); }

  /**
   * @returns {number} Actual owned allocation; borrowed windows count at their backing.
   */
  GetMemoryUsage() { return this._bytes === null ? 0 : this._bytes.buffer.byteLength; }

  /**
   * Borrow this resource's selected byte view while its actual owner renews use.
   * @returns {Promise<Uint8Array>} Selected bytes.
   */
  async GetByteView()
  {
    this.IsGood();
    await blue.resMan.Ready(this);
    if (this._backing !== null) await blue.resMan.Ready(this._backing);
    const source = this._bytes === null && this._backing !== null ? this._backing : this;
    if (source._bytes === null)
    {
      this.Reload();
      await blue.resMan.Ready(this);
      return this.GetByteView();
    }
    const start = this._offset - source._sourceOffset;
    const length = this._byteLength ?? source._sourceLength - this._offset;
    if (start < 0 || start + length > source._bytes.byteLength) throw new RangeError("BufferRes window is not covered");
    return source._bytes.subarray(start, start + length);
  }

  /**
   * Copy the requested relative interval, independent of the backing lifetime.
   * @param {object} [options={}] Relative offset and byteLength.
   * @returns {Promise<ArrayBuffer>} Detached bytes.
   */
  async GetBytes({offset=0, byteLength=null} = {})
  {
    const view = await this.GetByteView();
    BufferRes.normalizeByteCount(offset);
    const length = byteLength === null ? view.byteLength - offset : BufferRes.normalizeByteCount(byteLength);
    if (length < 0 || offset + length > view.byteLength) throw new RangeError("BufferRes relative range exceeds window");
    return view.slice(offset, offset + length).buffer;
  }

  /**
   * @returns {number} A nonnegative safe byte count.
   * @param {number|string} value Candidate byte count.
   */
  static normalizeByteCount(value)
  {
    const result = Number(value);
    if (!Number.isSafeInteger(result) || result < 0) throw new RangeError("BufferRes bounds must be nonnegative safe integers");
    return result;
  }
}

meta.define({
  name: "BufferRes",
  inherit: [ BlueAsyncRes, ICacheable ],
  interfaces: [ ICacheable ],
  members: [
    [ meta.ICACHEABLE_METHODS ]
  ],
  chainTo: BlueAsyncRes
})(BufferRes);
