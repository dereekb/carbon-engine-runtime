// Source: blue/include/IBluePersist.h:46-52 (IBlueMemStream)
import { meta } from "../../npm/dist/global/blueexposure/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";
import { IBlueStream } from "./IBlueStream.js";

/**
 * `IBlueMemStream`: a stream over a buffer in memory.
 *
 * Carbon: IBlueMemStream (blue/include/IBluePersist.h:46-52)
 */
export class IBlueMemStream extends IBlueStream
{
  /**
   * `SetBuffer(buf, size)`: the buffer the stream uses. With no buffer it allocates one and owns it; with one, it
   * only refers to it.
   *
   * @abstract
   * @param {Uint8Array|null} buf The buffer, or null.
   * @param {number} size The size in bytes.
   * @returns {boolean} Whether it succeeded.
   */
  SetBuffer(buf, size) {}
}

meta.decorateMethod(IBlueMemStream, "SetBuffer", be.abstract);
be.interface("IBlueMemStream")(IBlueMemStream);
