// A long immediate constant buffer is several constant arrays: WGSL guarantees 2047 elements for one, D3D allows 4096.
import test from "node:test";
import assert from "node:assert/strict";
import {
    immediateConstantBufferLines, immediateConstantBufferNames, immediateConstantBufferRow
} from "../../../../../npm/dist/resource/formats/webgpu/core/wgsl/immediateConstantBuffer.js";

const rows = count => Array.from({ length: count }, (_, index) => `row${index}`);

/** Reads a row the way the emitted WGSL does: its arrays, and the tests of `icbRow`. */
function read(lines, index)
{
    const arrays = new Map(), body = lines.find(line => line.startsWith("fn icbRow"));
    for (const line of lines)
    {
        const match = /^const (\w+) = array<vec4<f32>, (\d+)>\((.*)\);$/.exec(line);
        if (!match) continue;
        const values = match[3].split(", ");
        assert.equal(values.length, Number(match[2]), `${match[1]} says how long it is`);
        assert.ok(values.length <= 2047, `${match[1]} fits one constant array`);
        arrays.set(match[1], values);
    }
    for (const [ , , limit, name, offset ] of body.matchAll(/(if \(i < (\d+)\) \{ )?return (\w+)\[i(?: - (\d+))?\];/g))
    {
        if (limit === undefined || index < Number(limit)) return arrays.get(name)[index - Number(offset ?? 0)];
    }
}

test("a buffer that fits is one array, indexed directly", () =>
{
    assert.deepEqual(immediateConstantBufferLines(rows(2)), [ "const icb = array<vec4<f32>, 2>(row0, row1);" ]);
    assert.equal(immediateConstantBufferLines(rows(2047)).length, 1);
    assert.equal(immediateConstantBufferRow(2047, "i32(a)"), "icb[i32(a)]");
    assert.deepEqual(immediateConstantBufferNames(2047), [ "icb" ]);
});

for (const count of [ 2048, 2524, 4096 ])
test(`a buffer of ${count} rows is split, and every row reads back`, () =>
{
    const lines = immediateConstantBufferLines(rows(count));
    for (const index of [ 0, 1, 2046, 2047, 2048, 4093, 4094, 4095 ].filter(index => index < count))
        assert.equal(read(lines, index), `row${index}`);
    assert.equal(immediateConstantBufferRow(count, 7), "icbRow(7)");

    const declared = lines.map(line => /^(?:const|fn) (\w+)/.exec(line)[1]);
    assert.deepEqual(immediateConstantBufferNames(count), declared, "every name it declares is taken");
});
