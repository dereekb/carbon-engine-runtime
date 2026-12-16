/**
 * WGSL lets an implementation refuse an array constructor of more than 2047 elements, and Chrome refuses to index a
 * constant array of more than 32 KB (2048 rows). D3D allows an immediate constant buffer of 4096 rows, so a longer one
 * is written as several constant arrays, read through one function.
 */
const MAX_ROWS = 2047;

/**
 * The name of one part of the immediate constant buffer.
 * @param {number} part The part, from 0.
 * @returns {string} The name: `icb`, then `icb1` and on.
 */
function PartName(part)
{
    return part === 0 ? "icb" : `icb${part}`;
}

/**
 * The module-scope names an immediate constant buffer takes.
 * @param {number} rowCount How many rows it has.
 * @returns {string[]} The names.
 */
export function immediateConstantBufferNames(rowCount)
{
    const parts = Array.from({ length: Math.ceil(rowCount / MAX_ROWS) }, (_, part) => PartName(part));
    return parts.length > 1 ? [ ...parts, "icbRow" ] : parts;
}

/**
 * The expression that reads one row.
 * @param {number} rowCount How many rows the buffer has.
 * @param {string|number} index The row, an i32 expression.
 * @returns {string} A `vec4<f32>` expression.
 */
export function immediateConstantBufferRow(rowCount, index)
{
    return rowCount > MAX_ROWS ? `icbRow(${index})` : `icb[${index}]`;
}

/**
 * The module-scope declarations of an immediate constant buffer.
 * @param {string[]} vectors Its rows, each a `vec4<f32>` expression.
 * @returns {string[]} The lines.
 */
export function immediateConstantBufferLines(vectors)
{
    const lines = [], cases = [];

    for (let start = 0, part = 0; start < vectors.length; start += MAX_ROWS, part++)
    {
        const rows = vectors.slice(start, start + MAX_ROWS);
        lines.push(`const ${PartName(part)} = array<vec4<f32>, ${rows.length}>(${rows.join(", ")});`);

        const read = `return ${PartName(part)}[${start === 0 ? "i" : `i - ${start}`}];`;
        cases.push(start + MAX_ROWS < vectors.length ? `if (i < ${start + MAX_ROWS}) { ${read} }` : read);
    }

    if (cases.length > 1) lines.push(`fn icbRow(i: i32) -> vec4<f32> { ${cases.join(" ")} }`);

    return lines;
}
