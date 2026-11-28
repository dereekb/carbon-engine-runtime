// Source: blue/src/Base64.cpp

/**
 * `Base64` - the base64 encoding Carbon's text writers and readers use for an ICustomPersist binary block.
 * Modelled on: Base64 (blue/include/Base64.h:8-9)
 */
export class Base64
{
  /**
   * Encodes bytes as base64 text.
   * @adapted Returns the text in place of filling a caller-allocated output buffer and returning its length.
   * @param {Uint8Array} buffer Bytes to encode.
   * @returns {string} Base64 text.
   */
  static ToBase64(buffer)
  {
    let binary = "";
    for (const byte of buffer) binary += String.fromCharCode(byte);
    return btoa(binary);
  }

  /**
   * Decodes base64 text into a caller-allocated buffer, with Carbon's permissive lookup: an invalid character
   * decodes as zero and padding ends the output.
   * @adapted Throws on an incomplete quartet.
   * @param {string} text Base64 text.
   * @param {Uint8Array} buffer Destination, at least `text.length` bytes.
   * @returns {number} Bytes written.
   */
  static FromBase64(text, buffer)
  {
    // Fixes CE-211: Carbon reads past the end; ours throws (Base64.cpp:92-100).
    if (text.length % 4) throw new RangeError("Incomplete Base64 quartet would read outside the native input buffer");
    let size = 0;
    for (let index = 0; index < text.length; index += 4)
    {
      const a = Base64._LookupDigit(text[index]), b = Base64._LookupDigit(text[index + 1]);
      const c = Base64._LookupDigit(text[index + 2]), d = Base64._LookupDigit(text[index + 3]);
      buffer[size++] = ((a & 63) << 2) | ((b & 48) >> 4);
      if (c === 99) break;
      buffer[size++] = ((b & 15) << 4) | ((c & 60) >> 2);
      if (d === 99) break;
      buffer[size++] = ((c & 3) << 6) | (d & 63);
    }
    return size;
  }

  /**
   * Base64.cpp's LookupDigits table: invalid characters map to zero and padding to 99.
   * @param {string} character One base64 character.
   * @returns {number} Its digit.
   */
  static _LookupDigit(character)
  {
    if (character === "=") return 99;
    const index = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".indexOf(character);
    return index < 0 ? 0 : index;
  }
}
