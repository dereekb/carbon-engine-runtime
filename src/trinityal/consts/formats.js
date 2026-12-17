import { blueEnums, EnumRegistrationType } from "#enums/CjsBlueEnumRegistry";
import { PixelFormat, TextureType } from "#resource/consts";
// Source: trinity/trinityal/Tr2RenderContextEnum.h:77 (DepthStencilFormat)

export {
    GetBlockByteSize,
    GetBytesPerPixel,
    IsCompressedFormat,
    MakeSrgb,
    PixelFormat,
    PixelFormatFromCanonical,
    TextureType
} from "#resource/consts";

export const DepthStencilFormat = {
    DSFMT_UNKNOWN: 0,
    DSFMT_D24S8: 1,
    DSFMT_D24X8: 2,
    DSFMT_D24FS8: 3,
    DSFMT_D32F: 4,
    DSFMT_D32: 5,
    DSFMT_READABLE: 6,
    DSFMT_AUTO: 7,
    DSFMT_D16_LOCKABLE: 8,
    DSFMT_D15S1: 9,
    DSFMT_D24X4S4: 10,
    DSFMT_D16: 11,
    DSFMT_D32F_LOCKABLE: 12
};


/**
 * Carbon's `ExFlag` (`Tr2RenderContextEnum.h:201-207`): extra creation options.
 *
 * A BITFIELD, and Carbon declares an `operator|` for it. Note the gap - there
 * is no `1 << 2`, and transcribing these as 0,1,2,3 would silently make
 * DRAW_INDIRECT collide with a flag Carbon does not have.
 */
export const ExFlag = Object.freeze({
    EX_NONE: 0,
    EX_CREATE_SHARED: 1,
    EX_BIND_UNORDERED_ACCESS: 2,
    EX_DRAW_INDIRECT: 8
});

/**
 * Maps a depth-stencil format to the pixel format a texture is created with.
 *
 * Carbon `Tr2RenderContextEnum::ConvertDepthStencilFormat`
 * (`Tr2RenderContextEnum.cpp:177-193`). It lives beside the two enums it maps
 * between rather than on any one caller: `Tr2DepthStencil` needs it and so does
 * Metal's upscaling path, and a second copy is how two tables drift.
 *
 * AUTO AND READABLE RESOLVE TO D24S8, which is Carbon's choice rather than an
 * inference - they share a case with the explicit D24 formats. Anything else,
 * including the lockable D15S1 and D24X4S4 that no backend here creates,
 * resolves to UNKNOWN, and a texture create refuses it.
 *
 * @param {number} format A `DepthStencilFormat` value.
 * @returns {number} A `PixelFormat` value.
 */
export function ConvertDepthStencilFormat(format)
{
    switch (format)
    {
        case DepthStencilFormat.DSFMT_D24S8:
        case DepthStencilFormat.DSFMT_D24X8:
        case DepthStencilFormat.DSFMT_AUTO:
        case DepthStencilFormat.DSFMT_READABLE:
        case DepthStencilFormat.DSFMT_D24FS8:
            return PixelFormat.PIXEL_FORMAT_D24_UNORM_S8_UINT;

        case DepthStencilFormat.DSFMT_D16:
        case DepthStencilFormat.DSFMT_D16_LOCKABLE:
            return PixelFormat.PIXEL_FORMAT_D16_UNORM;

        case DepthStencilFormat.DSFMT_D32:
        case DepthStencilFormat.DSFMT_D32F:
        case DepthStencilFormat.DSFMT_D32F_LOCKABLE:
            return PixelFormat.PIXEL_FORMAT_D32_FLOAT;

        default:
            return PixelFormat.PIXEL_FORMAT_UNKNOWN;
    }
}

// Tr2RenderContext_Blue.cpp builds these two choosers with macros: VAL( x ) is
// { #x, PIXEL_FORMAT_##x, #x } (:139) and DS_ITEM( x ) is
// { #x, DSFMT_##x, #x " depthStencil format" } (:66). The names below are
// Carbon's, in Carbon's order.
const PIXEL_FORMAT_CHOOSER = [
  "UNKNOWN", "R32G32B32A32_TYPELESS", "R32G32B32A32_FLOAT", "R32G32B32A32_UINT", "R32G32B32A32_SINT", "R32G32B32_TYPELESS",
  "R32G32B32_FLOAT", "R32G32B32_UINT", "R32G32B32_SINT", "R16G16B16A16_TYPELESS", "R16G16B16A16_FLOAT", "R16G16B16A16_UNORM",
  "R16G16B16A16_UINT", "R16G16B16A16_SNORM", "R16G16B16A16_SINT", "R32G32_TYPELESS", "R32G32_FLOAT", "R32G32_UINT",
  "R32G32_SINT", "R32G8X24_TYPELESS", "D32_FLOAT_S8X24_UINT", "R32_FLOAT_X8X24_TYPELESS", "X32_TYPELESS_G8X24_UINT", "R10G10B10A2_TYPELESS",
  "R10G10B10A2_UNORM", "R10G10B10A2_UINT", "R11G11B10_FLOAT", "R8G8B8A8_TYPELESS", "R8G8B8A8_UNORM", "R8G8B8A8_UNORM_SRGB",
  "R8G8B8A8_UINT", "R8G8B8A8_SNORM", "R8G8B8A8_SINT", "R16G16_TYPELESS", "R16G16_FLOAT", "R16G16_UNORM",
  "R16G16_UINT", "R16G16_SNORM", "R16G16_SINT", "R32_TYPELESS", "D32_FLOAT", "R32_FLOAT",
  "R32_UINT", "R32_SINT", "R24G8_TYPELESS", "D24_UNORM_S8_UINT", "R24_UNORM_X8_TYPELESS", "X24_TYPELESS_G8_UINT",
  "R8G8_TYPELESS", "R8G8_UNORM", "R8G8_UINT", "R8G8_SNORM", "R8G8_SINT", "R16_TYPELESS",
  "R16_FLOAT", "D16_UNORM", "R16_UNORM", "R16_UINT", "R16_SNORM", "R16_SINT",
  "R8_TYPELESS", "R8_UNORM", "R8_UINT", "R8_SNORM", "R8_SINT", "A8_UNORM",
  "R1_UNORM", "R9G9B9E5_SHAREDEXP", "R8G8_B8G8_UNORM", "G8R8_G8B8_UNORM", "BC1_TYPELESS", "BC1_UNORM",
  "BC1_UNORM_SRGB", "BC2_TYPELESS", "BC2_UNORM", "BC2_UNORM_SRGB", "BC3_TYPELESS", "BC3_UNORM",
  "BC3_UNORM_SRGB", "BC4_TYPELESS", "BC4_UNORM", "BC4_SNORM", "BC5_TYPELESS", "BC5_UNORM",
  "BC5_SNORM", "B5G6R5_UNORM", "B5G5R5A1_UNORM", "B8G8R8A8_UNORM", "B8G8R8X8_UNORM", "R10G10B10_XR_BIAS_A2_UNORM",
  "B8G8R8A8_TYPELESS", "B8G8R8A8_UNORM_SRGB", "B8G8R8X8_TYPELESS", "B8G8R8X8_UNORM_SRGB", "BC6H_TYPELESS", "BC6H_UF16",
  "BC6H_SF16", "BC7_TYPELESS", "BC7_UNORM", "BC7_UNORM_SRGB"
];

// Carbon lists D24FS8 twice (Tr2RenderContext_Blue.cpp:70,82): a quirk, kept.
const DEPTH_STENCIL_FORMAT_CHOOSER = [
  "D24S8", "D24X8", "D24FS8", "D32F", "D32", "READABLE", "AUTO",
  "D16_LOCKABLE", "D15S1", "D24X4S4", "D16", "D32F_LOCKABLE", "D24FS8"
];

// Definition-site Blue registration preserves Carbon chooser order and exposure.
// ImageIO declares the type; Trinity registers it (Tr2RenderContext_Blue.cpp:244).
// Source: imageio/include/PixelFormat.h
blueEnums.Create("trinity.ImageIO.PixelFormat", PixelFormat, {
  exposedName: "PIXEL_FORMAT", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: PIXEL_FORMAT_CHOOSER.map(name => ({ name, value: PixelFormat["PIXEL_FORMAT_" + name], description: name }))
});
// Registered as Carbon registers it (trinity/trinity/Tr2RenderContext_Blue.cpp:88).
blueEnums.Create("trinity.Tr2RenderContextEnum.DepthStencilFormat", DepthStencilFormat, {
  exposedName: "DEPTH_STENCIL_FORMAT", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: DEPTH_STENCIL_FORMAT_CHOOSER.map(name => ({ name, value: DepthStencilFormat["DSFMT_" + name], description: name + " depthStencil format" }))
});
// ImageIO declares the type; Trinity registers it (Tr2RenderContext_Blue.cpp:103).
// Source: imageio/include/TextureType.h
blueEnums.Create("trinity.ImageIO.TextureType", TextureType, {
  exposedName: "TEXTURE_TYPE", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "TEX_TYPE_1D", value: TextureType.TEX_TYPE_1D, description: "1D texture" },
    { name: "TEX_TYPE_2D", value: TextureType.TEX_TYPE_2D, description: "2D texture" },
    { name: "TEX_TYPE_3D", value: TextureType.TEX_TYPE_3D, description: "3D texture" },
    { name: "TEX_TYPE_CUBE", value: TextureType.TEX_TYPE_CUBE, description: "Cube texture" },
    { name: "TEX_TYPE_INVALID", value: TextureType.TEX_TYPE_INVALID, description: "Invalid texture" }
  ]
});
