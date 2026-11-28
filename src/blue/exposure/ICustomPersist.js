import { IRoot } from "./IRoot.js";
// Source: blueexposure/include/ICustomPersist.h:13-20
// Source: blueexposure/InterfaceDefinitions.cpp:23
import { meta } from "#schema";
import { exposure as be } from "#be";


/**
 * Supplies storage for a member's custom persisted binary data. Carbon derives
 * this interface from IRoot; JavaScript uses Blue's plain registered interface.
 * Each `unsigned char*` is a `Uint8Array`, a view over the owner's storage
 * where Carbon reinterprets it (EveSOFData.cpp:963-984).
 */
export class ICustomPersist extends IRoot
{
  /**
   * Provides the bytes for a named member.
   * Native signature: void GetWriteBufferAndSize(const char* memberName,
   * unsigned char** buffer, size_t* bufferSize) = 0.
   *
   * @abstract
   * @adapted returns the buffer, its byteLength the size, in place of the two output pointers;
   *   Carbon's none (nullptr and 0, Tr2ActionPython.cpp:185-186) is an empty Uint8Array.
   * @param {string} _memberName The persisted member's name.
   * @returns {Uint8Array} The bytes to write, empty for none.
   * @carbon
   */
  GetWriteBufferAndSize(_memberName)
  {
  }

  /**
   * Releases the buffer supplied to a writer, according to the concrete owner.
   * Native signature: void ReleaseWriteBuffer(unsigned char* buffer) = 0.
   * Carbon supplies no default release behavior on this interface.
   *
   * @abstract
   * @param {Uint8Array} _buffer The buffer GetWriteBufferAndSize returned.
   * @returns {void}
   * @carbon
   */
  ReleaseWriteBuffer(_buffer)
  {
  }

  /**
   * Allocates writable storage for the requested byte count.
   * Native signature: unsigned char* AllocateReadBuffer(const char* memberName,
   * size_t bufferSize) = 0.
   *
   * @abstract
   * @param {string} _memberName The persisted member's name.
   * @param {number} _bufferSize Requested storage size in bytes.
   * @returns {Uint8Array} Writable bytes for the reader to fill.
   * @carbon
   */
  AllocateReadBuffer(_memberName, _bufferSize)
  {
  }

  /**
   * Accepts filled storage and the number of bytes used for the named member.
   * Native signature: void SetBufferAndSize(const char* memberName,
   * unsigned char* buffer, size_t bufferSize) = 0. The used byte count may be
   * smaller than the allocation; ownership after this call is class-specific.
   *
   * @abstract
   * @param {string} _memberName The persisted member's name.
   * @param {Uint8Array} _buffer The buffer AllocateReadBuffer returned, filled.
   * @param {number} _bufferSize Used byte count.
   * @returns {void}
   * @carbon
   */
  SetBufferAndSize(_memberName, _buffer, _bufferSize)
  {
  }
}

for (const method of [ "GetWriteBufferAndSize", "ReleaseWriteBuffer", "AllocateReadBuffer", "SetBufferAndSize" ])
{
  meta.decorateMethod(ICustomPersist, method, meta.abstract);
}
// Carbon defines an IID, not a class factory. JavaScript registers the interface
// constructor so named declarations and nominal composition resolve one identity.
be.interface("ICustomPersist")(ICustomPersist);
