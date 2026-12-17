import { CARBON_BACKEND_IMMEDIATE_CONSTANTS_SYMBOL } from "../../../../format/carbonEffect/carbonEffectBackendBlock.js";

/**
 * The longest immediate constant buffer written as a WGSL constant array; a longer one is bound as data.
 *
 * Chrome on D3D12 takes longer to compile the array the longer it is, and draws nothing meanwhile. Measured on
 * ReflectionFilterActivision128 cut to length: 0.4 s at 32 rows, 0.5 s at 64, 0.9 s at 128, 9 s at 256 and 33 s at 512.
 * Bound, it takes 0.2 s at any length. Its own table has 2524 rows; every other shipped one has 40 or fewer.
 */
const MAX_ARRAY_ROWS = 64;

/** The register the bound table takes: the first past D3D11's t0 to t127, so no shader declares it. */
const IMMEDIATE_CONSTANTS_REGISTER = 128;

/**
 * Whether an immediate constant buffer is bound as data rather than written as a constant array.
 * @param {number} rowCount How many rows it has.
 * @returns {boolean} Whether it is bound.
 */
function IsBound(rowCount)
{
    return rowCount > MAX_ARRAY_ROWS;
}

/**
 * The binding a long immediate constant buffer is read through.
 * @param {object[][]|null} rows The buffer's rows, or null when the shader has none.
 * @returns {object[]} The IR binding, or nothing when it is written as a constant array.
 */
export function immediateConstantBufferBindings(rows)
{
    if (rows === null || !IsBound(rows.length)) return [];

    return [ {
        kind: "binding",
        id: `sampled-resource:space0:range${IMMEDIATE_CONSTANTS_REGISTER}`,
        resourceKind: "sampled-resource",
        operandType: "immediate_constant_buffer",
        declarationOffset: -1,
        registerIndex: IMMEDIATE_CONSTANTS_REGISTER,
        range: {
            bindingModel: "sm5.0-register",
            rangeId: null,
            lowerBound: IMMEDIATE_CONSTANTS_REGISTER,
            upperBound: IMMEDIATE_CONSTANTS_REGISTER,
            unbounded: false,
            registerCount: 1,
            registerSpace: 0
        },
        accessPattern: null,
        resourceDimension: null,
        structureStride: 16,
        returnType: null,
        synthetic: "immediate-constants"
    } ];
}

/** The bound table's WGSL layout: read-only storage, so one array holds any length D3D allows. */
export const IMMEDIATE_CONSTANTS_LAYOUT = {
    declaration: "var<storage, read>",
    type: "array<vec4<f32>>",
    structureStride: 16,
    buffer: {
        type: "read-only-storage",
        hasDynamicOffset: false,
        minBindingSize: 16
    }
};

/**
 * The module-scope name an immediate constant buffer's rows are read by.
 * @param {number} rowCount How many rows it has.
 * @returns {string} The name.
 */
export function immediateConstantBufferName(rowCount)
{
    return IsBound(rowCount) ? CARBON_BACKEND_IMMEDIATE_CONSTANTS_SYMBOL : "icb";
}

/**
 * The bits of a bound immediate constant buffer.
 * @param {object[][]} rows The buffer's rows.
 * @returns {Uint32Array|null} Four words a row, or null when it is not bound.
 */
export function immediateConstantBufferWords(rows)
{
    return !IsBound(rows.length) ? null : Uint32Array.from(rows.flatMap(row => row.map(value => value.uint32)));
}
