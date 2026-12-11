import {BufferRes} from "../../blue/resman/BufferRes.js";
import {parseGlobalSettings} from "../../resource/formats/bnk/core/globalSettings.js";
import {CjsBnkFormat} from "../../resource/formats/bnk/CjsBnkFormat.js";
import {blue} from "../../blue/blue.js";
import {exposure as be} from "#be";
import {readFourCc} from "#utils/bytes";
import {readMediaIndex, readHircListing, readU32, mediaTypeFromMagic} from "../../resource/formats/bnk/core/helpers.js";

/**
 * Bank index or encoded media over BufferRes; no prebuilt library is required.
 * Modelled on: Wwise bank DIDX/DATA layout, helpers.js inspectBNK/readMediaIndex.
 * @adapted Browser bank windows discover their index through asynchronous reads;
 * Carbon's sound engine seeks bank files directly.
 */
@be.define({name:"AudioBufferRes",chainTo:BufferRes})
export class AudioBufferRes extends BufferRes
{
  _mediaIndex = null;
  _bankInfo = null;
  _hircBytes = null;
  _dataOffset = 0;
  _dataLength = 0;
  _audioInfo = {};
  _wholeRequested = false;
  _rebuildPending = false;

  /**
   * @returns {object} Detected media format and bank identity.
   */
  GetAudioInfo() { return this._audioInfo; }

  /**
   * @returns {Map<number,object>|null} Parsed bank entries, independent of payload bytes.
   */
  GetMediaIndex() { return this._mediaIndex; }

  /**
   * @returns {object|null} Resource-owned version, typed HIRC objects and optional STMG settings, outside the format cache.
   */
  GetBankInfo() { return this._bankInfo; }

  /**
   * @adapted Count retained HIRC storage separately from encoded bank payload.
   * @returns {number} Owned byte allocations without counting a shared allocation twice.
   */
  GetMemoryUsage()
  {
    const payload = super.GetMemoryUsage();
    return payload + (this._hircBytes === null || this._hircBytes.buffer === this._bytes?.buffer
      ? 0 : this._hircBytes.buffer.byteLength);
  }

  /**
   * @adapted A mediaID resolves through its bank's index-only resource load.
   * @returns {Promise<boolean>} Whether bank metadata or selected media opened.
   */
  async _DoOpenStream()
  {
    const attempt = blue.resMan._GetResourceLoad(this);
    const wholeRequested = this._wholeRequested;
    this._wholeRequested = false;
    const query = new URLSearchParams(this.GetQuery());
    const bank = this.GetFilePath().toLowerCase().endsWith(".bnk");
    if (!bank)
    {
      await super._DoOpenStream();
      blue.resMan._AssertResourceLoad(this, attempt);
      this._audioInfo = {type:mediaTypeFromMagic(this._bytes, this._offset-this._sourceOffset)};
      return true;
    }
    if (!query.has("mediaid"))
    {
      await this._ReadIndex(attempt);
      blue.resMan._AssertResourceLoad(this, attempt);
      if (wholeRequested && !this._Covers(0, this._sourceLength))
      {
        const result = await this._ReadPhysical(0, null, attempt);
        blue.resMan._AssertResourceLoad(this, attempt);
        this._Adopt(result);
      }
      this._audioInfo = {type:"bnk"};
      return true;
    }
    const id = BufferRes.normalizeByteCount(query.get("mediaid"));
    const owner = blue.resMan.GetResource(this.GetFilePath(), {ex:this.GetExt()});
    this._BindBacking(owner);
    await blue.resMan.Ready(owner);
    blue.resMan._AssertResourceLoad(this, attempt);
    owner.IsGood(this);
    const entry = owner._mediaIndex.get(id);
    if (!entry) throw new RangeError(`Bank has no media ${id}: ${this.GetFilePath()}`);
    if (entry.offset + entry.length > owner._dataLength) throw new RangeError(`Bank media ${id} exceeds DATA`);
    this._offset = owner._dataOffset + entry.offset;
    this._byteLength = entry.length;
    if (!owner._Covers(this._offset, this._byteLength))
    {
      const result = await this._ReadPhysical(this._offset, this._byteLength, attempt);
      blue.resMan._AssertResourceLoad(this, attempt);
      if (result.offset === 0 && result.data.byteLength === result.totalByteLength) owner._Adopt(result);
      else this._Adopt(result);
    }
    const source = this._bytes === null ? owner : this;
    this._audioInfo = {mediaID:id,type:mediaTypeFromMagic(source._bytes,this._offset-source._sourceOffset)};
    return true;
  }

  /**
   * @adapted An index-only bank is ready without loading its DATA payload.
   * @returns {boolean} Whether metadata or selected bytes are ready.
   */
  _DoPrepare() { return this._mediaIndex !== null || super._DoPrepare(); }

  /**
   * @returns {boolean} Whether resident bytes cover this physical interval.
   * @param {number} offset Physical source offset.
   * @param {number} length Required byte length.
   */
  _Covers(offset, length)
  {
    return this._bytes !== null && offset >= this._sourceOffset && offset+length <= this._sourceOffset+this._bytes.byteLength;
  }

  /**
   * @adapted Range reads parse small chunks; a whole200 is retained and reused.
   * @param {number} offset Physical source offset.
   * @param {number} length Required byte length.
   * @param {object} attempt Originating bank load.
   * @returns {Promise<Uint8Array>} Validated index bytes.
   */
  async _ReadIndexBytes(offset, length, attempt)
  {
    blue.resMan._AssertResourceLoad(this, attempt);
    if (this._Covers(offset,length)) return this._bytes.subarray(offset-this._sourceOffset,offset-this._sourceOffset+length);
    const result = await this._ReadPhysical(offset,length,attempt);
    blue.resMan._AssertResourceLoad(this, attempt);
    this._sourceLength = result.totalByteLength;
    if (result.offset === 0 && result.data.byteLength === result.totalByteLength) this._Adopt(result);
    return result.data.subarray(offset-result.offset,offset-result.offset+length);
  }

  /**
   * @adapted Walk all chunk headers, skipping DATA; metadata-only banks need no media payload.
   * @param {object} attempt Originating bank load.
   * @returns {Promise<void>}
   */
  async _ReadIndex(attempt)
  {
    const cached = CjsBnkFormat.resCache.Get(this.GetFilePath());
    if (cached !== undefined)
    {
      this._SetIndex(cached);
      await this._ReadBankInfo(cached, attempt);
      return;
    }
    let offset = 0;
    let entries = null;
    let dataOffset = null;
    let dataLength = 0;
    let bankVersion = null;
    let hircOffset = null;
    let hircLength = 0;
    let stmgOffset = null;
    let stmgLength = 0;
    while (this._sourceLength === null || offset < this._sourceLength)
    {
      if (this._sourceLength !== null && offset+8 > this._sourceLength) throw new RangeError("Truncated bank chunk header");
      const header = await this._ReadIndexBytes(offset,8,attempt);
      blue.resMan._AssertResourceLoad(this, attempt);
      const tag = readFourCc(header,0);
      const size = readU32(header,4);
      if (offset === 0 && tag !== "BKHD") throw new TypeError("Expected BKHD bank header");
      const body = offset+8;
      if (body+size > this._sourceLength) throw new RangeError(`Truncated bank ${tag} chunk`);
      if (tag === "BKHD")
      {
        if (size < 4) throw new RangeError("Truncated BKHD version");
        const bytes = await this._ReadIndexBytes(body,4,attempt);
        blue.resMan._AssertResourceLoad(this, attempt);
        bankVersion = readU32(bytes,0);
      }
      if (tag === "STMG") { stmgOffset=body; stmgLength=size; }
      if (tag === "HIRC") { hircOffset=body; hircLength=size; }
      if (tag === "DIDX")
      {
        if (size % 12 !== 0) throw new RangeError("DIDX length must contain complete 12-byte entries");
        const bytes = await this._ReadIndexBytes(body,size,attempt);
        blue.resMan._AssertResourceLoad(this, attempt);
        entries = readMediaIndex(bytes,0,size);
      }
      if (tag === "DATA") { dataOffset=body; dataLength=size; }
      offset=body+size;
    }
    blue.resMan._AssertResourceLoad(this, attempt);
    if (entries !== null && entries.length !== 0 && dataOffset === null) throw new RangeError("Bank is missing DIDX or DATA");
    const index = {media:entries ?? [], dataOffset:dataOffset ?? 0, dataLength,
      sourceLength:this._sourceLength, bankVersion, hircOffset, hircLength, stmgOffset, stmgLength};
    await this._ReadBankInfo(index, attempt);
    blue.resMan._AssertResourceLoad(this, attempt);
    CjsBnkFormat.resCache.Set(this.GetFilePath(), index);
    this._SetIndex(index);
  }

  /**
   * @adapted HIRC objects retain only their metadata chunk, never an accidental whole-bank view.
   * @param {object} index Plain version and physical chunk bounds.
   * @param {object} attempt Originating bank load.
   * @returns {Promise<void>}
   */
  async _ReadBankInfo(index, attempt)
  {
    let bytes = null;
    let hirc = [];
    if (index.hircOffset !== null)
    {
      bytes = await this._ReadIndexBytes(index.hircOffset,index.hircLength,attempt);
      blue.resMan._AssertResourceLoad(this, attempt);
      if (bytes.buffer.byteLength !== bytes.byteLength) bytes = bytes.slice();
      if (bytes.byteLength < 4) throw new RangeError("Truncated HIRC count");
      hirc = readHircListing(bytes,0,bytes.byteLength,index.bankVersion);
      if (hirc.length !== readU32(bytes,0)) throw new RangeError("Truncated HIRC listing");
    }
    blue.resMan._AssertResourceLoad(this, attempt);
    let globalSettings = null;
    if (index.stmgOffset !== null)
    {
      const settingsBytes = await this._ReadIndexBytes(index.stmgOffset,index.stmgLength,attempt);
      blue.resMan._AssertResourceLoad(this, attempt);
      globalSettings = parseGlobalSettings(settingsBytes,{bankVersion:index.bankVersion});
      if (globalSettings === null) throw new RangeError("Invalid bank STMG settings");
    }
    this._hircBytes = bytes;
    this._bankInfo = {bankVersion:index.bankVersion,hirc,globalSettings};
  }

  /**
   * Applies a format-owned plain index to this resource's lookup state.
   * @param {object} index Parsed media entries and physical source bounds.
   * @returns {void}
   */
  _SetIndex(index)
  {
    this._dataOffset = index.dataOffset;
    this._dataLength = index.dataLength;
    this._sourceLength = index.sourceLength;
    this._mediaIndex = new Map(index.media.map(entry => [entry.id, entry]));
  }

  /**
   * @adapted Explicit bank byte consumption warms the whole bank; Ready only indexes it.
   * @returns {Promise<Uint8Array>} Borrowed bank or media bytes.
   */
  async GetByteView()
  {
    if (this._backing !== null)
    {
      this._backing.IsGood(this);
      await blue.resMan.Ready(this._backing);
    }
    await blue.resMan.Ready(this);
    if (this._mediaIndex !== null && !this._Covers(0,this._sourceLength))
    {
      if (!this.IsLoading())
      {
        this._wholeRequested = true;
        this.Initialize(this.GetPath(), this.GetExt());
      }
      await blue.resMan.Ready(this);
    }
    return super.GetByteView();
  }

  /**
   * @adapted Backing replacement cancels the old selection before its bytes can publish.
   * @returns {void}
   */
  ReleaseCachedData()
  {
    super.ReleaseCachedData();
    // A failed backing has already rejected Ready; let that error reach the waiting child.
    const backingFailed = this._backing !== null && this._backing.IsPrepared() && !this._backing._isGood;
    if (!backingFailed) this.CancelPendingLoad();
    this._audioInfo = {};
    this._offset = 0;
    this._byteLength = null;
    this._SetGood(false);
    this._SetPrepared(false);
    this._rebuildPending = true;
  }

  /**
   * @adapted The existing backing notification restarts only an invalidated media selection.
   * @returns {void}
   */
  RebuildCachedData()
  {
    if (!this._rebuildPending) return;
    this._rebuildPending = false;
    this.Initialize(this.GetPath(), this.GetExt());
  }

  /**
   * @adapted An expired backing link cannot restart this window on a later notification.
   * @param {BufferRes} [resource] Backing whose owner link expired.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    if (resource !== undefined && resource === this._backing)
    {
      this.CancelPendingLoad();
      this._rebuildPending = false;
      this._audioInfo = {};
    }
    super.RemoveCachedData(resource);
  }

  /**
   * @adapted A cancelled queued warm must not become the next load's whole-read intent.
   * @returns {void}
   */
  CancelPendingLoad()
  {
    this._wholeRequested = false;
    return super.CancelPendingLoad();
  }

  /**
   * @adapted Reload releases local lookup state and bytes; the format retains its parsed index until Clear or Set.
   * @returns {void}
   */
  Reload()
  {
    this._rebuildPending = false;
    this._mediaIndex = null;
    this._bankInfo = null;
    this._hircBytes = null;
    this._sourceLength = null;
    this._bytes=null;
    return super.Reload();
  }
}
