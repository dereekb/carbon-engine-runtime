// Source: trinity/trinityal/Tr2RenderContextEnum.h
//   (RenderState, CullMode, ColorWriteEnable, CompareFunc, FillMode, BlendMode,
//    BlendOperation)
//
// The values a render state carries, beside the `RenderState` ids
// that name the states themselves. Shared because the resource
// layer interprets them and every engine layer projects them, so the two must
// agree on one object.
//
// The `*_FORCE_DWORD` padding members are not carried: they are C enum-width
// padding, not vocabulary, and a JavaScript consumer that met one would be
// reading a value Carbon never authors.

/** Sparse D3D-derived render state ids. */
export const RenderState = Object.freeze({
    RS_ZENABLE: 7,
    RS_FILLMODE: 8,
    RS_SHADEMODE: 9,
    RS_ZWRITEENABLE: 14,
    RS_ALPHATESTENABLE: 15,
    RS_LASTPIXEL: 16,
    RS_SRCBLEND: 19,
    RS_DESTBLEND: 20,
    RS_CULLMODE: 22,
    RS_ZFUNC: 23,
    RS_ALPHAREF: 24,
    RS_ALPHAFUNC: 25,
    RS_DITHERENABLE: 26,
    RS_ALPHABLENDENABLE: 27,
    RS_FOGENABLE: 28,
    RS_SPECULARENABLE: 29,
    RS_FOGCOLOR: 34,
    RS_FOGTABLEMODE: 35,
    RS_FOGSTART: 36,
    RS_FOGEND: 37,
    RS_FOGDENSITY: 38,
    RS_RANGEFOGENABLE: 48,
    RS_STENCILENABLE: 52,
    RS_STENCILFAIL: 53,
    RS_STENCILZFAIL: 54,
    RS_STENCILPASS: 55,
    RS_STENCILFUNC: 56,
    RS_STENCILREF: 57,
    RS_STENCILMASK: 58,
    RS_STENCILWRITEMASK: 59,
    RS_TEXTUREFACTOR: 60,
    RS_DEPTH_CLIP_ENABLE: 61,
    RS_WRAP0: 128,
    RS_WRAP1: 129,
    RS_WRAP2: 130,
    RS_WRAP3: 131,
    RS_WRAP4: 132,
    RS_WRAP5: 133,
    RS_WRAP6: 134,
    RS_WRAP7: 135,
    RS_CLIPPING: 136,
    RS_LIGHTING: 137,
    RS_AMBIENT: 139,
    RS_FOGVERTEXMODE: 140,
    RS_COLORVERTEX: 141,
    RS_LOCALVIEWER: 142,
    RS_NORMALIZENORMALS: 143,
    RS_DIFFUSEMATERIALSOURCE: 145,
    RS_SPECULARMATERIALSOURCE: 146,
    RS_AMBIENTMATERIALSOURCE: 147,
    RS_EMISSIVEMATERIALSOURCE: 148,
    RS_VERTEXBLEND: 151,
    RS_CLIPPLANEENABLE: 152,
    RS_POINTSIZE: 154,
    RS_POINTSIZE_MIN: 155,
    RS_POINTSPRITEENABLE: 156,
    RS_POINTSCALEENABLE: 157,
    RS_POINTSCALE_A: 158,
    RS_POINTSCALE_B: 159,
    RS_POINTSCALE_C: 160,
    RS_MULTISAMPLEANTIALIAS: 161,
    RS_MULTISAMPLEMASK: 162,
    RS_PATCHEDGESTYLE: 163,
    RS_DEBUGMONITORTOKEN: 165,
    RS_POINTSIZE_MAX: 166,
    RS_INDEXEDVERTEXBLENDENABLE: 167,
    RS_COLORWRITEENABLE: 168,
    RS_TWEENFACTOR: 170,
    RS_BLENDOP: 171,
    RS_POSITIONDEGREE: 172,
    RS_NORMALDEGREE: 173,
    RS_SLOPESCALEDEPTHBIAS: 175,
    RS_ANTIALIASEDLINEENABLE: 176,
    RS_MINTESSELLATIONLEVEL: 178,
    RS_MAXTESSELLATIONLEVEL: 179,
    RS_ADAPTIVETESS_X: 180,
    RS_ADAPTIVETESS_Y: 181,
    RS_ADAPTIVETESS_Z: 182,
    RS_ADAPTIVETESS_W: 183,
    RS_ENABLEADAPTIVETESSELLATION: 184,
    RS_TWOSIDEDSTENCILMODE: 185,
    RS_CCW_STENCILFAIL: 186,
    RS_CCW_STENCILZFAIL: 187,
    RS_CCW_STENCILPASS: 188,
    RS_CCW_STENCILFUNC: 189,
    RS_COLORWRITEENABLE1: 190,
    RS_COLORWRITEENABLE2: 191,
    RS_COLORWRITEENABLE3: 192,
    RS_BLENDFACTOR: 193,
    RS_SRGBWRITEENABLE: 194,
    RS_DEPTHBIAS: 195,
    RS_WRAP8: 198,
    RS_WRAP9: 199,
    RS_WRAP10: 200,
    RS_WRAP11: 201,
    RS_WRAP12: 202,
    RS_WRAP13: 203,
    RS_WRAP14: 204,
    RS_WRAP15: 205,
    RS_SEPARATEALPHABLENDENABLE: 206,
    RS_SRCBLENDALPHA: 207,
    RS_DESTBLENDALPHA: 208,
    RS_BLENDOPALPHA: 209,
    RS_ZBIAS: 47,
    // RS_SCISSORTESTENABLE: 174 — present in ccpwgl (src/global/constant/d3d.js)
    // but not in Carbon's Tr2RenderContextEnum::RenderState. Kept commented in
    // case a consumer needs the D3D9 scissor-test state later.
    RS_MAX_STATE: 210,
    // C enum-width padding rather than vocabulary, kept to mirror the header.
    // Carbon declares 0x7fffffff; this read 0 until 2026-09-01.
    RS_FORCE_DWORD: 0x7fffffff
});

export const CullMode = Object.freeze({
    CULLMODE_NONE: 1,
    CULLMODE_CW: 2,
    CULLMODE_CCW: 3
});

export const ColorWriteEnable = Object.freeze({
    COLORWRITEENABLE_RED: 1 << 0,
    COLORWRITEENABLE_GREEN: 1 << 1,
    COLORWRITEENABLE_BLUE: 1 << 2,
    COLORWRITEENABLE_ALPHA: 1 << 3
});

export const CompareFunc = Object.freeze({
    CMP_NEVER: 1,
    CMP_LESS: 2,
    CMP_EQUAL: 3,
    CMP_LESSEQUAL: 4,
    CMP_GREATER: 5,
    CMP_NOTEQUAL: 6,
    CMP_GREATEREQUAL: 7,
    CMP_ALWAYS: 8
});

export const FillMode = Object.freeze({
    FM_POINT: 1,
    FM_WIREFRAME: 2,
    FM_SOLID: 3
});

export const BlendMode = Object.freeze({
    BM_ZERO: 1,
    BM_ONE: 2,
    BM_SRCCOLOR: 3,
    BM_INVSRCCOLOR: 4,
    BM_SRCALPHA: 5,
    BM_INVSRCALPHA: 6,
    BM_DESTALPHA: 7,
    BM_INVDESTALPHA: 8,
    BM_DESTCOLOR: 9,
    BM_INVDESTCOLOR: 10,
    BM_SRCALPHASAT: 11,
    BM_BOTHSRCALPHA: 12,
    BM_BOTHINVSRCALPHA: 13,
    BM_BLENDFACTOR: 14,
    BM_INVBLENDFACTOR: 15
});

export const BlendOperation = Object.freeze({
    BO_DISABLE: 0,
    BO_ADD: 1,
    BO_SUBTRACT: 2,
    BO_REVSUBTRACT: 3,
    BO_MIN: 4,
    BO_MAX: 5
});
