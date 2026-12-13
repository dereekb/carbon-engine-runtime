// Source: blue/include/Base64.h:8-9 (ToBase64, FromBase64)
// Source: blue/src/Base64.cpp:1-113

/**
 * `LookupDigits`: each character's 6-bit value, 99 for `=`.
 *
 * Bug (Base64.cpp:7-28; Carbon known defect CE-268): the table has 255 entries, not 256, so the byte 0xFF reads
 * past its end; here that reads undefined, which the decoder's masks make 0.
 *
 * @type {number[]}
 */
const LookupDigits = [
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, // gap: ctrl chars
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, // gap: ctrl chars
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, // gap: spc,!"#$%'()*
  62, // +
  0, 0, 0, // gap ,-.
  63, // /
  52, 53, 54, 55, 56, 57, 58, 59, 60, 61, // 0-9
  0, 0, 0, // gap: :;<
  99, //  = (end padding)
  0, 0, 0, // gap: >?@
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
  17, 18, 19, 20, 21, 22, 23, 24, 25, // A-Z
  0, 0, 0, 0, 0, 0, // gap: [\]^_`
  26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42,
  43, 44, 45, 46, 47, 48, 49, 50, 51, // a-z
  0, 0, 0, 0, // gap: {|}~ (and the rest...)
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
];

/**
 * `Base64Digits`, as character codes.
 *
 * @type {Uint8Array}
 */
const Base64Digits = new TextEncoder().encode("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/");

/** The code of `=`. */
const PAD = 61;

/**
 * Carbon's base 64 for Red's binary blocks: Base64.h's two free functions over a lookup table, as statics. Bytes are
 * a Uint8Array where Carbon has a pointer, and the output buffer is the caller's, as Carbon's is.
 *
 * Modelled on: ToBase64 (blue/include/Base64.h:8-9)
 * The class is ours; ToBase64 and FromBase64 are Carbon's free functions.
 */
export class Base64
{
  /**
   * `ToBase64(pSrc, nLenSrc, pDst, nLenDst)`: encodes `nLenSrc` bytes into `pDst`, four characters per three bytes,
   * padded with `=`.
   *
   * Carbon: ToBase64 (blue/src/Base64.cpp:35-87)
   *
   * @implemented
   * @param {Uint8Array} pSrc The bytes.
   * @param {number} nLenSrc How many.
   * @param {Uint8Array} pDst The characters' buffer.
   * @param {number} nLenDst Its size.
   * @returns {number} The number of characters written, or 0 when the buffer is too small.
   */
  static toBase64(pSrc, nLenSrc, pDst, nLenDst)
  {
    let src = 0;
    let dst = 0;
    let nLenOut = 0;
    while ((nLenSrc | 0) > 0)
    {
      if (nLenOut + 4 > nLenDst) return 0; // error

      // read three source bytes (24 bits)
      const s1 = pSrc[src]; // (but avoid reading past the end)
      let s2 = 0; if (nLenSrc > 1) s2 = pSrc[src + 1];
      let s3 = 0; if (nLenSrc > 2) s3 = pSrc[src + 2];

      let n;
      n = s1; // xxx1
      n <<= 8; // xx1x
      n |= s2; // xx12
      n <<= 8; // x12x
      n |= s3; // x123

      //-------------- get four 6-bit values for lookups
      const m4 = n & 0x3f; n >>= 6;
      const m3 = n & 0x3f; n >>= 6;
      const m2 = n & 0x3f; n >>= 6;
      const m1 = n & 0x3f;

      //------------------ lookup the right digits for output
      const b1 = Base64Digits[m1];
      const b2 = Base64Digits[m2];
      const b3 = Base64Digits[m3];
      const b4 = Base64Digits[m4];

      //--------- end of input handling
      pDst[dst++] = b1;
      pDst[dst++] = b2;
      if (nLenSrc >= 3) // 24 src bits left to encode, output xxxx
      {
        pDst[dst++] = b3;
        pDst[dst++] = b4;
      }
      if (nLenSrc === 2) // 16 src bits left to encode, output xxx=
      {
        pDst[dst++] = b3;
        pDst[dst++] = PAD;
      }
      if (nLenSrc === 1) // 8 src bits left to encode, output xx==
      {
        pDst[dst++] = PAD;
        pDst[dst++] = PAD;
      }
      src += 3;
      nLenSrc -= 3;
      nLenOut += 4;
    }
    return nLenOut;
  }

  /**
   * `FromBase64(pSrc, nLenSrc, pDst, nLenDst)`: decodes `nLenSrc` characters into `pDst`, four at a time, stopping at
   * the padding.
   *
   * Carbon: FromBase64 (blue/src/Base64.cpp:90-113)
   *
   * Bug (Base64.cpp:93-100; Carbon known defect CE-268): characters are read four at a time, so a length that is
   * not a multiple of 4 reads past the source; here that reads undefined, which decodes as 0.
   * Bug (Base64.cpp:94-110; Carbon known defect CE-268): the buffer check runs before each group of three writes,
   * so up to three bytes are written past `nLenDst`; a Uint8Array drops writes past its end, and the count includes
   * them as Carbon's does.
   *
   * @implemented
   * @param {Uint8Array} pSrc The characters.
   * @param {number} nLenSrc How many.
   * @param {Uint8Array} pDst The bytes' buffer.
   * @param {number} nLenDst Its size.
   * @returns {number} The number of bytes decoded, or 0 when the buffer is too small.
   */
  static fromBase64(pSrc, nLenSrc, pDst, nLenDst)
  {
    let src = 0;
    let dst = 0;
    let nLenOut = 0;
    for (let j = 0; j < nLenSrc; j += 4)
    {
      if (nLenOut > nLenDst)
      {
        return 0; // error, buffer too small
      }
      const s1 = LookupDigits[pSrc[src++]];
      const s2 = LookupDigits[pSrc[src++]];
      const s3 = LookupDigits[pSrc[src++]];
      const s4 = LookupDigits[pSrc[src++]];

      const d1 = ((s1 & 0x3f) << 2) | ((s2 & 0x30) >> 4);
      const d2 = ((s2 & 0x0f) << 4) | ((s3 & 0x3c) >> 2);
      const d3 = ((s3 & 0x03) << 6) | ((s4 & 0x3f) >> 0);

      pDst[dst++] = d1; nLenOut++;
      if (s3 === 99) break; // end padding found
      pDst[dst++] = d2; nLenOut++;
      if (s4 === 99) break; // end padding found
      pDst[dst++] = d3; nLenOut++;
    }
    return nLenOut;
  }
}
