// Ours: an output that keeps written files in memory, by path, for a page or a
// test to read back. See ICjsBlueResOutput.js.
import { meta } from "#schema";
import { ICjsBlueResOutput } from "../interfaces/ICjsBlueResOutput.js";

/**
 * `CjsBlueResOutputMemory` - written `res:` files kept in memory.
 *
 * Modelled on: IBlueResFileSystem (blue/include/IBlueResFileSystem.h:9)
 */
export class CjsBlueResOutputMemory extends ICjsBlueResOutput
{
  /** The protocol taken (see ICjsBlueResOutput.js). */
  static protocols = [ "res" ];

  /** @type {Map<string, Uint8Array>} */
  _files = new Map();

  /**
   * `Write` - keeps the bytes under the path, replacing an earlier write. The
   * array is kept, not copied.
   *
   * @param {string} path Res path.
   * @param {Uint8Array} bytes The file.
   * @returns {Promise<void>} Settled.
   */
  async Write(path, bytes)
  {
    this._files.set(path, bytes);
  }

  /**
   * `Read` - the bytes last written at the path, or `null`.
   *
   * @param {string} path Res path, as written.
   * @returns {Uint8Array|null} The file, or `null`.
   */
  Read(path)
  {
    return this._files.get(path) ?? null;
  }
}

meta.define(CjsBlueResOutputMemory, {
  name: "CjsBlueResOutputMemory",
  interfaces: [ ICjsBlueResOutput ]
});
