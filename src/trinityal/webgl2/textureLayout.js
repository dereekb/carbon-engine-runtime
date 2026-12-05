// Source: trinity/trinityal/metal/MetalUtils.mm
//
// The WebGL2 storage of each Carbon pixel format, for Tr2TextureALWebgl2: the
// internal format, format and type of an uncompressed one, and the internal
// format and extension of a compressed one. dx11 needs no table, since a
// PixelFormat value is its DXGI_FORMAT (`Tr2TextureALDx11.cpp:112`); Metal
// maps each one through a table (`MetalUtils.mm:12-122`), as this file does.

import { PixelFormat } from "../../global/consts/renderContext/formats.js";

const F = PixelFormat;

/** WebGL extension names for the compressed families. */
const S3TC = "WEBGL_compressed_texture_s3tc";
const S3TC_SRGB = "WEBGL_compressed_texture_s3tc_srgb";
const RGTC = "EXT_texture_compression_rgtc";
const BPTC = "EXT_texture_compression_bptc";

/**
 * Compressed internal formats, by pixel format: the extension enum values
 * from the WebGL extension registry.
 */
export const COMPRESSED = new Map([
  [ F.PIXEL_FORMAT_BC1_TYPELESS, { internalFormat: 0x83f1, extension: S3TC } ],
  [ F.PIXEL_FORMAT_BC1_UNORM, { internalFormat: 0x83f1, extension: S3TC } ],
  [ F.PIXEL_FORMAT_BC1_UNORM_SRGB, { internalFormat: 0x8c4d, extension: S3TC_SRGB } ],
  [ F.PIXEL_FORMAT_BC2_TYPELESS, { internalFormat: 0x83f2, extension: S3TC } ],
  [ F.PIXEL_FORMAT_BC2_UNORM, { internalFormat: 0x83f2, extension: S3TC } ],
  [ F.PIXEL_FORMAT_BC2_UNORM_SRGB, { internalFormat: 0x8c4e, extension: S3TC_SRGB } ],
  [ F.PIXEL_FORMAT_BC3_TYPELESS, { internalFormat: 0x83f3, extension: S3TC } ],
  [ F.PIXEL_FORMAT_BC3_UNORM, { internalFormat: 0x83f3, extension: S3TC } ],
  [ F.PIXEL_FORMAT_BC3_UNORM_SRGB, { internalFormat: 0x8c4f, extension: S3TC_SRGB } ],
  [ F.PIXEL_FORMAT_BC4_TYPELESS, { internalFormat: 0x8dbb, extension: RGTC } ],
  [ F.PIXEL_FORMAT_BC4_UNORM, { internalFormat: 0x8dbb, extension: RGTC } ],
  [ F.PIXEL_FORMAT_BC4_SNORM, { internalFormat: 0x8dbc, extension: RGTC } ],
  [ F.PIXEL_FORMAT_BC5_TYPELESS, { internalFormat: 0x8dbd, extension: RGTC } ],
  [ F.PIXEL_FORMAT_BC5_UNORM, { internalFormat: 0x8dbd, extension: RGTC } ],
  [ F.PIXEL_FORMAT_BC5_SNORM, { internalFormat: 0x8dbe, extension: RGTC } ],
  [ F.PIXEL_FORMAT_BC6H_TYPELESS, { internalFormat: 0x8e8f, extension: BPTC } ],
  [ F.PIXEL_FORMAT_BC6H_UF16, { internalFormat: 0x8e8f, extension: BPTC } ],
  [ F.PIXEL_FORMAT_BC6H_SF16, { internalFormat: 0x8e8e, extension: BPTC } ],
  [ F.PIXEL_FORMAT_BC7_TYPELESS, { internalFormat: 0x8e8c, extension: BPTC } ],
  [ F.PIXEL_FORMAT_BC7_UNORM, { internalFormat: 0x8e8c, extension: BPTC } ],
  [ F.PIXEL_FORMAT_BC7_UNORM_SRGB, { internalFormat: 0x8e8d, extension: BPTC } ]
]);

/**
 * The WebGL2 layout of an uncompressed pixel format.
 *
 * Typeless formats take the layout their typed members share; a typeless
 * format a depth-stencil texture is made from takes the depth layout (dx11
 * makes such textures typeless so it can view them both ways).
 *
 * @adapted WebGL2 requires EXT_texture_norm16 for Carbon's RGBA16 UNORM;
 *   without it the exact format is unavailable and creation is refused.
 * @param {WebGL2RenderingContext} gl The context whose enums to use.
 * @param {number} format A `PixelFormat` value.
 * @param {boolean} depthStencil Whether the texture is a depth-stencil target.
 * @returns {{internalFormat: number, format: number, type: number, bgra: boolean}|null}
 *   The layout, or null for a format WebGL2 cannot hold.
 */
export function UncompressedLayout(gl, format, depthStencil)
{
  const L = (internalFormat, glFormat, type, bgra = false) => ({ internalFormat, format: glFormat, type, bgra });

  if (depthStencil)
  {
    switch (format)
    {
      case F.PIXEL_FORMAT_D32_FLOAT:
      case F.PIXEL_FORMAT_R32_TYPELESS:
        return L(gl.DEPTH_COMPONENT32F, gl.DEPTH_COMPONENT, gl.FLOAT);
      case F.PIXEL_FORMAT_D24_UNORM_S8_UINT:
      case F.PIXEL_FORMAT_R24G8_TYPELESS:
        return L(gl.DEPTH24_STENCIL8, gl.DEPTH_STENCIL, gl.UNSIGNED_INT_24_8);
      case F.PIXEL_FORMAT_D16_UNORM:
      case F.PIXEL_FORMAT_R16_TYPELESS:
        return L(gl.DEPTH_COMPONENT16, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT);
      case F.PIXEL_FORMAT_D32_FLOAT_S8X24_UINT:
      case F.PIXEL_FORMAT_R32G8X24_TYPELESS:
        return L(gl.DEPTH32F_STENCIL8, gl.DEPTH_STENCIL, gl.FLOAT_32_UNSIGNED_INT_24_8_REV);
      default:
        return null;
    }
  }

  switch (format)
  {
    case F.PIXEL_FORMAT_R32G32B32A32_TYPELESS:
    case F.PIXEL_FORMAT_R32G32B32A32_FLOAT: return L(gl.RGBA32F, gl.RGBA, gl.FLOAT);
    case F.PIXEL_FORMAT_R32G32B32A32_UINT: return L(gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT);
    case F.PIXEL_FORMAT_R32G32B32A32_SINT: return L(gl.RGBA32I, gl.RGBA_INTEGER, gl.INT);
    case F.PIXEL_FORMAT_R32G32B32_TYPELESS:
    case F.PIXEL_FORMAT_R32G32B32_FLOAT: return L(gl.RGB32F, gl.RGB, gl.FLOAT);
    case F.PIXEL_FORMAT_R16G16B16A16_TYPELESS:
    case F.PIXEL_FORMAT_R16G16B16A16_FLOAT: return L(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
    case F.PIXEL_FORMAT_R16G16B16A16_UNORM:
    {
      // Carbon's TAA accumulation uses this exact normalized format
      // (Tr2PostProcessRenderer.cpp:1458-1471). WebGL2 exposes its storage,
      // filtering and renderability through EXT_texture_norm16:
      // https://registry.khronos.org/webgl/extensions/EXT_texture_norm16/
      const norm16 = gl.getExtension("EXT_texture_norm16");
      return norm16 ? L(norm16.RGBA16_EXT, gl.RGBA, gl.UNSIGNED_SHORT) : null;
    }
    case F.PIXEL_FORMAT_R16G16B16A16_UINT: return L(gl.RGBA16UI, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT);
    case F.PIXEL_FORMAT_R16G16B16A16_SINT: return L(gl.RGBA16I, gl.RGBA_INTEGER, gl.SHORT);
    case F.PIXEL_FORMAT_R32G32_TYPELESS:
    case F.PIXEL_FORMAT_R32G32_FLOAT: return L(gl.RG32F, gl.RG, gl.FLOAT);
    case F.PIXEL_FORMAT_R32G32_UINT: return L(gl.RG32UI, gl.RG_INTEGER, gl.UNSIGNED_INT);
    case F.PIXEL_FORMAT_R10G10B10A2_TYPELESS:
    case F.PIXEL_FORMAT_R10G10B10A2_UNORM: return L(gl.RGB10_A2, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV);
    case F.PIXEL_FORMAT_R11G11B10_FLOAT: return L(gl.R11F_G11F_B10F, gl.RGB, gl.UNSIGNED_INT_10F_11F_11F_REV);
    case F.PIXEL_FORMAT_R8G8B8A8_TYPELESS:
    case F.PIXEL_FORMAT_R8G8B8A8_UNORM: return L(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    case F.PIXEL_FORMAT_R8G8B8A8_UNORM_SRGB: return L(gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE);
    case F.PIXEL_FORMAT_R8G8B8A8_UINT: return L(gl.RGBA8UI, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE);
    case F.PIXEL_FORMAT_R8G8B8A8_SNORM: return L(gl.RGBA8_SNORM, gl.RGBA, gl.BYTE);
    case F.PIXEL_FORMAT_R8G8B8A8_SINT: return L(gl.RGBA8I, gl.RGBA_INTEGER, gl.BYTE);
    case F.PIXEL_FORMAT_B8G8R8A8_TYPELESS:
    case F.PIXEL_FORMAT_B8G8R8A8_UNORM:
    case F.PIXEL_FORMAT_B8G8R8X8_TYPELESS:
    case F.PIXEL_FORMAT_B8G8R8X8_UNORM: return L(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, true);
    case F.PIXEL_FORMAT_B8G8R8A8_UNORM_SRGB:
    case F.PIXEL_FORMAT_B8G8R8X8_UNORM_SRGB: return L(gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, true);
    case F.PIXEL_FORMAT_R16G16_TYPELESS:
    case F.PIXEL_FORMAT_R16G16_FLOAT: return L(gl.RG16F, gl.RG, gl.HALF_FLOAT);
    case F.PIXEL_FORMAT_R16G16_UINT: return L(gl.RG16UI, gl.RG_INTEGER, gl.UNSIGNED_SHORT);
    case F.PIXEL_FORMAT_R32_TYPELESS:
    case F.PIXEL_FORMAT_R32_FLOAT: return L(gl.R32F, gl.RED, gl.FLOAT);
    case F.PIXEL_FORMAT_R32_UINT: return L(gl.R32UI, gl.RED_INTEGER, gl.UNSIGNED_INT);
    case F.PIXEL_FORMAT_R32_SINT: return L(gl.R32I, gl.RED_INTEGER, gl.INT);
    case F.PIXEL_FORMAT_R8G8_TYPELESS:
    case F.PIXEL_FORMAT_R8G8_UNORM: return L(gl.RG8, gl.RG, gl.UNSIGNED_BYTE);
    case F.PIXEL_FORMAT_R8G8_UINT: return L(gl.RG8UI, gl.RG_INTEGER, gl.UNSIGNED_BYTE);
    case F.PIXEL_FORMAT_R8G8_SNORM: return L(gl.RG8_SNORM, gl.RG, gl.BYTE);
    case F.PIXEL_FORMAT_R16_TYPELESS:
    case F.PIXEL_FORMAT_R16_FLOAT: return L(gl.R16F, gl.RED, gl.HALF_FLOAT);
    case F.PIXEL_FORMAT_R16_UINT: return L(gl.R16UI, gl.RED_INTEGER, gl.UNSIGNED_SHORT);
    case F.PIXEL_FORMAT_R16_SINT: return L(gl.R16I, gl.RED_INTEGER, gl.SHORT);
    case F.PIXEL_FORMAT_R8_TYPELESS:
    case F.PIXEL_FORMAT_R8_UNORM: return L(gl.R8, gl.RED, gl.UNSIGNED_BYTE);
    case F.PIXEL_FORMAT_R8_UINT: return L(gl.R8UI, gl.RED_INTEGER, gl.UNSIGNED_BYTE);
    case F.PIXEL_FORMAT_R8_SNORM: return L(gl.R8_SNORM, gl.RED, gl.BYTE);
    case F.PIXEL_FORMAT_R8_SINT: return L(gl.R8I, gl.RED_INTEGER, gl.BYTE);
    case F.PIXEL_FORMAT_R9G9B9E5_SHAREDEXP: return L(gl.RGB9_E5, gl.RGB, gl.UNSIGNED_INT_5_9_9_9_REV);
    case F.PIXEL_FORMAT_B5G6R5_UNORM: return L(gl.RGB565, gl.RGB, gl.UNSIGNED_SHORT_5_6_5);
    default: return null;
  }
}
