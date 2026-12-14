/*
 * Our JavaScript port of bc7enc.c, a BC7 block encoder using modes 1 and 6 for
 * opaque blocks and modes 5, 6 and 7 for blocks with alpha.
 * Upstream: https://github.com/richgel999/bc7enc, commit f66c2e489b07138f2673a2fb3d27c1aa1d565c48.
 * bc7enc.c SHA256: 817bfa5d30a2c4702e8c387ebb5a69398034c95905f580a6b8cd4261da901058.
 * bc7enc.c is available under two licences; this port takes ALTERNATIVE A:
 *
 * ALTERNATIVE A - MIT License
 * Copyright(c) 2020 Richard Geldreich, Jr.
 * Permission is hereby granted, free of charge, to any person obtaining a copy of
 * this software and associated documentation files(the "Software"), to deal in
 * the Software without restriction, including without limitation the rights to
 * use, copy, modify, merge, publish, distribute, sublicense, and / or sell copies
 * of the Software, and to permit persons to whom the Software is furnished to do
 * so, subject to the following conditions :
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

// Numerics. bc7enc.c computes in single precision. Every float operation here
// is rounded with Math.fround (f32), intermediate products included, which is
// what a C build evaluating float in single precision without FMA contraction
// computes (FLT_EVAL_METHOD 0, the x64 SSE default): one +, -, *, / or sqrt of
// floats, done in double and rounded once to float, is the float result.
// Stores into a Float32Array round in the same way without a call. Integer
// arithmetic keeps its C types: uint32 products wrap with Math.imul and >>> 0,
// int shifts use >>, uint8 stores go through Uint8Array. uint64 error totals
// are doubles, exact below 2^53, far above any block's error.
//
// Allocation. The C keeps its work structs on the stack; here each one is a
// typed array or object built once at module load and reused for every block,
// and functions that return a struct by value write into an out argument.
// A C pointer into an array becomes the array plus a byte offset.

const f32 = Math.fround;

const UINT32_MAX = 0xffffffff;
// UINT64_MAX (2^64 - 1) is 2^64 as a double. bc7enc only uses it as the
// "no solution yet" sentinel, which every real error total is far below.
const UINT64_MAX = 2 ** 64;

const BC7ENC_BLOCK_SIZE = 16;
const BC7ENC_MAX_PARTITIONS1 = 64;

/**
 * Parameters of one bc7enc_compress_block call (bc7enc_compress_block_params).
 *
 * @typedef {object} Bc7encCompressBlockParams
 * @property {number} maxPartitionsMode Mode 1 partitions to scan, 0 (disables mode 1) to 64.
 * @property {Uint32Array} weights Relative RGBA, or YCbCrA when perceptual, error weights.
 * @property {number} uberLevel 0 to 4; higher is slower and better.
 * @property {boolean} perceptual Whether colour error is measured in YCbCr rather than RGB.
 * @property {boolean} tryLeastSquares Whether to refine endpoints by least squares.
 * @property {boolean} modePartitionEstimationFilterbank Whether the mode 1/7 partition estimate skips patterns its key partitions do not predict.
 * @property {boolean} useMode5ForAlpha Whether alpha blocks try mode 5.
 * @property {boolean} useMode7ForAlpha Whether alpha blocks try mode 7.
 */

/**
 * Inputs of one colour cell (partition subset) compression (color_cell_compressor_params).
 *
 * @typedef {object} ColorCellCompressorParams
 * @property {number} numPixels Texels in the cell.
 * @property {Uint8Array} pPixels The cell's RGBA texels, four bytes each.
 * @property {number} numSelectorWeights Selector count, 4, 8 or 16.
 * @property {Uint32Array} pSelectorWeights 6-bit interpolation weight per selector.
 * @property {Float32Array} pSelectorWeightsx Four least-squares constants per selector.
 * @property {number} compBits Endpoint bits per component, without the p-bit.
 * @property {Uint32Array} weights Integer RGBA error weights.
 * @property {boolean} hasAlpha Whether alpha is encoded with the colour.
 * @property {boolean} hasPbits Whether endpoints carry p-bits.
 * @property {boolean} endpointsSharePbit Whether both endpoints share one p-bit.
 * @property {boolean} perceptual Whether colour error is measured in YCbCr.
 */

/**
 * Best solution found for one colour cell (color_cell_compressor_results).
 *
 * @typedef {object} ColorCellCompressorResults
 * @property {number} bestOverallErr Error of the best solution, or UINT64_MAX.
 * @property {Uint8Array} lowEndpoint Quantised low endpoint, RGBA.
 * @property {Uint8Array} highEndpoint Quantised high endpoint, RGBA.
 * @property {Uint32Array} pbits Low and high endpoint p-bits.
 * @property {Uint8Array} pSelectors Selector per texel of the best solution.
 * @property {Uint8Array} pSelectorsTemp Scratch selectors for the solution being evaluated.
 */

/**
 * Everything encode_bc7_block packs (bc7_optimization_results).
 *
 * @typedef {object} Bc7OptimizationResults
 * @property {number} mode BC7 mode.
 * @property {number} partition Partition pattern.
 * @property {Uint8Array} selectors Colour selector per texel.
 * @property {Uint8Array} alphaSelectors Alpha selector per texel (modes 4 and 5).
 * @property {Uint8Array[]} low Low endpoint per subset, RGBA.
 * @property {Uint8Array[]} high High endpoint per subset, RGBA.
 * @property {Uint32Array[]} pbits Low and high p-bit per subset.
 * @property {number} rotation Channel rotation (modes 4 and 5).
 * @property {number} indexSelector Index selection bit (mode 4).
 */

// Helpers

/**
 * clampi.
 *
 * @param {number} value Value.
 * @param {number} low Lower bound.
 * @param {number} high Upper bound.
 * @returns {number} The clamped value.
 */
function clampi(value, low, high)
{
    if (value < low) value = low;
    else if (value > high) value = high;
    return value;
}

/**
 * clampf; a NaN passes through, as in the C.
 *
 * @param {number} value Value.
 * @param {number} low Lower bound.
 * @param {number} high Upper bound.
 * @returns {number} The clamped value.
 */
function clampf(value, low, high)
{
    if (value < low) value = low;
    else if (value > high) value = high;
    return value;
}

/**
 * saturate.
 *
 * @param {number} value Value.
 * @returns {number} The value clamped to 0..1.
 */
function saturate(value)
{
    return clampf(value, 0, 1);
}

/**
 * minimumu.
 *
 * @param {number} a First value.
 * @param {number} b Second value.
 * @returns {number} The smaller value.
 */
function minimumu(a, b)
{
    return (a < b) ? a : b;
}

/**
 * minimumf.
 *
 * @param {number} a First value.
 * @param {number} b Second value.
 * @returns {number} `a` when `a < b`, otherwise `b`.
 */
function minimumf(a, b)
{
    return (a < b) ? a : b;
}

/**
 * maximumu.
 *
 * @param {number} a First value.
 * @param {number} b Second value.
 * @returns {number} The larger value.
 */
function maximumu(a, b)
{
    return (a > b) ? a : b;
}

/**
 * maximumf.
 *
 * @param {number} a First value.
 * @param {number} b Second value.
 * @returns {number} `a` when `a > b`, otherwise `b`.
 */
function maximumf(a, b)
{
    return (a > b) ? a : b;
}

/**
 * squarei.
 *
 * @param {number} i Integer.
 * @returns {number} `i * i`.
 */
function squarei(i)
{
    return i * i;
}

/**
 * squaref.
 *
 * @param {number} i Float.
 * @returns {number} `i * i`, rounded to float.
 */
function squaref(i)
{
    return f32(i * i);
}

/**
 * iabs32.
 *
 * @param {number} v int32 value.
 * @returns {number} Its absolute value.
 */
function iabs32(v)
{
    const msk = v >> 31;
    return (v ^ msk) - msk;
}

/**
 * The C `(int)` cast of a float. Truncates toward zero; for a value outside
 * the int range, or NaN, the C is undefined and x86 cvttss2si/cvttsd2si
 * return INT32_MIN, which this reproduces.
 *
 * @param {number} value Float value.
 * @returns {number} The int32 result.
 */
function floatToInt32(value)
{
    return (value > -2147483649 && value < 2147483648) ? value | 0 : -2147483648;
}

// color_quad_u8 is a Uint8Array of four bytes (or four bytes at an offset of a
// larger array); vec4F is a Float32Array of four floats.

/**
 * color_quad_u8_set_clamped.
 *
 * @param {Uint8Array} pRes Destination quad.
 * @param {number} r Red.
 * @param {number} g Green.
 * @param {number} b Blue.
 * @param {number} a Alpha.
 * @returns {Uint8Array} `pRes`.
 */
function colorQuadU8SetClamped(pRes, r, g, b, a)
{
    pRes[0] = clampi(r, 0, 255);
    pRes[1] = clampi(g, 0, 255);
    pRes[2] = clampi(b, 0, 255);
    pRes[3] = clampi(a, 0, 255);
    return pRes;
}

/**
 * color_quad_u8_set.
 *
 * @param {Uint8Array} pRes Destination quad.
 * @param {number} r Red.
 * @param {number} g Green.
 * @param {number} b Blue.
 * @param {number} a Alpha.
 * @returns {Uint8Array} `pRes`.
 */
function colorQuadU8Set(pRes, r, g, b, a)
{
    pRes[0] = r;
    pRes[1] = g;
    pRes[2] = b;
    pRes[3] = a;
    return pRes;
}

/**
 * color_quad_u8_notequals.
 *
 * @param {Uint8Array} pLHS First quad.
 * @param {Uint8Array} pRHS Second quad.
 * @returns {boolean} Whether any component differs.
 */
function colorQuadU8Notequals(pLHS, pRHS)
{
    return (pLHS[0] !== pRHS[0]) || (pLHS[1] !== pRHS[1]) || (pLHS[2] !== pRHS[2]) || (pLHS[3] !== pRHS[3]);
}

/**
 * vec4F_set_scalar.
 *
 * @param {Float32Array} pV Destination vector.
 * @param {number} x Value for every component.
 * @returns {Float32Array} `pV`.
 */
function vec4FSetScalar(pV, x)
{
    pV[0] = x;
    pV[1] = x;
    pV[2] = x;
    pV[3] = x;
    return pV;
}

/**
 * vec4F_set.
 *
 * @param {Float32Array} pV Destination vector.
 * @param {number} x First component.
 * @param {number} y Second component.
 * @param {number} z Third component.
 * @param {number} w Fourth component.
 * @returns {Float32Array} `pV`.
 */
function vec4FSet(pV, x, y, z, w)
{
    pV[0] = x;
    pV[1] = y;
    pV[2] = z;
    pV[3] = w;
    return pV;
}

/**
 * vec4F_saturate_in_place.
 *
 * @param {Float32Array} pV Vector.
 * @returns {Float32Array} `pV`, each component clamped to 0..1.
 */
function vec4FSaturateInPlace(pV)
{
    pV[0] = saturate(pV[0]);
    pV[1] = saturate(pV[1]);
    pV[2] = saturate(pV[2]);
    pV[3] = saturate(pV[3]);
    return pV;
}

/**
 * vec4F_saturate, writing into `res` rather than returning by value.
 *
 * @param {Float32Array} res Destination vector.
 * @param {Float32Array} pV Source vector.
 * @returns {Float32Array} `res`.
 */
function vec4FSaturate(res, pV)
{
    res[0] = saturate(pV[0]);
    res[1] = saturate(pV[1]);
    res[2] = saturate(pV[2]);
    res[3] = saturate(pV[3]);
    return res;
}

/**
 * vec4F_from_color, writing into `res`.
 *
 * @param {Float32Array} res Destination vector.
 * @param {Uint8Array} pC Colour array.
 * @param {number} c Byte offset of the colour in `pC`.
 * @returns {Float32Array} `res`.
 */
function vec4FFromColor(res, pC, c)
{
    return vec4FSet(res, pC[c], pC[c + 1], pC[c + 2], pC[c + 3]);
}

/**
 * vec4F_add, writing into `res` (which may alias an operand).
 *
 * @param {Float32Array} res Destination vector.
 * @param {Float32Array} pLHS Left vector.
 * @param {Float32Array} pRHS Right vector.
 * @returns {Float32Array} `res`.
 */
function vec4FAdd(res, pLHS, pRHS)
{
    return vec4FSet(res, pLHS[0] + pRHS[0], pLHS[1] + pRHS[1], pLHS[2] + pRHS[2], pLHS[3] + pRHS[3]);
}

/**
 * vec4F_sub, writing into `res` (which may alias an operand).
 *
 * @param {Float32Array} res Destination vector.
 * @param {Float32Array} pLHS Left vector.
 * @param {Float32Array} pRHS Right vector.
 * @returns {Float32Array} `res`.
 */
function vec4FSub(res, pLHS, pRHS)
{
    return vec4FSet(res, pLHS[0] - pRHS[0], pLHS[1] - pRHS[1], pLHS[2] - pRHS[2], pLHS[3] - pRHS[3]);
}

/**
 * vec4F_dot, summed left to right in float.
 *
 * @param {Float32Array} pLHS Left vector.
 * @param {Float32Array} pRHS Right vector.
 * @returns {number} The float dot product.
 */
function vec4FDot(pLHS, pRHS)
{
    return f32(f32(f32(f32(pLHS[0] * pRHS[0]) + f32(pLHS[1] * pRHS[1])) + f32(pLHS[2] * pRHS[2])) + f32(pLHS[3] * pRHS[3]));
}

/**
 * vec4F_mul, writing into `res` (which may alias `pLHS`).
 *
 * @param {Float32Array} res Destination vector.
 * @param {Float32Array} pLHS Vector.
 * @param {number} s Float scale.
 * @returns {Float32Array} `res`.
 */
function vec4FMul(res, pLHS, s)
{
    return vec4FSet(res, pLHS[0] * s, pLHS[1] * s, pLHS[2] * s, pLHS[3] * s);
}

/**
 * vec4F_normalize_in_place.
 *
 * @param {Float32Array} pV Vector.
 * @returns {Float32Array} `pV`, normalised unless it is zero.
 */
function vec4FNormalizeInPlace(pV)
{
    let s = vec4FDot(pV, pV);
    if (s !== 0)
    {
        // sqrtf: the double square root of a float, rounded to float, is sqrtf's result.
        s = f32(1 / f32(Math.sqrt(s)));
        pV[0] *= s;
        pV[1] *= s;
        pV[2] *= s;
        pV[3] *= s;
    }
    return pV;
}

// Various BC7 tables
const gBc7Weights2 = new Uint32Array([ 0, 21, 43, 64 ]); // alloc: built once at module load
const gBc7Weights3 = new Uint32Array([ 0, 9, 18, 27, 37, 46, 55, 64 ]); // alloc: built once at module load
const gBc7Weights4 = new Uint32Array([ 0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64 ]); // alloc: built once at module load
// Precomputed weight constants used during least fit determination. For each entry in g_bc7_weights[]: w * w, (1.0f - w) * w, (1.0f - w) * (1.0f - w), w
const gBc7Weights2x = new Float32Array([ // alloc: built once at module load
    0.000000, 0.000000, 1.000000, 0.000000,
    0.107666, 0.220459, 0.451416, 0.328125,
    0.451416, 0.220459, 0.107666, 0.671875,
    1.000000, 0.000000, 0.000000, 1.000000
]);
const gBc7Weights3x = new Float32Array([ // alloc: built once at module load
    0.000000, 0.000000, 1.000000, 0.000000,
    0.019775, 0.120850, 0.738525, 0.140625,
    0.079102, 0.202148, 0.516602, 0.281250,
    0.177979, 0.243896, 0.334229, 0.421875,
    0.334229, 0.243896, 0.177979, 0.578125,
    0.516602, 0.202148, 0.079102, 0.718750,
    0.738525, 0.120850, 0.019775, 0.859375,
    1.000000, 0.000000, 0.000000, 1.000000
]);
const gBc7Weights4x = new Float32Array([ // alloc: built once at module load
    0.000000, 0.000000, 1.000000, 0.000000,
    0.003906, 0.058594, 0.878906, 0.062500,
    0.019775, 0.120850, 0.738525, 0.140625,
    0.041260, 0.161865, 0.635010, 0.203125,
    0.070557, 0.195068, 0.539307, 0.265625,
    0.107666, 0.220459, 0.451416, 0.328125,
    0.165039, 0.241211, 0.352539, 0.406250,
    0.219727, 0.249023, 0.282227, 0.468750,
    0.282227, 0.249023, 0.219727, 0.531250,
    0.352539, 0.241211, 0.165039, 0.593750,
    0.451416, 0.220459, 0.107666, 0.671875,
    0.539307, 0.195068, 0.070557, 0.734375,
    0.635010, 0.161865, 0.041260, 0.796875,
    0.738525, 0.120850, 0.019775, 0.859375,
    0.878906, 0.058594, 0.003906, 0.937500,
    1.000000, 0.000000, 0.000000, 1.000000
]);

const gBc7Partition1 = new Uint8Array(16); // alloc: built once at module load
const gBc7Partition2 = new Uint8Array([ // alloc: built once at module load
    0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1,
    0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1,
    0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1,
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1,
    0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1,
    0, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1,
    0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1,
    0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 1,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 1,
    0, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
    0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1, 1, 1, 1,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 1,
    0, 0, 0, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
    0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1,
    0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1,
    0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 0, 1, 1, 1, 1,
    0, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 0,
    0, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0,
    0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 1, 1, 1, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0,
    0, 1, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 1,
    0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0,
    0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0,
    0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0,
    0, 0, 1, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 0, 0,
    0, 0, 0, 1, 0, 1, 1, 1, 1, 1, 1, 0, 1, 0, 0, 0,
    0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0,
    0, 1, 1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 1, 1, 0,
    0, 0, 1, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 1, 0, 0,
    0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1,
    0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1,
    0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0,
    0, 0, 1, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0,
    0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0,
    0, 1, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1, 0,
    0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1,
    0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 1,
    0, 1, 1, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 1, 0,
    0, 0, 0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 0, 0, 0,
    0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 0,
    0, 0, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 1, 0, 0,
    0, 1, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0,
    0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1,
    0, 1, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1,
    0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0,
    0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0,
    0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0,
    0, 0, 0, 0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0,
    0, 1, 1, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1,
    0, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 0, 1, 0, 0, 1,
    0, 1, 1, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0,
    0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 0,
    0, 1, 1, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1,
    0, 1, 1, 0, 0, 0, 1, 1, 0, 0, 1, 1, 1, 0, 0, 1,
    0, 1, 1, 1, 1, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1,
    0, 0, 0, 1, 1, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1,
    0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1,
    0, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0,
    0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0,
    0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 0, 1, 1, 1
]);

const gBc7Partition3 = new Uint8Array([ // alloc: built once at module load
    0, 0, 1, 1, 0, 0, 1, 1, 0, 2, 2, 1, 2, 2, 2, 2,
    0, 0, 0, 1, 0, 0, 1, 1, 2, 2, 1, 1, 2, 2, 2, 1,
    0, 0, 0, 0, 2, 0, 0, 1, 2, 2, 1, 1, 2, 2, 1, 1,
    0, 2, 2, 2, 0, 0, 2, 2, 0, 0, 1, 1, 0, 1, 1, 1,
    0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 2, 1, 1, 2, 2,
    0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 2, 2, 0, 0, 2, 2,
    0, 0, 2, 2, 0, 0, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1,
    0, 0, 1, 1, 0, 0, 1, 1, 2, 2, 1, 1, 2, 2, 1, 1,
    0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2,
    0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2,
    0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2,
    0, 0, 1, 2, 0, 0, 1, 2, 0, 0, 1, 2, 0, 0, 1, 2,
    0, 1, 1, 2, 0, 1, 1, 2, 0, 1, 1, 2, 0, 1, 1, 2,
    0, 1, 2, 2, 0, 1, 2, 2, 0, 1, 2, 2, 0, 1, 2, 2,
    0, 0, 1, 1, 0, 1, 1, 2, 1, 1, 2, 2, 1, 2, 2, 2,
    0, 0, 1, 1, 2, 0, 0, 1, 2, 2, 0, 0, 2, 2, 2, 0,
    0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 2, 1, 1, 2, 2,
    0, 1, 1, 1, 0, 0, 1, 1, 2, 0, 0, 1, 2, 2, 0, 0,
    0, 0, 0, 0, 1, 1, 2, 2, 1, 1, 2, 2, 1, 1, 2, 2,
    0, 0, 2, 2, 0, 0, 2, 2, 0, 0, 2, 2, 1, 1, 1, 1,
    0, 1, 1, 1, 0, 1, 1, 1, 0, 2, 2, 2, 0, 2, 2, 2,
    0, 0, 0, 1, 0, 0, 0, 1, 2, 2, 2, 1, 2, 2, 2, 1,
    0, 0, 0, 0, 0, 0, 1, 1, 0, 1, 2, 2, 0, 1, 2, 2,
    0, 0, 0, 0, 1, 1, 0, 0, 2, 2, 1, 0, 2, 2, 1, 0,
    0, 1, 2, 2, 0, 1, 2, 2, 0, 0, 1, 1, 0, 0, 0, 0,
    0, 0, 1, 2, 0, 0, 1, 2, 1, 1, 2, 2, 2, 2, 2, 2,
    0, 1, 1, 0, 1, 2, 2, 1, 1, 2, 2, 1, 0, 1, 1, 0,
    0, 0, 0, 0, 0, 1, 1, 0, 1, 2, 2, 1, 1, 2, 2, 1,
    0, 0, 2, 2, 1, 1, 0, 2, 1, 1, 0, 2, 0, 0, 2, 2,
    0, 1, 1, 0, 0, 1, 1, 0, 2, 0, 0, 2, 2, 2, 2, 2,
    0, 0, 1, 1, 0, 1, 2, 2, 0, 1, 2, 2, 0, 0, 1, 1,
    0, 0, 0, 0, 2, 0, 0, 0, 2, 2, 1, 1, 2, 2, 2, 1,
    0, 0, 0, 0, 0, 0, 0, 2, 1, 1, 2, 2, 1, 2, 2, 2,
    0, 2, 2, 2, 0, 0, 2, 2, 0, 0, 1, 2, 0, 0, 1, 1,
    0, 0, 1, 1, 0, 0, 1, 2, 0, 0, 2, 2, 0, 2, 2, 2,
    0, 1, 2, 0, 0, 1, 2, 0, 0, 1, 2, 0, 0, 1, 2, 0,
    0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 0, 0, 0, 0,
    0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0,
    0, 1, 2, 0, 2, 0, 1, 2, 1, 2, 0, 1, 0, 1, 2, 0,
    0, 0, 1, 1, 2, 2, 0, 0, 1, 1, 2, 2, 0, 0, 1, 1,
    0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 0, 0, 0, 0, 1, 1,
    0, 1, 0, 1, 0, 1, 0, 1, 2, 2, 2, 2, 2, 2, 2, 2,
    0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 2, 1, 2, 1, 2, 1,
    0, 0, 2, 2, 1, 1, 2, 2, 0, 0, 2, 2, 1, 1, 2, 2,
    0, 0, 2, 2, 0, 0, 1, 1, 0, 0, 2, 2, 0, 0, 1, 1,
    0, 2, 2, 0, 1, 2, 2, 1, 0, 2, 2, 0, 1, 2, 2, 1,
    0, 1, 0, 1, 2, 2, 2, 2, 2, 2, 2, 2, 0, 1, 0, 1,
    0, 0, 0, 0, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1,
    0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 2, 2, 2, 2,
    0, 2, 2, 2, 0, 1, 1, 1, 0, 2, 2, 2, 0, 1, 1, 1,
    0, 0, 0, 2, 1, 1, 1, 2, 0, 0, 0, 2, 1, 1, 1, 2,
    0, 0, 0, 0, 2, 1, 1, 2, 2, 1, 1, 2, 2, 1, 1, 2,
    0, 2, 2, 2, 0, 1, 1, 1, 0, 1, 1, 1, 0, 2, 2, 2,
    0, 0, 0, 2, 1, 1, 1, 2, 1, 1, 1, 2, 0, 0, 0, 2,
    0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 2, 2, 2, 2,
    0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 1, 2, 2, 1, 1, 2,
    0, 1, 1, 0, 0, 1, 1, 0, 2, 2, 2, 2, 2, 2, 2, 2,
    0, 0, 2, 2, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 2, 2,
    0, 0, 2, 2, 1, 1, 2, 2, 1, 1, 2, 2, 0, 0, 2, 2,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 1, 2,
    0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 1,
    0, 2, 2, 2, 1, 2, 2, 2, 0, 2, 2, 2, 1, 2, 2, 2,
    0, 1, 0, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2,
    0, 1, 1, 1, 2, 0, 1, 1, 2, 2, 0, 1, 2, 2, 2, 0
]);

const gBc7TableAnchorIndexThirdSubset1 = new Uint8Array([ // alloc: built once at module load
    3, 3, 15, 15, 8, 3, 15, 15,
    8, 8, 6, 6, 6, 5, 3, 3,
    3, 3, 8, 15, 3, 3, 6, 10,
    5, 8, 8, 6, 8, 5, 15, 15,
    8, 15, 3, 5, 6, 10, 8, 15,
    15, 3, 15, 5, 15, 15, 15, 15,
    3, 15, 5, 5, 5, 8, 5, 10,
    5, 10, 8, 13, 15, 12, 3, 3
]);

const gBc7TableAnchorIndexThirdSubset2 = new Uint8Array([ // alloc: built once at module load
    15, 8, 8, 3, 15, 15, 3, 8,
    15, 15, 15, 15, 15, 15, 15, 8,
    15, 8, 15, 3, 15, 8, 15, 8,
    3, 15, 6, 10, 15, 15, 10, 8,
    15, 3, 15, 10, 10, 8, 9, 10,
    6, 15, 8, 15, 3, 6, 6, 8,
    15, 3, 15, 15, 15, 15, 15, 15,
    15, 15, 15, 15, 3, 15, 15, 8
]);

const gBc7TableAnchorIndexSecondSubset = new Uint8Array([ // alloc: built once at module load
    15, 15, 15, 15, 15, 15, 15, 15,
    15, 15, 15, 15, 15, 15, 15, 15,
    15, 2, 8, 2, 2, 8, 8, 15,
    2, 8, 2, 2, 8, 8, 2, 2,
    15, 15, 6, 8, 2, 8, 15, 15,
    2, 8, 2, 2, 2, 15, 15, 6,
    6, 2, 6, 8, 15, 15, 2, 2,
    15, 15, 15, 15, 15, 2, 2, 15
]);
const gBc7NumSubsets = new Uint8Array([ 3, 2, 3, 2, 1, 1, 1, 2 ]); // alloc: built once at module load
const gBc7PartitionBits = new Uint8Array([ 4, 6, 6, 6, 0, 0, 0, 6 ]); // alloc: built once at module load
const gBc7ColorIndexBitcount = new Uint8Array([ 3, 3, 2, 2, 2, 2, 4, 2 ]); // alloc: built once at module load

/**
 * get_bc7_color_index_size.
 *
 * @param {number} mode BC7 mode.
 * @param {number} indexSelectionBit Index selection bit.
 * @returns {number} Colour index bits.
 */
function getBc7ColorIndexSize(mode, indexSelectionBit)
{
    return gBc7ColorIndexBitcount[mode] + indexSelectionBit;
}

const gBc7AlphaIndexBitcount = new Uint8Array([ 0, 0, 0, 0, 3, 2, 4, 2 ]); // alloc: built once at module load

/**
 * get_bc7_alpha_index_size.
 *
 * @param {number} mode BC7 mode.
 * @param {number} indexSelectionBit Index selection bit.
 * @returns {number} Alpha index bits.
 */
function getBc7AlphaIndexSize(mode, indexSelectionBit)
{
    return gBc7AlphaIndexBitcount[mode] - indexSelectionBit;
}

const gBc7ModeHasPBits = new Uint8Array([ 1, 1, 0, 1, 0, 0, 1, 1 ]); // alloc: built once at module load
const gBc7ModeHasSharedPBits = new Uint8Array([ 0, 1, 0, 0, 0, 0, 0, 0 ]); // alloc: built once at module load
const gBc7ColorPrecisionTable = new Uint8Array([ 4, 6, 5, 7, 5, 7, 7, 5 ]); // alloc: built once at module load
const gBc7AlphaPrecisionTable = new Int8Array([ 0, 0, 0, 0, 6, 8, 7, 5 ]); // alloc: built once at module load

/**
 * get_bc7_mode_has_seperate_alpha_selectors.
 *
 * @param {number} mode BC7 mode.
 * @returns {boolean} Whether the mode has separate alpha selectors (modes 4 and 5).
 */
function getBc7ModeHasSeperateAlphaSelectors(mode)
{
    return (mode === 4) || (mode === 5);
}

// endpoint_err { m_error, m_lo, m_hi } entries, flattened: [c][pbit] is c * 2 + pbit.
const gBc7Mode1OptimalEndpoints = new Array(256 * 2);
const BC7ENC_MODE_1_OPTIMAL_INDEX = 2;

// [c][hp][lp] is (c * 2 + hp) * 2 + lp.
const gBc7Mode7OptimalEndpoints = new Array(256 * 2 * 2);
const BC7E_MODE_7_OPTIMAL_INDEX = 1;

/**
 * bc7enc_compress_block_init: builds the lookup tables used for optimal single
 * colour compression in modes 1 and 7. Runs once, at module load.
 */
function bc7encCompressBlockInit()
{
    for (let c = 0; c < 256; c++)
    {
        for (let lp = 0; lp < 2; lp++)
        {
            const best = { error: 0xffff, lo: 0, hi: 0 };
            for (let l = 0; l < 64; l++)
            {
                let low = ((l << 1) | lp) << 1;
                low |= (low >> 7);
                for (let h = 0; h < 64; h++)
                {
                    let high = ((h << 1) | lp) << 1;
                    high |= (high >> 7);
                    const k = (low * (64 - gBc7Weights3[BC7ENC_MODE_1_OPTIMAL_INDEX]) + high * gBc7Weights3[BC7ENC_MODE_1_OPTIMAL_INDEX] + 32) >> 6;
                    const err = (k - c) * (k - c);
                    if (err < best.error)
                    {
                        best.error = err;
                        best.lo = l;
                        best.hi = h;
                    }
                } // h
            } // l
            gBc7Mode1OptimalEndpoints[c * 2 + lp] = best;
        } // lp
    } // c

    // Mode 7: 555.1 2-bit indices
    for (let c = 0; c < 256; c++)
    {
        for (let hp = 0; hp < 2; hp++)
        {
            for (let lp = 0; lp < 2; lp++)
            {
                const best = { error: 0xffff, lo: 0, hi: 0 };

                for (let l = 0; l < 32; l++)
                {
                    let low = ((l << 1) | lp) << 2;
                    low |= (low >> 6);

                    for (let h = 0; h < 32; h++)
                    {
                        let high = ((h << 1) | hp) << 2;
                        high |= (high >> 6);

                        const k = (low * (64 - gBc7Weights2[BC7E_MODE_7_OPTIMAL_INDEX]) + high * gBc7Weights2[BC7E_MODE_7_OPTIMAL_INDEX] + 32) >> 6;

                        const err = (k - c) * (k - c);
                        if (err < best.error)
                        {
                            best.error = err;
                            best.lo = l;
                            best.hi = h;
                        }
                    } // h
                } // l

                gBc7Mode7OptimalEndpoints[(c * 2 + hp) * 2 + lp] = best;

            } // hp

        } // lp

    } // c
}

bc7encCompressBlockInit();

/**
 * compute_least_squares_endpoints_rgba. Note that, as in the C, the solve
 * puts the endpoint that selector weight w scales into `pXl`.
 *
 * @param {number} N Texel count.
 * @param {Uint8Array} pSelectors Selector per texel.
 * @param {Float32Array} pSelectorWeights Least-squares constants, four per selector.
 * @param {Float32Array} pXl First endpoint, written, 0..255 scale.
 * @param {Float32Array} pXh Second endpoint, written, 0..255 scale.
 * @param {Uint8Array} pColors RGBA texels.
 */
function computeLeastSquaresEndpointsRgba(N, pSelectors, pSelectorWeights, pXl, pXh, pColors)
{
    // Least squares using normal equations: http://www.cs.cornell.edu/~bindel/class/cs3220-s12/notes/lec10.pdf
    // I did this in matrix form first, expanded out all the ops, then optimized it a bit.
    let z00 = 0, z01 = 0, z10 = 0, z11 = 0;
    let q00R = 0, q10R = 0, tR = 0;
    let q00G = 0, q10G = 0, tG = 0;
    let q00B = 0, q10B = 0, tB = 0;
    let q00A = 0, q10A = 0, tA = 0;
    for (let i = 0; i < N; i++)
    {
        const sel = pSelectors[i];
        z00 = f32(z00 + pSelectorWeights[sel * 4]);
        z10 = f32(z10 + pSelectorWeights[sel * 4 + 1]);
        z11 = f32(z11 + pSelectorWeights[sel * 4 + 2]);
        const w = pSelectorWeights[sel * 4 + 3];
        q00R = f32(q00R + f32(w * pColors[i * 4])); tR = f32(tR + pColors[i * 4]);
        q00G = f32(q00G + f32(w * pColors[i * 4 + 1])); tG = f32(tG + pColors[i * 4 + 1]);
        q00B = f32(q00B + f32(w * pColors[i * 4 + 2])); tB = f32(tB + pColors[i * 4 + 2]);
        q00A = f32(q00A + f32(w * pColors[i * 4 + 3])); tA = f32(tA + pColors[i * 4 + 3]);
    }

    q10R = f32(tR - q00R);
    q10G = f32(tG - q00G);
    q10B = f32(tB - q00B);
    q10A = f32(tA - q00A);

    z01 = z10;

    let det = f32(f32(z00 * z11) - f32(z01 * z10));
    if (det !== 0)
        det = f32(1 / det);

    const iz00 = f32(z11 * det);
    const iz01 = f32(-z01 * det);
    const iz10 = f32(-z10 * det);
    const iz11 = f32(z00 * det);

    pXl[0] = f32(iz00 * q00R) + f32(iz01 * q10R); pXh[0] = f32(iz10 * q00R) + f32(iz11 * q10R);
    pXl[1] = f32(iz00 * q00G) + f32(iz01 * q10G); pXh[1] = f32(iz10 * q00G) + f32(iz11 * q10G);
    pXl[2] = f32(iz00 * q00B) + f32(iz01 * q10B); pXh[2] = f32(iz10 * q00B) + f32(iz11 * q10B);
    pXl[3] = f32(iz00 * q00A) + f32(iz01 * q10A); pXh[3] = f32(iz10 * q00A) + f32(iz11 * q10A);

    for (let c = 0; c < 4; c++)
    {
        if ((pXl[c] < 0) || (pXh[c] > 255))
        {
            let loV = UINT32_MAX, hiV = 0;
            for (let i = 0; i < N; i++)
            {
                loV = minimumu(loV, pColors[i * 4 + c]);
                hiV = maximumu(hiV, pColors[i * 4 + c]);
            }

            if (loV === hiV)
            {
                pXl[c] = loV;
                pXh[c] = hiV;
            }
        }
    }
}

/**
 * compute_least_squares_endpoints_rgb; alpha is set to 255.
 *
 * @param {number} N Texel count.
 * @param {Uint8Array} pSelectors Selector per texel.
 * @param {Float32Array} pSelectorWeights Least-squares constants, four per selector.
 * @param {Float32Array} pXl First endpoint, written, 0..255 scale.
 * @param {Float32Array} pXh Second endpoint, written, 0..255 scale.
 * @param {Uint8Array} pColors RGBA texels.
 */
function computeLeastSquaresEndpointsRgb(N, pSelectors, pSelectorWeights, pXl, pXh, pColors)
{
    let z00 = 0, z01 = 0, z10 = 0, z11 = 0;
    let q00R = 0, q10R = 0, tR = 0;
    let q00G = 0, q10G = 0, tG = 0;
    let q00B = 0, q10B = 0, tB = 0;
    for (let i = 0; i < N; i++)
    {
        const sel = pSelectors[i];
        z00 = f32(z00 + pSelectorWeights[sel * 4]);
        z10 = f32(z10 + pSelectorWeights[sel * 4 + 1]);
        z11 = f32(z11 + pSelectorWeights[sel * 4 + 2]);
        const w = pSelectorWeights[sel * 4 + 3];
        q00R = f32(q00R + f32(w * pColors[i * 4])); tR = f32(tR + pColors[i * 4]);
        q00G = f32(q00G + f32(w * pColors[i * 4 + 1])); tG = f32(tG + pColors[i * 4 + 1]);
        q00B = f32(q00B + f32(w * pColors[i * 4 + 2])); tB = f32(tB + pColors[i * 4 + 2]);
    }

    q10R = f32(tR - q00R);
    q10G = f32(tG - q00G);
    q10B = f32(tB - q00B);

    z01 = z10;

    let det = f32(f32(z00 * z11) - f32(z01 * z10));
    if (det !== 0)
        det = f32(1 / det);

    const iz00 = f32(z11 * det);
    const iz01 = f32(-z01 * det);
    const iz10 = f32(-z10 * det);
    const iz11 = f32(z00 * det);

    pXl[0] = f32(iz00 * q00R) + f32(iz01 * q10R); pXh[0] = f32(iz10 * q00R) + f32(iz11 * q10R);
    pXl[1] = f32(iz00 * q00G) + f32(iz01 * q10G); pXh[1] = f32(iz10 * q00G) + f32(iz11 * q10G);
    pXl[2] = f32(iz00 * q00B) + f32(iz01 * q10B); pXh[2] = f32(iz10 * q00B) + f32(iz11 * q10B);
    pXl[3] = 255; pXh[3] = 255;

    for (let c = 0; c < 3; c++)
    {
        if ((pXl[c] < 0) || (pXh[c] > 255))
        {
            let loV = UINT32_MAX, hiV = 0;
            for (let i = 0; i < N; i++)
            {
                loV = minimumu(loV, pColors[i * 4 + c]);
                hiV = maximumu(hiV, pColors[i * 4 + c]);
            }

            if (loV === hiV)
            {
                pXl[c] = loV;
                pXh[c] = hiV;
            }
        }
    }
}

/**
 * compute_least_squares_endpoints_a. The C's two float out pointers are the
 * two elements of `pXlXh`.
 *
 * @param {number} N Texel count.
 * @param {Uint8Array} pSelectors Selector per texel.
 * @param {Float32Array} pSelectorWeights Least-squares constants, four per selector.
 * @param {Float32Array} pXlXh Receives the two alpha endpoints, 0..255 scale.
 * @param {Uint8Array} pColors RGBA texels.
 */
function computeLeastSquaresEndpointsA(N, pSelectors, pSelectorWeights, pXlXh, pColors)
{
    // Least squares using normal equations: http://www.cs.cornell.edu/~bindel/class/cs3220-s12/notes/lec10.pdf
    // I did this in matrix form first, expanded out all the ops, then optimized it a bit.
    let z00 = 0, z01 = 0, z10 = 0, z11 = 0;
    let q00A = 0, q10A = 0, tA = 0;
    for (let i = 0; i < N; i++)
    {
        const sel = pSelectors[i];

        z00 = f32(z00 + pSelectorWeights[sel * 4]);
        z10 = f32(z10 + pSelectorWeights[sel * 4 + 1]);
        z11 = f32(z11 + pSelectorWeights[sel * 4 + 2]);

        const w = pSelectorWeights[sel * 4 + 3];

        q00A = f32(q00A + f32(w * pColors[i * 4 + 3])); tA = f32(tA + pColors[i * 4 + 3]);
    }

    q10A = f32(tA - q00A);

    z01 = z10;

    let det = f32(f32(z00 * z11) - f32(z01 * z10));
    if (det !== 0)
        det = f32(1 / det);

    const iz00 = f32(z11 * det);
    const iz01 = f32(-z01 * det);
    const iz10 = f32(-z10 * det);
    const iz11 = f32(z00 * det);

    pXlXh[0] = f32(iz00 * q00A) + f32(iz01 * q10A); pXlXh[1] = f32(iz10 * q00A) + f32(iz11 * q10A);

    if ((pXlXh[0] < 0) || (pXlXh[1] > 255))
    {
        let loV = UINT32_MAX, hiV = 0;
        for (let i = 0; i < N; i++)
        {
            loV = minimumu(loV, pColors[i * 4 + 3]);
            hiV = maximumu(hiV, pColors[i * 4 + 3]);
        }

        if (loV === hiV)
        {
            pXlXh[0] = loV;
            pXlXh[1] = hiV;
        }
    }
}

/**
 * Builds an empty color_cell_compressor_params; module load only.
 *
 * @returns {ColorCellCompressorParams} The params.
 */
function createColorCellCompressorParams()
{
    return {
        numPixels: 0,
        pPixels: gBc7Partition1,
        numSelectorWeights: 0,
        pSelectorWeights: gBc7Weights2,
        pSelectorWeightsx: gBc7Weights2x,
        compBits: 0,
        weights: new Uint32Array(4), // alloc: a scratch field, built once at module load
        hasAlpha: false,
        hasPbits: false,
        endpointsSharePbit: false,
        perceptual: false
    };
}

/**
 * Builds an empty color_cell_compressor_results; module load only.
 *
 * @returns {ColorCellCompressorResults} The results.
 */
function createColorCellCompressorResults()
{
    return {
        bestOverallErr: 0,
        lowEndpoint: new Uint8Array(4), // alloc: a scratch field, built once at module load
        highEndpoint: new Uint8Array(4), // alloc: a scratch field, built once at module load
        pbits: new Uint32Array(2), // alloc: a scratch field, built once at module load
        pSelectors: gBc7Partition1,
        pSelectorsTemp: gBc7Partition1
    };
}

/**
 * The C struct assignment `*pDst = *pSrc` of color_cell_compressor_results,
 * selector pointers included.
 *
 * @param {ColorCellCompressorResults} pDst Destination.
 * @param {ColorCellCompressorResults} pSrc Source.
 */
function copyColorCellCompressorResults(pDst, pSrc)
{
    pDst.bestOverallErr = pSrc.bestOverallErr;
    pDst.lowEndpoint.set(pSrc.lowEndpoint);
    pDst.highEndpoint.set(pSrc.highEndpoint);
    pDst.pbits.set(pSrc.pbits);
    pDst.pSelectors = pSrc.pSelectors;
    pDst.pSelectorsTemp = pSrc.pSelectorsTemp;
}

/**
 * Builds an empty bc7_optimization_results; module load only.
 *
 * @returns {Bc7OptimizationResults} The results.
 */
function createBc7OptimizationResults()
{
    return {
        mode: 0,
        partition: 0,
        selectors: new Uint8Array(16), // alloc: a scratch field, built once at module load
        alphaSelectors: new Uint8Array(16), // alloc: a scratch field, built once at module load
        low: [ new Uint8Array(4), new Uint8Array(4), new Uint8Array(4) ], // alloc: a scratch field, built once at module load
        high: [ new Uint8Array(4), new Uint8Array(4), new Uint8Array(4) ], // alloc: a scratch field, built once at module load
        pbits: [ new Uint32Array(2), new Uint32Array(2), new Uint32Array(2) ], // alloc: a scratch field, built once at module load
        rotation: 0,
        indexSelector: 0
    };
}

/**
 * scale_color: expands quantised endpoint components to 8 bits, writing into `results`.
 *
 * @param {Uint8Array} results Destination quad.
 * @param {Uint8Array} pC Quantised quad (p-bit included).
 * @param {ColorCellCompressorParams} pParams Cell params.
 * @returns {Uint8Array} `results`.
 */
function scaleColor(results, pC, pParams)
{
    const n = pParams.compBits + (pParams.hasPbits ? 1 : 0);

    for (let i = 0; i < 4; i++)
    {
        let v = pC[i] << (8 - n);
        v |= (v >> n);
        results[i] = v;
    }

    return results;
}

/**
 * compute_color_distance_rgb. The weighted sum is uint32 arithmetic in the C,
 * kept here with Math.imul and >>> 0.
 *
 * @param {Uint8Array} pE1 First colour array.
 * @param {number} e1 Byte offset of the first colour.
 * @param {Uint8Array} pE2 Second colour array.
 * @param {number} e2 Byte offset of the second colour.
 * @param {boolean} perceptual Whether to measure in YCbCr.
 * @param {Uint32Array} weights Error weights.
 * @returns {number} The weighted RGB error.
 */
function computeColorDistanceRgb(pE1, e1, pE2, e2, perceptual, weights)
{
    let dr, dg, db;

    if (perceptual)
    {
        const l1 = pE1[e1] * 109 + pE1[e1 + 1] * 366 + pE1[e1 + 2] * 37;
        const cr1 = (pE1[e1] << 9) - l1;
        const cb1 = (pE1[e1 + 2] << 9) - l1;
        const l2 = pE2[e2] * 109 + pE2[e2 + 1] * 366 + pE2[e2 + 2] * 37;
        const cr2 = (pE2[e2] << 9) - l2;
        const cb2 = (pE2[e2 + 2] << 9) - l2;
        dr = (l1 - l2) >> 8;
        dg = (cr1 - cr2) >> 8;
        db = (cb1 - cb2) >> 8;
    }
    else
    {
        dr = pE1[e1] - pE2[e2];
        dg = pE1[e1 + 1] - pE2[e2 + 1];
        db = pE1[e1 + 2] - pE2[e2 + 2];
    }

    return (Math.imul(weights[0], dr * dr) + Math.imul(weights[1], dg * dg) + Math.imul(weights[2], db * db)) >>> 0;
}

/**
 * compute_color_distance_rgba.
 *
 * @param {Uint8Array} pE1 First colour array.
 * @param {number} e1 Byte offset of the first colour.
 * @param {Uint8Array} pE2 Second colour array.
 * @param {number} e2 Byte offset of the second colour.
 * @param {boolean} perceptual Whether to measure colour in YCbCr.
 * @param {Uint32Array} weights Error weights.
 * @returns {number} The weighted RGBA error.
 */
function computeColorDistanceRgba(pE1, e1, pE2, e2, perceptual, weights)
{
    const da = pE1[e1 + 3] - pE2[e2 + 3];
    return computeColorDistanceRgb(pE1, e1, pE2, e2, perceptual, weights) + (Math.imul(weights[3], da * da) >>> 0);
}

const packP = new Uint8Array(4); // alloc: built once at module load

/**
 * pack_mode1_to_one_color: encodes a cell as one colour with the mode 1 table.
 *
 * @param {ColorCellCompressorParams} pParams Cell params.
 * @param {ColorCellCompressorResults} pResults Receives endpoints, p-bits and error.
 * @param {number} r Red.
 * @param {number} g Green.
 * @param {number} b Blue.
 * @param {Uint8Array} pSelectors Receives the selectors.
 * @returns {number} The cell error.
 */
function packMode1ToOneColor(pParams, pResults, r, g, b, pSelectors)
{
    let bestErr = UINT32_MAX;
    let bestP = 0;

    for (let p = 0; p < 2; p++)
    {
        const err = gBc7Mode1OptimalEndpoints[r * 2 + p].error + gBc7Mode1OptimalEndpoints[g * 2 + p].error + gBc7Mode1OptimalEndpoints[b * 2 + p].error;
        if (err < bestErr)
        {
            bestErr = err;
            bestP = p;
            if (!bestErr)
                break;
        }
    }

    const pEr = gBc7Mode1OptimalEndpoints[r * 2 + bestP];
    const pEg = gBc7Mode1OptimalEndpoints[g * 2 + bestP];
    const pEb = gBc7Mode1OptimalEndpoints[b * 2 + bestP];

    colorQuadU8Set(pResults.lowEndpoint, pEr.lo, pEg.lo, pEb.lo, 0);
    colorQuadU8Set(pResults.highEndpoint, pEr.hi, pEg.hi, pEb.hi, 0);
    pResults.pbits[0] = bestP;
    pResults.pbits[1] = 0;

    pSelectors.fill(BC7ENC_MODE_1_OPTIMAL_INDEX, 0, pParams.numPixels);

    const p = packP;
    for (let i = 0; i < 3; i++)
    {
        let low = ((pResults.lowEndpoint[i] << 1) | pResults.pbits[0]) << 1;
        low |= (low >> 7);

        let high = ((pResults.highEndpoint[i] << 1) | pResults.pbits[0]) << 1;
        high |= (high >> 7);

        p[i] = (low * (64 - gBc7Weights3[BC7ENC_MODE_1_OPTIMAL_INDEX]) + high * gBc7Weights3[BC7ENC_MODE_1_OPTIMAL_INDEX] + 32) >> 6;
    }
    p[3] = 255;

    let totalErr = 0;
    for (let i = 0; i < pParams.numPixels; i++)
        totalErr += computeColorDistanceRgb(p, 0, pParams.pPixels, i * 4, pParams.perceptual, pParams.weights);

    pResults.bestOverallErr = totalErr;

    return totalErr;
}

/**
 * pack_mode7_to_one_color: encodes a cell as one colour with the mode 7 table.
 *
 * @param {ColorCellCompressorParams} pParams Cell params.
 * @param {ColorCellCompressorResults} pResults Receives endpoints, p-bits and error.
 * @param {number} r Red.
 * @param {number} g Green.
 * @param {number} b Blue.
 * @param {number} a Alpha.
 * @param {Uint8Array} pSelectors Receives the selectors.
 * @param {number} numPixels Texel count.
 * @param {Uint8Array} pPixels RGBA texels.
 * @returns {number} The cell error.
 */
function packMode7ToOneColor(pParams, pResults, r, g, b, a, pSelectors, numPixels, pPixels)
{
    let bestErr = UINT32_MAX;
    let bestP = 0;

    for (let p = 0; p < 4; p++)
    {
        const hiP = p >> 1;
        const loP = p & 1;
        const err = gBc7Mode7OptimalEndpoints[(r * 2 + hiP) * 2 + loP].error + gBc7Mode7OptimalEndpoints[(g * 2 + hiP) * 2 + loP].error + gBc7Mode7OptimalEndpoints[(b * 2 + hiP) * 2 + loP].error + gBc7Mode7OptimalEndpoints[(a * 2 + hiP) * 2 + loP].error;
        if (err < bestErr)
        {
            bestErr = err;
            bestP = p;
            if (!bestErr)
                break;
        }
    }

    const bestHiP = bestP >> 1;
    const bestLoP = bestP & 1;

    const pEr = gBc7Mode7OptimalEndpoints[(r * 2 + bestHiP) * 2 + bestLoP];
    const pEg = gBc7Mode7OptimalEndpoints[(g * 2 + bestHiP) * 2 + bestLoP];
    const pEb = gBc7Mode7OptimalEndpoints[(b * 2 + bestHiP) * 2 + bestLoP];
    const pEa = gBc7Mode7OptimalEndpoints[(a * 2 + bestHiP) * 2 + bestLoP];

    colorQuadU8Set(pResults.lowEndpoint, pEr.lo, pEg.lo, pEb.lo, pEa.lo);
    colorQuadU8Set(pResults.highEndpoint, pEr.hi, pEg.hi, pEb.hi, pEa.hi);
    pResults.pbits[0] = bestLoP;
    pResults.pbits[1] = bestHiP;

    for (let i = 0; i < numPixels; i++)
        pSelectors[i] = BC7E_MODE_7_OPTIMAL_INDEX;

    const p = packP;

    for (let i = 0; i < 4; i++)
    {
        let low = (pResults.lowEndpoint[i] << 1) | pResults.pbits[0];
        let high = (pResults.highEndpoint[i] << 1) | pResults.pbits[1];

        // Deviation from upstream (bc7enc.c:531-532; the same in bc7enc_rdo bc7enc.cpp:630-631): the 6-bit endpoint
        // (5 colour bits and a p-bit) expands to 8 bits with >> 4. Upstream's >> 6 is always 0, so it misjudged
        // mode 7 single-colour error. This changes only which mode the encoder picks, never the block format.
        low = (low << 2) | (low >> 4);
        high = (high << 2) | (high >> 4);

        p[i] = (low * (64 - gBc7Weights2[BC7E_MODE_7_OPTIMAL_INDEX]) + high * gBc7Weights2[BC7E_MODE_7_OPTIMAL_INDEX] + 32) >> 6;
    }

    let totalErr = 0;
    for (let i = 0; i < numPixels; i++)
        totalErr += computeColorDistanceRgba(p, 0, pPixels, i * 4, pParams.perceptual, pParams.weights);

    pResults.bestOverallErr = totalErr;

    return totalErr;
}

const evaluateQuantMinColor = new Uint8Array(4); // alloc: built once at module load
const evaluateQuantMaxColor = new Uint8Array(4); // alloc: built once at module load
const evaluateActualMinColor = new Uint8Array(4); // alloc: built once at module load
const evaluateActualMaxColor = new Uint8Array(4); // alloc: built once at module load
const evaluateWeightedColors = new Uint8Array(16 * 4); // alloc: built once at module load
const F_00000125 = f32(0.00000125);

/**
 * evaluate_solution: picks each texel's selector for the given endpoints and
 * keeps the solution in `pResults` when it beats the best so far.
 *
 * @param {Uint8Array} pLow Quantised low endpoint (no p-bit).
 * @param {Uint8Array} pHigh Quantised high endpoint (no p-bit).
 * @param {Uint32Array} pbits Low and high p-bits.
 * @param {ColorCellCompressorParams} pParams Cell params.
 * @param {ColorCellCompressorResults} pResults Best solution so far.
 * @returns {number} The solution's error.
 */
function evaluateSolution(pLow, pHigh, pbits, pParams, pResults)
{
    const quantMinColor = evaluateQuantMinColor;
    const quantMaxColor = evaluateQuantMaxColor;
    quantMinColor.set(pLow);
    quantMaxColor.set(pHigh);

    if (pParams.hasPbits)
    {
        let minPBit, maxPBit;

        if (pParams.endpointsSharePbit)
            maxPBit = minPBit = pbits[0];
        else
        {
            minPBit = pbits[0];
            maxPBit = pbits[1];
        }

        quantMinColor[0] = (pLow[0] << 1) | minPBit;
        quantMinColor[1] = (pLow[1] << 1) | minPBit;
        quantMinColor[2] = (pLow[2] << 1) | minPBit;
        quantMinColor[3] = (pLow[3] << 1) | minPBit;

        quantMaxColor[0] = (pHigh[0] << 1) | maxPBit;
        quantMaxColor[1] = (pHigh[1] << 1) | maxPBit;
        quantMaxColor[2] = (pHigh[2] << 1) | maxPBit;
        quantMaxColor[3] = (pHigh[3] << 1) | maxPBit;
    }

    const actualMinColor = scaleColor(evaluateActualMinColor, quantMinColor, pParams);
    const actualMaxColor = scaleColor(evaluateActualMaxColor, quantMaxColor, pParams);

    const N = pParams.numSelectorWeights;

    const weightedColors = evaluateWeightedColors;
    weightedColors.set(actualMinColor, 0);
    weightedColors.set(actualMaxColor, (N - 1) * 4);

    const nc = pParams.hasAlpha ? 4 : 3;
    for (let i = 1; i < (N - 1); i++)
        for (let j = 0; j < nc; j++)
            weightedColors[i * 4 + j] = (actualMinColor[j] * (64 - pParams.pSelectorWeights[i]) + actualMaxColor[j] * pParams.pSelectorWeights[i] + 32) >> 6;

    const lr = actualMinColor[0];
    const lg = actualMinColor[1];
    const lb = actualMinColor[2];
    const dr = actualMaxColor[0] - lr;
    const dg = actualMaxColor[1] - lg;
    const db = actualMaxColor[2] - lb;

    let totalErr = 0;

    const pPixels = pParams.pPixels;
    if (!pParams.perceptual)
    {
        if (pParams.hasAlpha)
        {
            const la = actualMinColor[3];
            const da = actualMaxColor[3] - la;

            // The int sum is converted to float before adding the float constant.
            const f = f32(N / f32(squarei(dr) + squarei(dg) + squarei(db) + squarei(da) + F_00000125));

            for (let i = 0; i < pParams.numPixels; i++)
            {
                const pC = i * 4;
                const r = pPixels[pC];
                const g = pPixels[pC + 1];
                const b = pPixels[pC + 2];
                const a = pPixels[pC + 3];

                // (int)((float)dot * f + .5f): float multiply and add, then truncation.
                let bestSel = floatToInt32(f32(f32(f32((r - lr) * dr + (g - lg) * dg + (b - lb) * db + (a - la) * da) * f) + 0.5));
                bestSel = clampi(bestSel, 1, N - 1);

                let err0 = computeColorDistanceRgba(weightedColors, (bestSel - 1) * 4, pPixels, pC, false, pParams.weights);
                let err1 = computeColorDistanceRgba(weightedColors, bestSel * 4, pPixels, pC, false, pParams.weights);

                if (err1 > err0)
                {
                    err1 = err0;
                    --bestSel;
                }
                totalErr += err1;

                pResults.pSelectorsTemp[i] = bestSel;
            }
        }
        else
        {
            const f = f32(N / f32(squarei(dr) + squarei(dg) + squarei(db) + F_00000125));

            for (let i = 0; i < pParams.numPixels; i++)
            {
                const pC = i * 4;
                const r = pPixels[pC];
                const g = pPixels[pC + 1];
                const b = pPixels[pC + 2];

                let sel = floatToInt32(f32(f32(f32((r - lr) * dr + (g - lg) * dg + (b - lb) * db) * f) + 0.5));
                sel = clampi(sel, 1, N - 1);

                const err0 = computeColorDistanceRgb(weightedColors, (sel - 1) * 4, pPixels, pC, false, pParams.weights);
                const err1 = computeColorDistanceRgb(weightedColors, sel * 4, pPixels, pC, false, pParams.weights);

                let bestSel = sel;
                let bestErr = err1;
                if (err0 < bestErr)
                {
                    bestErr = err0;
                    bestSel = sel - 1;
                }

                totalErr += bestErr;

                pResults.pSelectorsTemp[i] = bestSel;
            }
        }
    }
    else
    {
        // TODO: This could be improved.
        for (let i = 0; i < pParams.numPixels; i++)
        {
            let bestErr = UINT64_MAX;
            let bestSel = 0;

            if (pParams.hasAlpha)
            {
                for (let j = 0; j < N; j++)
                {
                    const err = computeColorDistanceRgba(weightedColors, j * 4, pPixels, i * 4, true, pParams.weights);
                    if (err < bestErr)
                    {
                        bestErr = err;
                        bestSel = j;
                    }
                }
            }
            else
            {
                for (let j = 0; j < N; j++)
                {
                    const err = computeColorDistanceRgb(weightedColors, j * 4, pPixels, i * 4, true, pParams.weights);
                    if (err < bestErr)
                    {
                        bestErr = err;
                        bestSel = j;
                    }
                }
            }

            totalErr += bestErr;

            pResults.pSelectorsTemp[i] = bestSel;
        }
    }

    if (totalErr < pResults.bestOverallErr)
    {
        pResults.bestOverallErr = totalErr;

        pResults.lowEndpoint.set(pLow);
        pResults.highEndpoint.set(pHigh);

        pResults.pbits[0] = pbits[0];
        pResults.pbits[1] = pbits[1];

        for (let i = 0; i < pParams.numPixels; i++)
            pResults.pSelectors[i] = pResults.pSelectorsTemp[i];
    }

    return totalErr;
}

/**
 * fixDegenerateEndpoints: in mode 1, separates endpoint components that
 * quantised to the same value although the float endpoints differ.
 *
 * @param {number} mode BC7 mode.
 * @param {Uint8Array} pTrialMinColor Quantised low endpoint, adjusted in place.
 * @param {Uint8Array} pTrialMaxColor Quantised high endpoint, adjusted in place.
 * @param {Float32Array} pXl Float low endpoint, 0..1.
 * @param {Float32Array} pXh Float high endpoint, 0..1.
 * @param {number} iscale Largest quantised value.
 */
function fixDegenerateEndpoints(mode, pTrialMinColor, pTrialMaxColor, pXl, pXh, iscale)
{
    //if ((mode == 1) || (mode == 7))
    if (mode === 1)
    {
        // fix degenerate case where the input collapses to a single colorspace voxel, and we loose all freedom (test with grayscale ramps)
        for (let i = 0; i < 3; i++)
        {
            if (pTrialMinColor[i] === pTrialMaxColor[i])
            {
                if (Math.abs(f32(pXl[i] - pXh[i])) > 0)
                {
                    if (pTrialMinColor[i] > (iscale >> 1))
                    {
                        if (pTrialMinColor[i] > 0)
                            pTrialMinColor[i]--;
                        else
                            if (pTrialMaxColor[i] < iscale)
                                pTrialMaxColor[i]++;
                    }
                    else
                    {
                        if (pTrialMaxColor[i] < iscale)
                            pTrialMaxColor[i]++;
                        else if (pTrialMinColor[i] > 0)
                            pTrialMinColor[i]--;
                    }
                }
            }
        }
    }
}

const findXl = new Float32Array(4); // alloc: built once at module load
const findXh = new Float32Array(4); // alloc: built once at module load
const findXMinColor = new Uint8Array(4); // alloc: built once at module load
const findXMaxColor = new Uint8Array(4); // alloc: built once at module load
const findScaledLow = new Uint8Array(4); // alloc: built once at module load
const findScaledHigh = new Uint8Array(4); // alloc: built once at module load
const findBestMinColor = new Uint8Array(4); // alloc: built once at module load
const findBestMaxColor = new Uint8Array(4); // alloc: built once at module load
const findBestPbits = new Uint32Array(2); // alloc: built once at module load
const F_1_255 = f32(1 / 255);

/**
 * find_optimal_solution: quantises float endpoints (choosing p-bits where the
 * mode has them) and evaluates the result. The C takes `xl` and `xh` by value;
 * they are copied before being saturated.
 *
 * @param {number} mode BC7 mode.
 * @param {Float32Array} xl Float low endpoint, 0..1.
 * @param {Float32Array} xh Float high endpoint, 0..1.
 * @param {ColorCellCompressorParams} pParams Cell params.
 * @param {ColorCellCompressorResults} pResults Best solution so far.
 * @returns {number} The best error so far.
 */
function findOptimalSolution(mode, xl, xh, pParams, pResults)
{
    findXl.set(xl);
    findXh.set(xh);
    xl = vec4FSaturateInPlace(findXl);
    xh = vec4FSaturateInPlace(findXh);

    if (pParams.hasPbits)
    {
        const iscalep = (1 << (pParams.compBits + 1)) - 1;
        const scalep = iscalep;

        // Quirk, kept from upstream (bc7enc.c:758, :777-791): for an opaque block the p-bit is chosen on RGB error
        // alone, so a mode 6 block can decode with alpha 254. Shipped EVE BC7 albedo maps decode the same way.
        const totalComps = pParams.hasAlpha ? 4 : 3;

        const bestPbits = findBestPbits;
        const bestMinColor = findBestMinColor, bestMaxColor = findBestMaxColor;

        if (!pParams.endpointsSharePbit)
        {
            let bestErr0 = 1e+9;
            let bestErr1 = 1e+9;

            for (let p = 0; p < 2; p++)
            {
                const xMinColor = findXMinColor, xMaxColor = findXMaxColor;

                // Notes: The pbit controls which quantization intervals are selected.
                // total_levels=2^(comp_bits+1), where comp_bits=4 for mode 0, etc.
                // pbit 0: v=(b*2)/(total_levels-1), pbit 1: v=(b*2+1)/(total_levels-1) where b is the component bin from [0,total_levels/2-1] and v is the [0,1] component value
                // rearranging you get for pbit 0: b=floor(v*(total_levels-1)/2+.5)
                // rearranging you get for pbit 1: b=floor((v*(total_levels-1)-1)/2+.5)
                for (let c = 0; c < 4; c++)
                {
                    // (int)((x * scalep - p) / 2.0f + .5f), each step in float, then truncation.
                    xMinColor[c] = clampi(floatToInt32(f32(f32(f32(f32(xl[c] * scalep) - p) / 2) + 0.5)) * 2 + p, p, iscalep - 1 + p);
                    xMaxColor[c] = clampi(floatToInt32(f32(f32(f32(f32(xh[c] * scalep) - p) / 2) + 0.5)) * 2 + p, p, iscalep - 1 + p);
                }

                const scaledLow = scaleColor(findScaledLow, xMinColor, pParams);
                const scaledHigh = scaleColor(findScaledHigh, xMaxColor, pParams);

                let err0 = 0, err1 = 0;
                for (let i = 0; i < totalComps; i++)
                {
                    err0 = f32(err0 + squaref(f32(scaledLow[i] - f32(xl[i] * 255))));
                    err1 = f32(err1 + squaref(f32(scaledHigh[i] - f32(xh[i] * 255))));
                }

                if (err0 < bestErr0)
                {
                    bestErr0 = err0;
                    bestPbits[0] = p;

                    bestMinColor[0] = xMinColor[0] >> 1;
                    bestMinColor[1] = xMinColor[1] >> 1;
                    bestMinColor[2] = xMinColor[2] >> 1;
                    bestMinColor[3] = xMinColor[3] >> 1;
                }

                if (err1 < bestErr1)
                {
                    bestErr1 = err1;
                    bestPbits[1] = p;

                    bestMaxColor[0] = xMaxColor[0] >> 1;
                    bestMaxColor[1] = xMaxColor[1] >> 1;
                    bestMaxColor[2] = xMaxColor[2] >> 1;
                    bestMaxColor[3] = xMaxColor[3] >> 1;
                }
            }
        }
        else
        {
            // Endpoints share pbits
            let bestErr = 1e+9;

            for (let p = 0; p < 2; p++)
            {
                const xMinColor = findXMinColor, xMaxColor = findXMaxColor;
                for (let c = 0; c < 4; c++)
                {
                    xMinColor[c] = clampi(floatToInt32(f32(f32(f32(f32(xl[c] * scalep) - p) / 2) + 0.5)) * 2 + p, p, iscalep - 1 + p);
                    xMaxColor[c] = clampi(floatToInt32(f32(f32(f32(f32(xh[c] * scalep) - p) / 2) + 0.5)) * 2 + p, p, iscalep - 1 + p);
                }

                const scaledLow = scaleColor(findScaledLow, xMinColor, pParams);
                const scaledHigh = scaleColor(findScaledHigh, xMaxColor, pParams);

                let err = 0;
                for (let i = 0; i < totalComps; i++)
                    err = f32(err + f32(squaref(f32(f32(scaledLow[i] / 255) - xl[i])) + squaref(f32(f32(scaledHigh[i] / 255) - xh[i]))));

                if (err < bestErr)
                {
                    bestErr = err;
                    bestPbits[0] = p;
                    bestPbits[1] = p;
                    for (let j = 0; j < 4; j++)
                    {
                        bestMinColor[j] = xMinColor[j] >> 1;
                        bestMaxColor[j] = xMaxColor[j] >> 1;
                    }
                }
            }
        }

        fixDegenerateEndpoints(mode, bestMinColor, bestMaxColor, xl, xh, iscalep >> 1);

        if ((pResults.bestOverallErr === UINT64_MAX) || colorQuadU8Notequals(bestMinColor, pResults.lowEndpoint) || colorQuadU8Notequals(bestMaxColor, pResults.highEndpoint) || (bestPbits[0] !== pResults.pbits[0]) || (bestPbits[1] !== pResults.pbits[1]))
            evaluateSolution(bestMinColor, bestMaxColor, bestPbits, pParams, pResults);
    }
    else
    {
        const iscale = (1 << pParams.compBits) - 1;
        const scale = iscale;

        const trialMinColor = findBestMinColor, trialMaxColor = findBestMaxColor;
        // (int)(x * scale + .5f), in float, then truncation.
        colorQuadU8SetClamped(trialMinColor, floatToInt32(f32(f32(xl[0] * scale) + 0.5)), floatToInt32(f32(f32(xl[1] * scale) + 0.5)), floatToInt32(f32(f32(xl[2] * scale) + 0.5)), floatToInt32(f32(f32(xl[3] * scale) + 0.5)));
        colorQuadU8SetClamped(trialMaxColor, floatToInt32(f32(f32(xh[0] * scale) + 0.5)), floatToInt32(f32(f32(xh[1] * scale) + 0.5)), floatToInt32(f32(f32(xh[2] * scale) + 0.5)), floatToInt32(f32(f32(xh[3] * scale) + 0.5)));

        fixDegenerateEndpoints(mode, trialMinColor, trialMaxColor, xl, xh, iscale);

        if ((pResults.bestOverallErr === UINT64_MAX) || colorQuadU8Notequals(trialMinColor, pResults.lowEndpoint) || colorQuadU8Notequals(trialMaxColor, pResults.highEndpoint))
            evaluateSolution(trialMinColor, trialMaxColor, pResults.pbits, pParams, pResults);
    }

    return pResults.bestOverallErr;
}

const cellColor = new Float32Array(4); // alloc: built once at module load
const cellMeanColor = new Float32Array(4); // alloc: built once at module load
const cellMeanColorScaled = new Float32Array(4); // alloc: built once at module load
const cellAxis = new Float32Array(4); // alloc: built once at module load
const cellA = new Float32Array(4); // alloc: built once at module load
const cellB = new Float32Array(4); // alloc: built once at module load
const cellC = new Float32Array(4); // alloc: built once at module load
const cellD = new Float32Array(4); // alloc: built once at module load
const cellN = new Float32Array(4); // alloc: built once at module load
const cellCov = new Float32Array(6); // alloc: built once at module load
const cellQ = new Float32Array(4); // alloc: built once at module load
const cellB0 = new Float32Array(4); // alloc: built once at module load
const cellB1 = new Float32Array(4); // alloc: built once at module load
const cellC0 = new Float32Array(4); // alloc: built once at module load
const cellC1 = new Float32Array(4); // alloc: built once at module load
const cellMinColor = new Float32Array(4); // alloc: built once at module load
const cellMaxColor = new Float32Array(4); // alloc: built once at module load
const cellWhiteVec = new Float32Array(4); // alloc: built once at module load
const cellXl = new Float32Array(4); // alloc: built once at module load
const cellXh = new Float32Array(4); // alloc: built once at module load
const cellSelectorsTemp = new Uint8Array(16); // alloc: built once at module load
const cellSelectorsTemp1 = new Uint8Array(16); // alloc: built once at module load
const cellAvgResults = createColorCellCompressorResults();
const F_09 = f32(0.9);
const F_07 = f32(0.7);
const F_1E_10 = f32(1e-10);
const F_0213 = f32(0.213);
const F_0715 = f32(0.715);
const F_0072 = f32(0.072);

/**
 * color_cell_compression: finds endpoints and selectors for one colour cell
 * by PCA, then least squares, then (by uber level) selector perturbation, and
 * for modes 1 and 7 a single-colour fit to the mean.
 *
 * @param {number} mode BC7 mode (1, 5, 6 or 7).
 * @param {ColorCellCompressorParams} pParams Cell params.
 * @param {ColorCellCompressorResults} pResults Receives the best solution.
 * @param {Bc7encCompressBlockParams} pCompParams Encoder params.
 * @returns {number} The cell's error.
 */
function colorCellCompression(mode, pParams, pResults, pCompParams)
{
    pResults.bestOverallErr = UINT64_MAX;

    const pPixels = pParams.pPixels;

    // If the partition's colors are all the same in mode 1, then just pack them as a single color.
    if (mode === 1)
    {
        const cr = pPixels[0], cg = pPixels[1], cb = pPixels[2];

        let allSame = true;
        for (let i = 1; i < pParams.numPixels; i++)
        {
            if ((cr !== pPixels[i * 4]) || (cg !== pPixels[i * 4 + 1]) || (cb !== pPixels[i * 4 + 2]))
            {
                allSame = false;
                break;
            }
        }

        if (allSame)
            return packMode1ToOneColor(pParams, pResults, cr, cg, cb, pResults.pSelectors);
    }
    else if (mode === 7)
    {
        const cr = pPixels[0], cg = pPixels[1], cb = pPixels[2], ca = pPixels[3];

        let allSame = true;
        for (let i = 1; i < pParams.numPixels; i++)
        {
            if ((cr !== pPixels[i * 4]) || (cg !== pPixels[i * 4 + 1]) || (cb !== pPixels[i * 4 + 2]) || (ca !== pPixels[i * 4 + 3]))
            {
                allSame = false;
                break;
            }
        }

        if (allSame)
            return packMode7ToOneColor(pParams, pResults, cr, cg, cb, ca, pResults.pSelectors, pParams.numPixels, pPixels);
    }

    // Compute partition's mean color and principle axis.
    const meanColor = cellMeanColor, axis = cellAxis, color = cellColor;
    vec4FSetScalar(meanColor, 0);

    for (let i = 0; i < pParams.numPixels; i++)
    {
        vec4FFromColor(color, pPixels, i * 4);
        vec4FAdd(meanColor, meanColor, color);
    }

    const meanColorScaled = vec4FMul(cellMeanColorScaled, meanColor, f32(1 / pParams.numPixels));

    vec4FMul(meanColor, meanColor, f32(1 / f32(pParams.numPixels * 255)));
    vec4FSaturateInPlace(meanColor);

    if (pParams.hasAlpha)
    {
        // Use incremental PCA for RGBA PCA, because it's simple.
        vec4FSetScalar(axis, 0);
        for (let i = 0; i < pParams.numPixels; i++)
        {
            vec4FFromColor(color, pPixels, i * 4);
            vec4FSub(color, color, meanColorScaled);
            const a = vec4FMul(cellA, color, color[0]);
            const b = vec4FMul(cellB, color, color[1]);
            const c = vec4FMul(cellC, color, color[2]);
            const d = vec4FMul(cellD, color, color[3]);
            const n = cellN;
            n.set(i ? axis : color);
            vec4FNormalizeInPlace(n);
            axis[0] += vec4FDot(a, n);
            axis[1] += vec4FDot(b, n);
            axis[2] += vec4FDot(c, n);
            axis[3] += vec4FDot(d, n);
        }
        vec4FNormalizeInPlace(axis);
    }
    else
    {
        // Use covar technique for RGB PCA, because it doesn't require per-pixel normalization.
        const cov = cellCov;
        cov.fill(0);

        for (let i = 0; i < pParams.numPixels; i++)
        {
            const pV = i * 4;
            const r = f32(pPixels[pV] - meanColorScaled[0]);
            const g = f32(pPixels[pV + 1] - meanColorScaled[1]);
            const b = f32(pPixels[pV + 2] - meanColorScaled[2]);
            cov[0] += f32(r * r); cov[1] += f32(r * g); cov[2] += f32(r * b); cov[3] += f32(g * g); cov[4] += f32(g * b); cov[5] += f32(b * b);
        }

        let vfr = F_09, vfg = 1, vfb = F_07;
        for (let iter = 0; iter < 3; iter++)
        {
            let r = f32(f32(f32(vfr * cov[0]) + f32(vfg * cov[1])) + f32(vfb * cov[2]));
            let g = f32(f32(f32(vfr * cov[1]) + f32(vfg * cov[3])) + f32(vfb * cov[4]));
            let b = f32(f32(f32(vfr * cov[2]) + f32(vfg * cov[4])) + f32(vfb * cov[5]));

            let m = maximumf(maximumf(Math.abs(r), Math.abs(g)), Math.abs(b));
            if (m > F_1E_10)
            {
                m = f32(1 / m);
                r = f32(r * m); g = f32(g * m); b = f32(b * m);
            }

            vfr = r; vfg = g; vfb = b;
        }

        let len = f32(f32(f32(vfr * vfr) + f32(vfg * vfg)) + f32(vfb * vfb));
        if (len < F_1E_10)
            vec4FSetScalar(axis, 0);
        else
        {
            len = f32(1 / f32(Math.sqrt(len)));
            vfr = f32(vfr * len); vfg = f32(vfg * len); vfb = f32(vfb * len);
            vec4FSet(axis, vfr, vfg, vfb, 0);
        }
    }

    // TODO: Try picking the 2 colors with the largest projection onto the axis, instead of computing new colors along the axis.

    if (vec4FDot(axis, axis) < 0.5)
    {
        if (pParams.perceptual)
            vec4FSet(axis, F_0213, F_0715, F_0072, pParams.hasAlpha ? F_0715 : 0);
        else
            vec4FSet(axis, 1, 1, 1, pParams.hasAlpha ? 1 : 0);
        vec4FNormalizeInPlace(axis);
    }

    let l = 1e+9, h = -1e+9;

    for (let i = 0; i < pParams.numPixels; i++)
    {
        vec4FFromColor(color, pPixels, i * 4);

        const q = vec4FSub(cellQ, color, meanColorScaled);
        const d = vec4FDot(q, axis);

        l = minimumf(l, d);
        h = maximumf(h, d);
    }

    l = f32(l * F_1_255);
    h = f32(h * F_1_255);

    const b0 = vec4FMul(cellB0, axis, l);
    const b1 = vec4FMul(cellB1, axis, h);
    const c0 = vec4FAdd(cellC0, meanColor, b0);
    const c1 = vec4FAdd(cellC1, meanColor, b1);
    const minColor = vec4FSaturate(cellMinColor, c0);
    const maxColor = vec4FSaturate(cellMaxColor, c1);

    const whiteVec = cellWhiteVec;
    vec4FSetScalar(whiteVec, 1);

    if (vec4FDot(minColor, whiteVec) > vec4FDot(maxColor, whiteVec))
    {
        const a = minColor[0], b = minColor[1], c = minColor[2], d = minColor[3];
        minColor[0] = maxColor[0];
        minColor[1] = maxColor[1];
        minColor[2] = maxColor[2];
        minColor[3] = maxColor[3];
        maxColor[0] = a;
        maxColor[1] = b;
        maxColor[2] = c;
        maxColor[3] = d;
    }

    // First find a solution using the block's PCA.
    if (!findOptimalSolution(mode, minColor, maxColor, pParams, pResults))
        return 0;

    const xl = cellXl, xh = cellXh;

    if (pCompParams.tryLeastSquares)
    {
        // Now try to refine the solution using least squares by computing the optimal endpoints from the current selectors.
        vec4FSetScalar(xl, 0);
        vec4FSetScalar(xh, 0);
        if (pParams.hasAlpha)
            computeLeastSquaresEndpointsRgba(pParams.numPixels, pResults.pSelectors, pParams.pSelectorWeightsx, xl, xh, pPixels);
        else
            computeLeastSquaresEndpointsRgb(pParams.numPixels, pResults.pSelectors, pParams.pSelectorWeightsx, xl, xh, pPixels);

        vec4FMul(xl, xl, F_1_255);
        vec4FMul(xh, xh, F_1_255);

        if (!findOptimalSolution(mode, xl, xh, pParams, pResults))
            return 0;
    }

    if (pCompParams.uberLevel > 0)
    {
        // In uber level 1, try varying the selectors a little, somewhat like cluster fit would. First try incrementing the minimum selectors,
        // then try decrementing the selectrors, then try both.
        const selectorsTemp = cellSelectorsTemp, selectorsTemp1 = cellSelectorsTemp1;
        for (let i = 0; i < pParams.numPixels; i++)
            selectorsTemp[i] = pResults.pSelectors[i];

        const maxSelector = pParams.numSelectorWeights - 1;

        let minSel = 16;
        let maxSel = 0;
        for (let i = 0; i < pParams.numPixels; i++)
        {
            const sel = selectorsTemp[i];
            minSel = minimumu(minSel, sel);
            maxSel = maximumu(maxSel, sel);
        }

        for (let i = 0; i < pParams.numPixels; i++)
        {
            let sel = selectorsTemp[i];
            if ((sel === minSel) && (sel < (pParams.numSelectorWeights - 1)))
                sel++;
            selectorsTemp1[i] = sel;
        }

        vec4FSetScalar(xl, 0);
        vec4FSetScalar(xh, 0);
        if (pParams.hasAlpha)
            computeLeastSquaresEndpointsRgba(pParams.numPixels, selectorsTemp1, pParams.pSelectorWeightsx, xl, xh, pPixels);
        else
            computeLeastSquaresEndpointsRgb(pParams.numPixels, selectorsTemp1, pParams.pSelectorWeightsx, xl, xh, pPixels);

        vec4FMul(xl, xl, F_1_255);
        vec4FMul(xh, xh, F_1_255);

        if (!findOptimalSolution(mode, xl, xh, pParams, pResults))
            return 0;

        for (let i = 0; i < pParams.numPixels; i++)
        {
            let sel = selectorsTemp[i];
            if ((sel === maxSel) && (sel > 0))
                sel--;
            selectorsTemp1[i] = sel;
        }

        if (pParams.hasAlpha)
            computeLeastSquaresEndpointsRgba(pParams.numPixels, selectorsTemp1, pParams.pSelectorWeightsx, xl, xh, pPixels);
        else
            computeLeastSquaresEndpointsRgb(pParams.numPixels, selectorsTemp1, pParams.pSelectorWeightsx, xl, xh, pPixels);

        vec4FMul(xl, xl, F_1_255);
        vec4FMul(xh, xh, F_1_255);

        if (!findOptimalSolution(mode, xl, xh, pParams, pResults))
            return 0;

        for (let i = 0; i < pParams.numPixels; i++)
        {
            let sel = selectorsTemp[i];
            if ((sel === minSel) && (sel < (pParams.numSelectorWeights - 1)))
                sel++;
            else if ((sel === maxSel) && (sel > 0))
                sel--;
            selectorsTemp1[i] = sel;
        }

        if (pParams.hasAlpha)
            computeLeastSquaresEndpointsRgba(pParams.numPixels, selectorsTemp1, pParams.pSelectorWeightsx, xl, xh, pPixels);
        else
            computeLeastSquaresEndpointsRgb(pParams.numPixels, selectorsTemp1, pParams.pSelectorWeightsx, xl, xh, pPixels);

        vec4FMul(xl, xl, F_1_255);
        vec4FMul(xh, xh, F_1_255);

        if (!findOptimalSolution(mode, xl, xh, pParams, pResults))
            return 0;

        // In uber levels 2+, try taking more advantage of endpoint extrapolation by scaling the selectors in one direction or another.
        const uberErrThresh = (pParams.numPixels * 56) >> 4;
        if ((pCompParams.uberLevel >= 2) && (pResults.bestOverallErr > uberErrThresh))
        {
            const Q = (pCompParams.uberLevel >= 4) ? (pCompParams.uberLevel - 2) : 1;
            for (let ly = -Q; ly <= 1; ly++)
            {
                for (let hy = maxSelector - 1; hy <= (maxSelector + Q); hy++)
                {
                    if ((ly === 0) && (hy === maxSelector))
                        continue;

                    // (uint8_t)clampf(floorf(max * (sel - ly) / (hy - ly) + .5f), 0, max), each step in float.
                    for (let i = 0; i < pParams.numPixels; i++)
                        selectorsTemp1[i] = clampf(Math.floor(f32(f32(f32(maxSelector * (selectorsTemp[i] - ly)) / (hy - ly)) + 0.5)), 0, maxSelector);

                    //vec4F xl, xh;
                    vec4FSetScalar(xl, 0);
                    vec4FSetScalar(xh, 0);
                    if (pParams.hasAlpha)
                        computeLeastSquaresEndpointsRgba(pParams.numPixels, selectorsTemp1, pParams.pSelectorWeightsx, xl, xh, pPixels);
                    else
                        computeLeastSquaresEndpointsRgb(pParams.numPixels, selectorsTemp1, pParams.pSelectorWeightsx, xl, xh, pPixels);

                    vec4FMul(xl, xl, F_1_255);
                    vec4FMul(xh, xh, F_1_255);

                    if (!findOptimalSolution(mode, xl, xh, pParams, pResults))
                        return 0;
                }
            }
        }
    }

    if (mode === 1)
    {
        // Try encoding the partition as a single color by using the optimal singe colors tables to encode the block to its mean.
        const avgResults = cellAvgResults;
        copyColorCellCompressorResults(avgResults, pResults);
        // (int)(.5f + mean * 255.0f), in float, then truncation.
        const r = floatToInt32(f32(0.5 + f32(meanColor[0] * 255))), g = floatToInt32(f32(0.5 + f32(meanColor[1] * 255))), b = floatToInt32(f32(0.5 + f32(meanColor[2] * 255)));
        const avgErr = packMode1ToOneColor(pParams, avgResults, r, g, b, pResults.pSelectorsTemp);
        if (avgErr < pResults.bestOverallErr)
        {
            copyColorCellCompressorResults(pResults, avgResults);
            for (let i = 0; i < pParams.numPixels; i++)
                pResults.pSelectors[i] = pResults.pSelectorsTemp[i];
            pResults.bestOverallErr = avgErr;
        }
    }
    else if (mode === 7)
    {
        // Try encoding the partition as a single color by using the optimal singe colors tables to encode the block to its mean.
        const avgResults = cellAvgResults;
        copyColorCellCompressorResults(avgResults, pResults);
        const r = floatToInt32(f32(0.5 + f32(meanColor[0] * 255))), g = floatToInt32(f32(0.5 + f32(meanColor[1] * 255))), b = floatToInt32(f32(0.5 + f32(meanColor[2] * 255))), a = floatToInt32(f32(0.5 + f32(meanColor[3] * 255)));
        const avgErr = packMode7ToOneColor(pParams, avgResults, r, g, b, a, pResults.pSelectorsTemp, pParams.numPixels, pPixels);
        if (avgErr < pResults.bestOverallErr)
        {
            copyColorCellCompressorResults(pResults, avgResults);
            for (let i = 0; i < pParams.numPixels; i++)
                pResults.pSelectors[i] = pResults.pSelectorsTemp[i];
            pResults.bestOverallErr = avgErr;
        }
    }

    return pResults.bestOverallErr;
}

const estLowColor = new Uint8Array(4); // alloc: built once at module load
const estHighColor = new Uint8Array(4); // alloc: built once at module load
const estWeightedColors = new Uint8Array(8 * 4); // alloc: built once at module load
const estDots = new Int32Array(8); // alloc: built once at module load
const estThresh = new Int32Array(8 - 1); // alloc: built once at module load
const estL1 = new Int32Array(8); // alloc: built once at module load
const estCr1 = new Int32Array(8); // alloc: built once at module load
const estCb1 = new Int32Array(8); // alloc: built once at module load

/**
 * color_cell_compression_est_mode1: approximate mode 1 error of one subset,
 * stopping once it exceeds `bestErrSoFar`.
 *
 * In the perceptual branch the C stores the uint32 texel error in an int and
 * adds it to the uint64 total, which would sign-extend a value of 2^31 or
 * more. A texel error stays below 2^31 unless the weights are about ten times
 * the perceptual defaults; that wraparound is not reproduced.
 *
 * @param {number} numPixels Texel count.
 * @param {Uint8Array} pPixels RGBA texels.
 * @param {boolean} perceptual Whether to measure in YCbCr.
 * @param {Uint32Array} pweights Error weights.
 * @param {number} bestErrSoFar Error to beat.
 * @returns {number} The approximate error.
 */
function colorCellCompressionEstMode1(numPixels, pPixels, perceptual, pweights, bestErrSoFar)
{
    // Find RGB bounds as an approximation of the block's principle axis
    let lr = 255, lg = 255, lb = 255;
    let hr = 0, hg = 0, hb = 0;
    for (let i = 0; i < numPixels; i++)
    {
        const pC = i * 4;
        if (pPixels[pC] < lr) lr = pPixels[pC];
        if (pPixels[pC + 1] < lg) lg = pPixels[pC + 1];
        if (pPixels[pC + 2] < lb) lb = pPixels[pC + 2];
        if (pPixels[pC] > hr) hr = pPixels[pC];
        if (pPixels[pC + 1] > hg) hg = pPixels[pC + 1];
        if (pPixels[pC + 2] > hb) hb = pPixels[pC + 2];
    }

    const lowColor = colorQuadU8Set(estLowColor, lr, lg, lb, 0);
    const highColor = colorQuadU8Set(estHighColor, hr, hg, hb, 0);

    // Place endpoints at bbox diagonals and compute interpolated colors
    const N = 8;
    const weightedColors = estWeightedColors;

    weightedColors.set(lowColor, 0);
    weightedColors.set(highColor, (N - 1) * 4);
    for (let i = 1; i < (N - 1); i++)
    {
        weightedColors[i * 4] = (lowColor[0] * (64 - gBc7Weights3[i]) + highColor[0] * gBc7Weights3[i] + 32) >> 6;
        weightedColors[i * 4 + 1] = (lowColor[1] * (64 - gBc7Weights3[i]) + highColor[1] * gBc7Weights3[i] + 32) >> 6;
        weightedColors[i * 4 + 2] = (lowColor[2] * (64 - gBc7Weights3[i]) + highColor[2] * gBc7Weights3[i] + 32) >> 6;
    }

    // Compute dots and thresholds
    const ar = highColor[0] - lowColor[0];
    const ag = highColor[1] - lowColor[1];
    const ab = highColor[2] - lowColor[2];

    const dots = estDots;
    for (let i = 0; i < N; i++)
        dots[i] = weightedColors[i * 4] * ar + weightedColors[i * 4 + 1] * ag + weightedColors[i * 4 + 2] * ab;

    const thresh = estThresh;
    for (let i = 0; i < (N - 1); i++)
        thresh[i] = (dots[i] + dots[i + 1] + 1) >> 1;

    let totalErr = 0;
    if (perceptual)
    {
        // Transform block's interpolated colors to YCbCr
        const l1 = estL1, cr1 = estCr1, cb1 = estCb1;
        for (let j = 0; j < 8; j++)
        {
            const pE1 = j * 4;
            l1[j] = weightedColors[pE1] * 109 + weightedColors[pE1 + 1] * 366 + weightedColors[pE1 + 2] * 37;
            cr1[j] = (weightedColors[pE1] << 9) - l1[j];
            cb1[j] = (weightedColors[pE1 + 2] << 9) - l1[j];
        }

        for (let i = 0; i < numPixels; i++)
        {
            const pC = i * 4;

            const d = ar * pPixels[pC] + ag * pPixels[pC + 1] + ab * pPixels[pC + 2];

            // Find approximate selector
            let s = 0;
            if (d >= thresh[6])
                s = 7;
            else if (d >= thresh[5])
                s = 6;
            else if (d >= thresh[4])
                s = 5;
            else if (d >= thresh[3])
                s = 4;
            else if (d >= thresh[2])
                s = 3;
            else if (d >= thresh[1])
                s = 2;
            else if (d >= thresh[0])
                s = 1;

            // Compute error
            const l2 = pPixels[pC] * 109 + pPixels[pC + 1] * 366 + pPixels[pC + 2] * 37;
            const cr2 = (pPixels[pC] << 9) - l2;
            const cb2 = (pPixels[pC + 2] << 9) - l2;

            const dl = (l1[s] - l2) >> 8;
            const dcr = (cr1[s] - cr2) >> 8;
            const dcb = (cb1[s] - cb2) >> 8;

            // uint32 products and sum, stored to int.
            const ie = (Math.imul(Math.imul(pweights[0], dl), dl) + Math.imul(Math.imul(pweights[1], dcr), dcr) + Math.imul(Math.imul(pweights[2], dcb), dcb)) | 0;

            totalErr += ie;
            if (totalErr > bestErrSoFar)
                break;
        }
    }
    else
    {
        for (let i = 0; i < numPixels; i++)
        {
            const pC = i * 4;

            const d = ar * pPixels[pC] + ag * pPixels[pC + 1] + ab * pPixels[pC + 2];

            // Find approximate selector
            let s = 0;
            if (d >= thresh[6])
                s = 7;
            else if (d >= thresh[5])
                s = 6;
            else if (d >= thresh[4])
                s = 5;
            else if (d >= thresh[3])
                s = 4;
            else if (d >= thresh[2])
                s = 3;
            else if (d >= thresh[1])
                s = 2;
            else if (d >= thresh[0])
                s = 1;

            // Compute error
            const pE1 = s * 4;

            const dr = weightedColors[pE1] - pPixels[pC];
            const dg = weightedColors[pE1 + 1] - pPixels[pC + 1];
            const db = weightedColors[pE1 + 2] - pPixels[pC + 2];

            totalErr += (Math.imul(pweights[0], dr * dr) + Math.imul(pweights[1], dg * dg) + Math.imul(pweights[2], db * db)) >>> 0;
            if (totalErr > bestErrSoFar)
                break;
        }
    }

    return totalErr;
}

/**
 * color_cell_compression_est_mode7: approximate mode 7 error of one subset,
 * stopping once it exceeds `bestErrSoFar`. The perceptual branch has the same
 * int texel error as colorCellCompressionEstMode1.
 *
 * @param {number} numPixels Texel count.
 * @param {Uint8Array} pPixels RGBA texels.
 * @param {boolean} perceptual Whether to measure colour in YCbCr.
 * @param {Uint32Array} pweights Error weights.
 * @param {number} bestErrSoFar Error to beat.
 * @returns {number} The approximate error.
 */
function colorCellCompressionEstMode7(numPixels, pPixels, perceptual, pweights, bestErrSoFar)
{
    // Find RGB bounds as an approximation of the block's principle axis
    let lr = 255, lg = 255, lb = 255, la = 255;
    let hr = 0, hg = 0, hb = 0, ha = 0;
    for (let i = 0; i < numPixels; i++)
    {
        const pC = i * 4;
        if (pPixels[pC] < lr) lr = pPixels[pC];
        if (pPixels[pC + 1] < lg) lg = pPixels[pC + 1];
        if (pPixels[pC + 2] < lb) lb = pPixels[pC + 2];
        if (pPixels[pC + 3] < la) la = pPixels[pC + 3];

        if (pPixels[pC] > hr) hr = pPixels[pC];
        if (pPixels[pC + 1] > hg) hg = pPixels[pC + 1];
        if (pPixels[pC + 2] > hb) hb = pPixels[pC + 2];
        if (pPixels[pC + 3] > ha) ha = pPixels[pC + 3];
    }

    const lowColor = colorQuadU8Set(estLowColor, lr, lg, lb, la);
    const highColor = colorQuadU8Set(estHighColor, hr, hg, hb, ha);

    // Place endpoints at bbox diagonals and compute interpolated colors
    const N = 4;
    const weightedColors = estWeightedColors;

    weightedColors.set(lowColor, 0);
    weightedColors.set(highColor, (N - 1) * 4);
    for (let i = 1; i < (N - 1); i++)
    {
        weightedColors[i * 4] = (lowColor[0] * (64 - gBc7Weights2[i]) + highColor[0] * gBc7Weights2[i] + 32) >> 6;
        weightedColors[i * 4 + 1] = (lowColor[1] * (64 - gBc7Weights2[i]) + highColor[1] * gBc7Weights2[i] + 32) >> 6;
        weightedColors[i * 4 + 2] = (lowColor[2] * (64 - gBc7Weights2[i]) + highColor[2] * gBc7Weights2[i] + 32) >> 6;
        weightedColors[i * 4 + 3] = (lowColor[3] * (64 - gBc7Weights2[i]) + highColor[3] * gBc7Weights2[i] + 32) >> 6;
    }

    // Compute dots and thresholds
    const ar = highColor[0] - lowColor[0];
    const ag = highColor[1] - lowColor[1];
    const ab = highColor[2] - lowColor[2];
    const aa = highColor[3] - lowColor[3];

    const dots = estDots;
    for (let i = 0; i < N; i++)
        dots[i] = weightedColors[i * 4] * ar + weightedColors[i * 4 + 1] * ag + weightedColors[i * 4 + 2] * ab + weightedColors[i * 4 + 3] * aa;

    const thresh = estThresh;
    for (let i = 0; i < (N - 1); i++)
        thresh[i] = (dots[i] + dots[i + 1] + 1) >> 1;

    let totalErr = 0;
    if (perceptual)
    {
        // Transform block's interpolated colors to YCbCr
        const l1 = estL1, cr1 = estCr1, cb1 = estCb1;
        for (let j = 0; j < 4; j++)
        {
            const pE1 = j * 4;
            l1[j] = weightedColors[pE1] * 109 + weightedColors[pE1 + 1] * 366 + weightedColors[pE1 + 2] * 37;
            cr1[j] = (weightedColors[pE1] << 9) - l1[j];
            cb1[j] = (weightedColors[pE1 + 2] << 9) - l1[j];
        }

        for (let i = 0; i < numPixels; i++)
        {
            const pC = i * 4;

            const d = ar * pPixels[pC] + ag * pPixels[pC + 1] + ab * pPixels[pC + 2] + aa * pPixels[pC + 3];

            // Find approximate selector
            let s = 0;
            if (d >= thresh[2])
                s = 3;
            else if (d >= thresh[1])
                s = 2;
            else if (d >= thresh[0])
                s = 1;

            // Compute error
            const l2 = pPixels[pC] * 109 + pPixels[pC + 1] * 366 + pPixels[pC + 2] * 37;
            const cr2 = (pPixels[pC] << 9) - l2;
            const cb2 = (pPixels[pC + 2] << 9) - l2;

            const dl = (l1[s] - l2) >> 8;
            const dcr = (cr1[s] - cr2) >> 8;
            const dcb = (cb1[s] - cb2) >> 8;

            const dca = pPixels[pC + 3] - weightedColors[s * 4 + 3];

            // uint32 products and sum, stored to int.
            const ie = (Math.imul(Math.imul(pweights[0], dl), dl) + Math.imul(Math.imul(pweights[1], dcr), dcr) + Math.imul(Math.imul(pweights[2], dcb), dcb) + Math.imul(Math.imul(pweights[3], dca), dca)) | 0;

            totalErr += ie;
            if (totalErr > bestErrSoFar)
                break;
        }
    }
    else
    {
        for (let i = 0; i < numPixels; i++)
        {
            const pC = i * 4;

            const d = ar * pPixels[pC] + ag * pPixels[pC + 1] + ab * pPixels[pC + 2] + aa * pPixels[pC + 3];

            // Find approximate selector
            let s = 0;
            if (d >= thresh[2])
                s = 3;
            else if (d >= thresh[1])
                s = 2;
            else if (d >= thresh[0])
                s = 1;

            // Compute error
            const pE1 = s * 4;

            const dr = weightedColors[pE1] - pPixels[pC];
            const dg = weightedColors[pE1 + 1] - pPixels[pC + 1];
            const db = weightedColors[pE1 + 2] - pPixels[pC + 2];
            const da = weightedColors[pE1 + 3] - pPixels[pC + 3];

            totalErr += (Math.imul(pweights[0], dr * dr) + Math.imul(pweights[1], dg * dg) + Math.imul(pweights[2], db * db) + Math.imul(pweights[3], da * da)) >>> 0;
            if (totalErr > bestErrSoFar)
                break;
        }
    }

    return totalErr;
}

// This table contains bitmasks indicating which "key" partitions must be best ranked before this partition is worth evaluating.
// We first rank the best/most used 14 partitions (sorted by usefulness), record the best one found as the key partition, then use
// that to control the other partitions to evaluate. The quality loss is ~.08 dB RGB PSNR, the perf gain is up to ~11% (at uber level 0).
const gPartitionPredictors = new Uint32Array([ // alloc: built once at module load
    UINT32_MAX,
    UINT32_MAX,
    UINT32_MAX,
    UINT32_MAX,
    UINT32_MAX,
    (1 << 1) | (1 << 2) | (1 << 8),
    (1 << 1) | (1 << 3) | (1 << 7),
    UINT32_MAX,
    UINT32_MAX,
    (1 << 2) | (1 << 8) | (1 << 16),
    (1 << 7) | (1 << 3) | (1 << 15),
    UINT32_MAX,
    (1 << 8) | (1 << 14) | (1 << 16),
    (1 << 7) | (1 << 14) | (1 << 15),
    UINT32_MAX,
    UINT32_MAX,
    UINT32_MAX,
    UINT32_MAX,
    (1 << 14) | (1 << 15),
    (1 << 16) | (1 << 22) | (1 << 14),
    (1 << 17) | (1 << 24) | (1 << 14),
    (1 << 2) | (1 << 14) | (1 << 15) | (1 << 1),
    UINT32_MAX,
    (1 << 1) | (1 << 3) | (1 << 14) | (1 << 16) | (1 << 22),
    UINT32_MAX,
    (1 << 1) | (1 << 2) | (1 << 15) | (1 << 17) | (1 << 24),
    (1 << 1) | (1 << 3) | (1 << 22),
    UINT32_MAX,
    UINT32_MAX,
    UINT32_MAX,
    (1 << 14) | (1 << 15) | (1 << 16) | (1 << 17),
    UINT32_MAX,
    UINT32_MAX,
    (1 << 1) | (1 << 2) | (1 << 3) | (1 << 27) | (1 << 4) | (1 << 24),
    (1 << 14) | (1 << 15) | (1 << 16) | (1 << 11) | (1 << 17) | (1 << 27)
]);

// Partition order sorted by usage frequency across a large test corpus. Pattern 34 (checkerboard) must appear in slot 34.
// Using a sorted order allows the user to decrease the # of partitions to scan with minimal loss in quality.
const sSortedPartitionOrder = new Uint8Array([ // alloc: built once at module load
    1 - 1, 14 - 1, 2 - 1, 3 - 1, 16 - 1, 15 - 1, 11 - 1, 17 - 1,
    4 - 1, 24 - 1, 27 - 1, 7 - 1, 8 - 1, 22 - 1, 20 - 1, 30 - 1,
    9 - 1, 5 - 1, 10 - 1, 21 - 1, 6 - 1, 32 - 1, 23 - 1, 18 - 1,
    19 - 1, 12 - 1, 13 - 1, 31 - 1, 25 - 1, 26 - 1, 29 - 1, 28 - 1,
    33 - 1, 34 - 1, 35 - 1, 46 - 1, 47 - 1, 52 - 1, 50 - 1, 51 - 1,
    49 - 1, 39 - 1, 40 - 1, 38 - 1, 54 - 1, 53 - 1, 55 - 1, 37 - 1,
    58 - 1, 59 - 1, 56 - 1, 42 - 1, 41 - 1, 43 - 1, 44 - 1, 60 - 1,
    45 - 1, 57 - 1, 48 - 1, 36 - 1, 61 - 1, 64 - 1, 63 - 1, 62 - 1
]);

const estimateSubsetColors = [ new Uint8Array(16 * 4), new Uint8Array(16 * 4) ]; // alloc: built once at module load
const estimateSubsetTotalColors = new Uint32Array(2); // alloc: built once at module load

/**
 * estimate_partition: estimates the best two-subset partition for mode 1 or
 * mode 7 by scanning partitions in usage order with the approximate errors.
 *
 * @param {Uint8Array} pPixels The block's 16 RGBA texels.
 * @param {Bc7encCompressBlockParams} pCompParams Encoder params.
 * @param {Uint32Array} pweights Error weights.
 * @param {number} mode 1 or 7.
 * @returns {number} The estimated partition.
 */
function estimatePartition(pPixels, pCompParams, pweights, mode)
{
    const totalPartitions = minimumu(pCompParams.maxPartitionsMode, BC7ENC_MAX_PARTITIONS1);
    if (totalPartitions <= 1)
        return 0;

    let bestErr = UINT64_MAX;
    let bestPartition = 0;

    let bestKeyPartition = 0;

    for (let partitionIter = 0; (partitionIter < totalPartitions) && (bestErr > 0); partitionIter++)
    {
        const partition = sSortedPartitionOrder[partitionIter];

        // Check to see if we should bother evaluating this partition at all, depending on the best partition found from the first 14.
        if (pCompParams.modePartitionEstimationFilterbank)
        {
            if ((partitionIter >= 14) && (partitionIter <= 34))
            {
                const bestKeyPartitionBitmask = 1 << (bestKeyPartition + 1);
                if ((gPartitionPredictors[partition] & bestKeyPartitionBitmask) === 0)
                {
                    if (partitionIter === 34)
                        break;

                    continue;
                }
            }
        }

        const pPartition = partition * 16;

        const subsetColors = estimateSubsetColors;
        const subsetTotalColors = estimateSubsetTotalColors;
        subsetTotalColors[0] = 0;
        subsetTotalColors[1] = 0;
        for (let index = 0; index < 16; index++)
        {
            const subset = gBc7Partition2[pPartition + index];
            const to = subsetTotalColors[subset]++ * 4;
            subsetColors[subset][to] = pPixels[index * 4];
            subsetColors[subset][to + 1] = pPixels[index * 4 + 1];
            subsetColors[subset][to + 2] = pPixels[index * 4 + 2];
            subsetColors[subset][to + 3] = pPixels[index * 4 + 3];
        }

        let totalSubsetErr = 0;
        for (let subset = 0; (subset < 2) && (totalSubsetErr < bestErr); subset++)
        {
            if (mode === 7)
                totalSubsetErr += colorCellCompressionEstMode7(subsetTotalColors[subset], subsetColors[subset], pCompParams.perceptual, pweights, bestErr);
            else
                totalSubsetErr += colorCellCompressionEstMode1(subsetTotalColors[subset], subsetColors[subset], pCompParams.perceptual, pweights, bestErr);
        }

        if (totalSubsetErr < bestErr)
        {
            bestErr = totalSubsetErr;
            bestPartition = partition;
        }

        // If the checkerboard pattern doesn't get the highest ranking vs. the previous (lower frequency) patterns, then just stop now because statistically the subsequent patterns won't do well either.
        if ((partition === 34) && (bestPartition !== 34))
            break;

        if (partitionIter === 13)
            bestKeyPartition = bestPartition;

    } // partition

    return bestPartition;
}

/**
 * set_block_bits: appends `numBits` bits of `val` to the block, least
 * significant first. The C advances `*pCur_ofs`; this returns the new offset.
 *
 * @param {Uint8Array} pBytes Block storage.
 * @param {number} offset Byte offset of the block in `pBytes`.
 * @param {number} val Value to write.
 * @param {number} numBits Bit count.
 * @param {number} curOfs Current bit offset.
 * @returns {number} The bit offset after the write.
 */
function setBlockBits(pBytes, offset, val, numBits, curOfs)
{
    while (numBits)
    {
        const n = minimumu(8 - (curOfs & 7), numBits);
        pBytes[offset + (curOfs >> 3)] |= (val << (curOfs & 7));
        val >>>= n;
        numBits -= n;
        curOfs += n;
    }
    return curOfs;
}

const encodeColorSelectors = new Uint8Array(16); // alloc: built once at module load
const encodeAlphaSelectors = new Uint8Array(16); // alloc: built once at module load
const encodeLow = [ new Uint8Array(4), new Uint8Array(4), new Uint8Array(4) ]; // alloc: built once at module load
const encodeHigh = [ new Uint8Array(4), new Uint8Array(4), new Uint8Array(4) ]; // alloc: built once at module load
const encodePbits = [ new Uint32Array(2), new Uint32Array(2), new Uint32Array(2) ]; // alloc: built once at module load
const encodeAnchor = new Int32Array(3); // alloc: built once at module load

/**
 * encode_bc7_block: packs optimisation results into a 16-byte BC7 block,
 * flipping each subset so its anchor index has a clear high bit.
 *
 * @param {Uint8Array} pBlock Destination storage.
 * @param {number} offset Byte offset of the block in `pBlock`.
 * @param {Bc7OptimizationResults} pResults Results to pack.
 */
function encodeBc7Block(pBlock, offset, pResults)
{
    const bestMode = pResults.mode;

    const totalSubsets = gBc7NumSubsets[bestMode];
    const totalPartitions = 1 << gBc7PartitionBits[bestMode];
    //const uint32_t num_rotations = 1 << g_bc7_rotation_bits[best_mode];
    //const uint32_t num_index_selectors = (best_mode == 4) ? 2 : 1;

    let pPartition, partitionBase;
    if (totalSubsets === 1)
    {
        pPartition = gBc7Partition1;
        partitionBase = 0;
    }
    else if (totalSubsets === 2)
    {
        pPartition = gBc7Partition2;
        partitionBase = pResults.partition * 16;
    }
    else
    {
        pPartition = gBc7Partition3;
        partitionBase = pResults.partition * 16;
    }

    const colorSelectors = encodeColorSelectors;
    colorSelectors.set(pResults.selectors);

    const alphaSelectors = encodeAlphaSelectors;
    alphaSelectors.set(pResults.alphaSelectors);

    const low = encodeLow, high = encodeHigh;
    const pbits = encodePbits;
    for (let k = 0; k < 3; k++)
    {
        low[k].set(pResults.low[k]);
        high[k].set(pResults.high[k]);
        pbits[k].set(pResults.pbits[k]);
    }

    const anchor = encodeAnchor;
    anchor.fill(-1);

    for (let k = 0; k < totalSubsets; k++)
    {
        let anchorIndex = 0;
        if (k)
        {
            if ((totalSubsets === 3) && (k === 1))
                anchorIndex = gBc7TableAnchorIndexThirdSubset1[pResults.partition];
            else if ((totalSubsets === 3) && (k === 2))
                anchorIndex = gBc7TableAnchorIndexThirdSubset2[pResults.partition];
            else
                anchorIndex = gBc7TableAnchorIndexSecondSubset[pResults.partition];
        }

        anchor[k] = anchorIndex;

        const colorIndexBits = getBc7ColorIndexSize(bestMode, pResults.indexSelector);
        const numColorIndices = 1 << colorIndexBits;

        if (colorSelectors[anchorIndex] & (numColorIndices >> 1))
        {
            for (let i = 0; i < 16; i++)
                if (pPartition[partitionBase + i] === k)
                    colorSelectors[i] = (numColorIndices - 1) - colorSelectors[i];

            if (getBc7ModeHasSeperateAlphaSelectors(bestMode))
            {
                for (let q = 0; q < 3; q++)
                {
                    const t = low[k][q];
                    low[k][q] = high[k][q];
                    high[k][q] = t;
                }
            }
            else
            {
                for (let q = 0; q < 4; q++)
                {
                    const t = low[k][q];
                    low[k][q] = high[k][q];
                    high[k][q] = t;
                }
            }

            if (!gBc7ModeHasSharedPBits[bestMode])
            {
                const t = pbits[k][0];
                pbits[k][0] = pbits[k][1];
                pbits[k][1] = t;
            }
        }

        if (getBc7ModeHasSeperateAlphaSelectors(bestMode))
        {
            const alphaIndexBits = getBc7AlphaIndexSize(bestMode, pResults.indexSelector);
            const numAlphaIndices = 1 << alphaIndexBits;

            if (alphaSelectors[anchorIndex] & (numAlphaIndices >> 1))
            {
                for (let i = 0; i < 16; i++)
                    if (pPartition[partitionBase + i] === k)
                        alphaSelectors[i] = (numAlphaIndices - 1) - alphaSelectors[i];

                const t = low[k][3];
                low[k][3] = high[k][3];
                high[k][3] = t;
            }
        }
    }

    pBlock.fill(0, offset, offset + BC7ENC_BLOCK_SIZE);

    let curBitOfs = 0;
    curBitOfs = setBlockBits(pBlock, offset, 1 << bestMode, bestMode + 1, curBitOfs);

    if ((bestMode === 4) || (bestMode === 5))
        curBitOfs = setBlockBits(pBlock, offset, pResults.rotation, 2, curBitOfs);

    if (bestMode === 4)
        curBitOfs = setBlockBits(pBlock, offset, pResults.indexSelector, 1, curBitOfs);

    if (totalPartitions > 1)
        curBitOfs = setBlockBits(pBlock, offset, pResults.partition, (totalPartitions === 64) ? 6 : 4, curBitOfs);

    const totalComps = (bestMode >= 4) ? 4 : 3;
    for (let comp = 0; comp < totalComps; comp++)
    {
        for (let subset = 0; subset < totalSubsets; subset++)
        {
            curBitOfs = setBlockBits(pBlock, offset, low[subset][comp], (comp === 3) ? gBc7AlphaPrecisionTable[bestMode] : gBc7ColorPrecisionTable[bestMode], curBitOfs);
            curBitOfs = setBlockBits(pBlock, offset, high[subset][comp], (comp === 3) ? gBc7AlphaPrecisionTable[bestMode] : gBc7ColorPrecisionTable[bestMode], curBitOfs);
        }
    }

    if (gBc7ModeHasPBits[bestMode])
    {
        for (let subset = 0; subset < totalSubsets; subset++)
        {
            curBitOfs = setBlockBits(pBlock, offset, pbits[subset][0], 1, curBitOfs);
            if (!gBc7ModeHasSharedPBits[bestMode])
                curBitOfs = setBlockBits(pBlock, offset, pbits[subset][1], 1, curBitOfs);
        }
    }

    for (let y = 0; y < 4; y++)
    {
        for (let x = 0; x < 4; x++)
        {
            const idx = x + y * 4;

            let n = pResults.indexSelector ? getBc7AlphaIndexSize(bestMode, pResults.indexSelector) : getBc7ColorIndexSize(bestMode, pResults.indexSelector);

            if ((idx === anchor[0]) || (idx === anchor[1]) || (idx === anchor[2]))
                n--;

            curBitOfs = setBlockBits(pBlock, offset, pResults.indexSelector ? alphaSelectors[idx] : colorSelectors[idx], n, curBitOfs);
        }
    }

    if (getBc7ModeHasSeperateAlphaSelectors(bestMode))
    {
        for (let y = 0; y < 4; y++)
        {
            for (let x = 0; x < 4; x++)
            {
                const idx = x + y * 4;

                let n = pResults.indexSelector ? getBc7ColorIndexSize(bestMode, pResults.indexSelector) : getBc7AlphaIndexSize(bestMode, pResults.indexSelector);

                if ((idx === anchor[0]) || (idx === anchor[1]) || (idx === anchor[2]))
                    n--;

                curBitOfs = setBlockBits(pBlock, offset, pResults.indexSelector ? colorSelectors[idx] : alphaSelectors[idx], n, curBitOfs);
            }
        }
    }
}

const mode5Results5 = createColorCellCompressorResults();
const mode5SelectorsTemp = new Uint8Array(16); // alloc: built once at module load
const mode5TrialAlphaSelectors = new Uint8Array(16); // alloc: built once at module load
const mode5Vals = new Int32Array(4); // alloc: built once at module load
const mode5XlXh = new Float32Array(2); // alloc: built once at module load

/**
 * handle_alpha_block_mode5: mode 5 trial, RGB by colour cell compression and
 * alpha by a separate two-bit fit. The C returns the mode 5 error and the
 * alpha error through pointers; its caller reads only the first, which this
 * returns.
 *
 * @param {Uint8Array} pPixels The block's 16 RGBA texels.
 * @param {Bc7encCompressBlockParams} pCompParams Encoder params.
 * @param {ColorCellCompressorParams} pParams Cell params, set here for mode 5.
 * @param {number} loA Lowest alpha in the block.
 * @param {number} hiA Highest alpha in the block.
 * @param {Bc7OptimizationResults} pOptResults5 Receives the mode 5 solution.
 * @returns {number} The mode 5 error, colour plus alpha.
 */
function handleAlphaBlockMode5(pPixels, pCompParams, pParams, loA, hiA, pOptResults5)
{
    pParams.pSelectorWeights = gBc7Weights2;
    pParams.pSelectorWeightsx = gBc7Weights2x;
    pParams.numSelectorWeights = 4;

    pParams.compBits = 7;
    pParams.hasPbits = false;
    pParams.endpointsSharePbit = false;
    pParams.hasAlpha = false;

    pParams.perceptual = pCompParams.perceptual;

    pParams.numPixels = 16;
    pParams.pPixels = pPixels;

    const results5 = mode5Results5;
    results5.pSelectors = pOptResults5.selectors;

    results5.pSelectorsTemp = mode5SelectorsTemp;

    let mode5Err = colorCellCompression(5, pParams, results5, pCompParams);
    let mode5AlphaErr;

    pOptResults5.low[0].set(results5.lowEndpoint);
    pOptResults5.high[0].set(results5.highEndpoint);

    if (loA === hiA)
    {
        mode5AlphaErr = 0;
        pOptResults5.low[0][3] = loA;
        pOptResults5.high[0][3] = hiA;
        pOptResults5.alphaSelectors.fill(0);
    }
    else
    {
        mode5AlphaErr = UINT64_MAX;

        const totalPasses = (pCompParams.uberLevel >= 1) ? 3 : 2;
        for (let pass = 0; pass < totalPasses; pass++)
        {
            const vals = mode5Vals;
            vals[0] = loA;
            vals[3] = hiA;

            const wS1 = 21, wS2 = 43;
            vals[1] = (vals[0] * (64 - wS1) + vals[3] * wS1 + 32) >> 6;
            vals[2] = (vals[0] * (64 - wS2) + vals[3] * wS2 + 32) >> 6;

            const trialAlphaSelectors = mode5TrialAlphaSelectors;

            let trialAlphaErr = 0;
            for (let i = 0; i < 16; i++)
            {
                const a = pParams.pPixels[i * 4 + 3];

                let s = 0;
                let be = iabs32(a - vals[0]);
                let e = iabs32(a - vals[1]); if (e < be) { be = e; s = 1; }
                e = iabs32(a - vals[2]); if (e < be) { be = e; s = 2; }
                e = iabs32(a - vals[3]); if (e < be) { be = e; s = 3; }

                trialAlphaSelectors[i] = s;

                // (uint32_t)(be * be) * m_weights[3], uint32 arithmetic.
                const aErr = Math.imul(be * be, pParams.weights[3]) >>> 0;

                trialAlphaErr += aErr;
            }

            if (trialAlphaErr < mode5AlphaErr)
            {
                mode5AlphaErr = trialAlphaErr;
                pOptResults5.low[0][3] = loA;
                pOptResults5.high[0][3] = hiA;
                pOptResults5.alphaSelectors.set(trialAlphaSelectors);
            }

            if (pass !== (totalPasses - 1))
            {
                computeLeastSquaresEndpointsA(16, trialAlphaSelectors, gBc7Weights2x, mode5XlXh, pParams.pPixels);
                const xl = mode5XlXh[0], xh = mode5XlXh[1];

                // (int)floor(x + .5f): float add, double floor, then the (int) cast.
                let newLoA = clampi(floatToInt32(Math.floor(f32(xl + 0.5))), 0, 255);
                let newHiA = clampi(floatToInt32(Math.floor(f32(xh + 0.5))), 0, 255);
                if (newLoA > newHiA)
                {
                    const t = newLoA;
                    newLoA = newHiA;
                    newHiA = t;
                }

                if ((newLoA === loA) && (newHiA === hiA))
                    break;

                loA = newLoA;
                hiA = newHiA;
            }
        }

        mode5Err += mode5AlphaErr;
    }

    return mode5Err;
}

const blockParams = createColorCellCompressorParams();
const blockSelectorsTemp = new Uint8Array(16); // alloc: built once at module load
const blockResults6 = createColorCellCompressorResults();
const blockOptResults = createBc7OptimizationResults();
const blockOptResults5 = createBc7OptimizationResults();
const blockOptResults7 = createBc7OptimizationResults();
const blockSubsetColors = [ new Uint8Array(16 * 4), new Uint8Array(16 * 4) ]; // alloc: built once at module load
const blockSubsetTotalColors = new Uint32Array(2); // alloc: built once at module load
const blockSubsetPixelIndex = [ new Uint8Array(16), new Uint8Array(16) ]; // alloc: built once at module load
const blockSubsetSelectors = [ new Uint8Array(16), new Uint8Array(16) ]; // alloc: built once at module load
const blockSubsetResults = [ createColorCellCompressorResults(), createColorCellCompressorResults() ];

/**
 * handle_alpha_block: tries modes 6, 5 and 7 and encodes the best.
 *
 * @param {Uint8Array} pBlock Destination storage.
 * @param {number} offset Byte offset of the block.
 * @param {Uint8Array} pPixels The block's 16 RGBA texels.
 * @param {Bc7encCompressBlockParams} pCompParams Encoder params.
 * @param {ColorCellCompressorParams} pParams Cell params, weights already set.
 */
function handleAlphaBlock(pBlock, offset, pPixels, pCompParams, pParams)
{
    pParams.pSelectorWeights = gBc7Weights4;
    pParams.pSelectorWeightsx = gBc7Weights4x;
    pParams.numSelectorWeights = 16;
    pParams.compBits = 7;
    pParams.hasPbits = true;
    pParams.endpointsSharePbit = false;
    pParams.hasAlpha = true;
    pParams.perceptual = pCompParams.perceptual;
    pParams.numPixels = 16;
    pParams.pPixels = pPixels;

    const optResults6 = blockOptResults, optResults5 = blockOptResults5, optResults7 = blockOptResults7;

    const results6 = blockResults6;
    results6.pSelectors = optResults6.selectors;
    const selectorsTemp = blockSelectorsTemp;
    results6.pSelectorsTemp = selectorsTemp;

    let bestErr = colorCellCompression(6, pParams, results6, pCompParams);
    let bestMode = 6;

    if ((bestErr > 0) && (pCompParams.useMode5ForAlpha))
    {
        let loA = 255, hiA = 0;
        for (let i = 0; i < 16; i++)
        {
            const a = pPixels[i * 4 + 3];
            loA = minimumu(loA, a);
            hiA = maximumu(hiA, a);
        }

        const mode5Err = handleAlphaBlockMode5(pPixels, pCompParams, pParams, loA, hiA, optResults5);

        if (mode5Err < bestErr)
        {
            bestErr = mode5Err;
            bestMode = 5;
        }
    }

    if ((bestErr > 0) && (pCompParams.useMode7ForAlpha))
    {
        const trialPartition = estimatePartition(pPixels, pCompParams, pParams.weights, 7);

        pParams.pSelectorWeights = gBc7Weights2;
        pParams.pSelectorWeightsx = gBc7Weights2x;
        pParams.numSelectorWeights = 4;
        pParams.compBits = 5;
        pParams.hasPbits = true;
        pParams.endpointsSharePbit = false;
        pParams.hasAlpha = true;

        const pPartition = trialPartition * 16;

        const subsetColors = blockSubsetColors;

        const subsetTotalColors7 = blockSubsetTotalColors;
        subsetTotalColors7[0] = 0;
        subsetTotalColors7[1] = 0;

        const subsetPixelIndex7 = blockSubsetPixelIndex;
        const subsetSelectors7 = blockSubsetSelectors;
        const subsetResults7 = blockSubsetResults;

        for (let idx = 0; idx < 16; idx++)
        {
            const p = gBc7Partition2[pPartition + idx];
            const to = subsetTotalColors7[p] * 4;
            subsetColors[p][to] = pPixels[idx * 4];
            subsetColors[p][to + 1] = pPixels[idx * 4 + 1];
            subsetColors[p][to + 2] = pPixels[idx * 4 + 2];
            subsetColors[p][to + 3] = pPixels[idx * 4 + 3];
            subsetPixelIndex7[p][subsetTotalColors7[p]] = idx;
            subsetTotalColors7[p]++;
        }

        let trialErr = 0;
        for (let subset = 0; subset < 2; subset++)
        {
            pParams.numPixels = subsetTotalColors7[subset];
            pParams.pPixels = subsetColors[subset];

            const pResults = subsetResults7[subset];
            pResults.pSelectors = subsetSelectors7[subset];
            pResults.pSelectorsTemp = selectorsTemp;
            const err = colorCellCompression(7, pParams, pResults, pCompParams);
            trialErr += err;
            if (trialErr > bestErr)
                break;

        } // subset

        if (trialErr < bestErr)
        {
            bestErr = trialErr;
            bestMode = 7;
            optResults7.mode = 7;
            optResults7.partition = trialPartition;
            optResults7.indexSelector = 0;
            optResults7.rotation = 0;
            for (let subset = 0; subset < 2; subset++)
            {
                for (let i = 0; i < subsetTotalColors7[subset]; i++)
                    optResults7.selectors[subsetPixelIndex7[subset][i]] = subsetSelectors7[subset][i];
                optResults7.low[subset].set(subsetResults7[subset].lowEndpoint);
                optResults7.high[subset].set(subsetResults7[subset].highEndpoint);
                optResults7.pbits[subset][0] = subsetResults7[subset].pbits[0];
                optResults7.pbits[subset][1] = subsetResults7[subset].pbits[1];
            }
        }
    }

    if (bestMode === 7)
    {
        encodeBc7Block(pBlock, offset, optResults7);
    }
    else if (bestMode === 5)
    {
        optResults5.mode = 5;
        optResults5.partition = 0;
        optResults5.rotation = 0;
        optResults5.indexSelector = 0;

        encodeBc7Block(pBlock, offset, optResults5);
    }
    else if (bestMode === 6)
    {
        optResults6.mode = 6;
        optResults6.partition = 0;
        optResults6.low[0].set(results6.lowEndpoint);
        optResults6.high[0].set(results6.highEndpoint);
        optResults6.pbits[0][0] = results6.pbits[0];
        optResults6.pbits[0][1] = results6.pbits[1];
        optResults6.rotation = 0;
        optResults6.indexSelector = 0;

        encodeBc7Block(pBlock, offset, optResults6);
    }
}

/**
 * handle_opaque_block: tries modes 6 and 1 and encodes the best.
 *
 * @param {Uint8Array} pBlock Destination storage.
 * @param {number} offset Byte offset of the block.
 * @param {Uint8Array} pPixels The block's 16 RGBA texels.
 * @param {Bc7encCompressBlockParams} pCompParams Encoder params.
 * @param {ColorCellCompressorParams} pParams Cell params, weights already set.
 */
function handleOpaqueBlock(pBlock, offset, pPixels, pCompParams, pParams)
{
    const selectorsTemp = blockSelectorsTemp;

    // Mode 6
    const optResults = blockOptResults;

    pParams.pSelectorWeights = gBc7Weights4;
    pParams.pSelectorWeightsx = gBc7Weights4x;
    pParams.numSelectorWeights = 16;
    pParams.compBits = 7;
    pParams.hasPbits = true;
    pParams.endpointsSharePbit = false;
    pParams.perceptual = pCompParams.perceptual;
    pParams.numPixels = 16;
    pParams.pPixels = pPixels;
    pParams.hasAlpha = false;

    const results6 = blockResults6;
    results6.pSelectors = optResults.selectors;
    results6.pSelectorsTemp = selectorsTemp;

    let bestErr = colorCellCompression(6, pParams, results6, pCompParams);

    optResults.mode = 6;
    optResults.partition = 0;
    optResults.low[0].set(results6.lowEndpoint);
    optResults.high[0].set(results6.highEndpoint);
    optResults.pbits[0][0] = results6.pbits[0];
    optResults.pbits[0][1] = results6.pbits[1];
    optResults.indexSelector = 0;
    optResults.rotation = 0;

    // Mode 1
    if ((bestErr > 0) && (pCompParams.maxPartitionsMode > 0))
    {
        const trialPartition = estimatePartition(pPixels, pCompParams, pParams.weights, 1);

        pParams.pSelectorWeights = gBc7Weights3;
        pParams.pSelectorWeightsx = gBc7Weights3x;
        pParams.numSelectorWeights = 8;
        pParams.compBits = 6;
        pParams.hasPbits = true;
        pParams.endpointsSharePbit = true;

        const pPartition = trialPartition * 16;

        const subsetColors = blockSubsetColors;

        const subsetTotalColors1 = blockSubsetTotalColors;
        subsetTotalColors1[0] = 0;
        subsetTotalColors1[1] = 0;

        const subsetPixelIndex1 = blockSubsetPixelIndex;
        const subsetSelectors1 = blockSubsetSelectors;
        const subsetResults1 = blockSubsetResults;

        for (let idx = 0; idx < 16; idx++)
        {
            const p = gBc7Partition2[pPartition + idx];
            const to = subsetTotalColors1[p] * 4;
            subsetColors[p][to] = pPixels[idx * 4];
            subsetColors[p][to + 1] = pPixels[idx * 4 + 1];
            subsetColors[p][to + 2] = pPixels[idx * 4 + 2];
            subsetColors[p][to + 3] = pPixels[idx * 4 + 3];
            subsetPixelIndex1[p][subsetTotalColors1[p]] = idx;
            subsetTotalColors1[p]++;
        }

        let trialErr = 0;
        for (let subset = 0; subset < 2; subset++)
        {
            pParams.numPixels = subsetTotalColors1[subset];
            pParams.pPixels = subsetColors[subset];

            const pResults = subsetResults1[subset];
            pResults.pSelectors = subsetSelectors1[subset];
            pResults.pSelectorsTemp = selectorsTemp;
            const err = colorCellCompression(1, pParams, pResults, pCompParams);

            trialErr += err;
            if (trialErr > bestErr)
                break;

        } // subset

        if (trialErr < bestErr)
        {
            bestErr = trialErr;
            optResults.mode = 1;
            optResults.partition = trialPartition;
            for (let subset = 0; subset < 2; subset++)
            {
                for (let i = 0; i < subsetTotalColors1[subset]; i++)
                    optResults.selectors[subsetPixelIndex1[subset][i]] = subsetSelectors1[subset][i];
                optResults.low[subset].set(subsetResults1[subset].lowEndpoint);
                optResults.high[subset].set(subsetResults1[subset].highEndpoint);
                optResults.pbits[subset][0] = subsetResults1[subset].pbits[0];
            }
        }
    }

    encodeBc7Block(pBlock, offset, optResults);
}

/**
 * Resets `params` to linear RGBA weights (bc7enc_compress_block_params_init_linear_weights).
 *
 * @param {Bc7encCompressBlockParams} params Params to change.
 * @returns {void}
 */
export function bc7encCompressBlockParamsInitLinearWeights(params)
{
    params.perceptual = false;
    params.weights[0] = 1;
    params.weights[1] = 1;
    params.weights[2] = 1;
    params.weights[3] = 1;
}

/**
 * Resets `params` to perceptual YCbCrA weights (bc7enc_compress_block_params_init_perceptual_weights).
 *
 * @param {Bc7encCompressBlockParams} params Params to change.
 * @returns {void}
 */
export function bc7encCompressBlockParamsInitPerceptualWeights(params)
{
    params.perceptual = true;
    params.weights[0] = 128;
    params.weights[1] = 64;
    params.weights[2] = 16;
    params.weights[3] = 32;
}

/**
 * Builds encoder params with bc7enc_compress_block_params_init's defaults:
 * all 64 mode 1 partitions, least squares and the partition filterbank on,
 * uber level 0, modes 5 and 7 allowed for alpha, perceptual weights.
 *
 * @returns {Bc7encCompressBlockParams} Fresh params.
 */
export function bc7encCompressBlockParamsInit()
{
    const p = {
        maxPartitionsMode: 0,
        weights: new Uint32Array(4), // alloc: the caller's params, built once per encoder
        uberLevel: 0,
        perceptual: false,
        tryLeastSquares: false,
        modePartitionEstimationFilterbank: false,
        useMode5ForAlpha: false,
        useMode7ForAlpha: false
    };
    p.maxPartitionsMode = BC7ENC_MAX_PARTITIONS1;
    p.tryLeastSquares = true;
    p.modePartitionEstimationFilterbank = true;
    p.uberLevel = 0;
    p.useMode5ForAlpha = true;
    p.useMode7ForAlpha = true;
    bc7encCompressBlockParamsInitPerceptualWeights(p);
    return p;
}

// https://en.wikipedia.org/wiki/YCbCr#ITU-R_BT.709_conversion
// The C folds these constant float expressions in float; so does each f32 here.
const PR_WEIGHT_HALF = f32(0.5 / f32(1 - f32(0.2126)));
const PB_WEIGHT_HALF = f32(0.5 / f32(1 - f32(0.0722)));
const PR_WEIGHT = f32(PR_WEIGHT_HALF * PR_WEIGHT_HALF);
const PB_WEIGHT = f32(PB_WEIGHT_HALF * PB_WEIGHT_HALF);

/**
 * Encodes one 4x4 block (bc7enc_compress_block). Blocks with any alpha below
 * 255 use mode 6, 5 or 7; opaque blocks use mode 6 or 1. The block is always
 * encoded.
 *
 * @param {Uint8Array} output Destination storage; 16 bytes are written at `offset`.
 * @param {number} offset Byte offset of the block in `output`.
 * @param {Uint8Array} pixels 64 bytes: 16 RGBA texels, R first, row-major.
 * @param {Bc7encCompressBlockParams} params Encoder params from bc7encCompressBlockParamsInit.
 * @returns {boolean} Whether the block had any texel with alpha below 255.
 */
export function bc7encCompressBlock(output, offset, pixels, params)
{
    const pPixels = pixels;
    const pCompParams = params;

    const ccParams = blockParams;
    if (pCompParams.perceptual)
    {
        // (int)(weight * 4.0f [* pr_weight]): uint32 to float, float multiplies,
        // the (int) cast, then the store to uint32.
        ccParams.weights[0] = floatToInt32(f32(f32(pCompParams.weights[0]) * 4));
        ccParams.weights[1] = floatToInt32(f32(f32(f32(pCompParams.weights[1]) * 4) * PR_WEIGHT));
        ccParams.weights[2] = floatToInt32(f32(f32(f32(pCompParams.weights[2]) * 4) * PB_WEIGHT));
        ccParams.weights[3] = pCompParams.weights[3] * 4;
    }
    else
        ccParams.weights.set(pCompParams.weights);

    for (let i = 0; i < 16; i++)
    {
        if (pPixels[i * 4 + 3] < 255)
        {
            handleAlphaBlock(output, offset, pPixels, pCompParams, ccParams);
            return true;
        }
    }
    handleOpaqueBlock(output, offset, pPixels, pCompParams, ccParams);
    return false;
}
