// Source: blue/include/IBluePersist.h:33-42 (IBlueStream)
// Source: core/include/ICcpStream.h:8-30 (ICcpStream, IBlueStream's second base)
//
// The stream a writer writes to. Only the interface is ported: the writers take any object that implements it.
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { meta } from "../../npm/dist/global/blueexposure/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";

/**
 * `IBlueStream`: a Blue stream, read, written and sought by byte.
 *
 * Carbon: IBlueStream (blue/include/IBluePersist.h:33-42)
 *
 * ICcpStream, Carbon's second base, is a plain struct of pure virtuals; its methods are declared here as abstracts.
 */
export class IBlueStream extends IRoot
{
  /**
   * `LockData(data, size)`: direct access to the stream's bytes.
   *
   * @abstract
   * @adapted Carbon writes the address through `data`; the bytes are returned, or null when they cannot be locked.
   * @param {number} size The number of bytes.
   * @returns {Uint8Array|null} The bytes.
   */
  LockData(size) {}

  /**
   * `UnlockData()`: ends a `LockData`.
   *
   * @abstract
   * @returns {boolean} Whether it succeeded.
   */
  UnlockData() {}

  /**
   * `ICcpStream::Read(dest, count)`: reads into a buffer.
   *
   * @abstract
   * @param {Uint8Array} dest The buffer.
   * @param {number} count The number of bytes.
   * @returns {number} The number of bytes read.
   */
  Read(dest, count) {}

  /**
   * `ICcpStream::Write(source, count)`: writes from a buffer.
   *
   * @abstract
   * @param {Uint8Array} source The bytes.
   * @param {number} count The number of bytes.
   * @returns {number} The number of bytes written.
   */
  Write(source, count) {}

  /**
   * `ICcpStream::Seek(distance, method)`.
   *
   * @abstract
   * @param {number} distance The distance.
   * @param {number} method An `IBlueStream.SeekOrigin`.
   * @returns {number} The new position.
   */
  Seek(distance, method) {}

  /**
   * `ICcpStream::GetPosition()`.
   *
   * @abstract
   * @returns {number} The position.
   */
  GetPosition() {}

  /**
   * `ICcpStream::GetSize()`.
   *
   * @abstract
   * @returns {number} The size in bytes.
   */
  GetSize() {}

  /** `ICcpStream::SeekOrigin` (core/include/ICcpStream.h:10-15). */
  static SeekOrigin = Object.freeze({
    SO_BEGIN: 0,
    SO_CURRENT: 1,
    SO_END: 2
  });
}

for (const method of [ "LockData", "UnlockData", "Read", "Write", "Seek", "GetPosition", "GetSize" ])
{
  meta.decorateMethod(IBlueStream, method, be.abstract);
}
be.interface("IBlueStream")(IBlueStream);
