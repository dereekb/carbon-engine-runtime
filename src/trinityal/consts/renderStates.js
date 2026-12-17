import { blueEnums } from "#enums/CjsBlueEnumRegistry";
// Source: trinity/trinityal/Tr2RenderContextEnum.h (TextureFilter, TextureAddressMode)

export { CullMode, ColorWriteEnable, CompareFunc, FillMode, BlendMode, BlendOperation } from "#resource/consts";

export const TextureFilter = Object.freeze({
    TF_NONE: 0,
    TF_POINT: 1,
    TF_LINEAR: 2,
    TF_ANISOTROPIC: 3,

    /** Or-ed into a filter to select the comparison sampler. */
    TF_COMPARISON: 0x80
});

export const TextureAddressMode = Object.freeze({
    TA_WRAP: 1,
    TA_MIRROR: 2,
    TA_CLAMP: 3,
    TA_BORDER: 4,
    TA_MIRROR_ONCE: 5
});

// Carbon registers neither enum (Tr2RenderContextEnum.h) and gives them no chooser; Tr2SamplerOverride names them, so they are
// registered under the Tr2RenderContextEnum qualifier SwapEffect and PresentInterval use.
blueEnums.Create("trinity.Tr2RenderContextEnum.TextureFilter", TextureFilter);
blueEnums.Create("trinity.Tr2RenderContextEnum.TextureAddressMode", TextureAddressMode);

