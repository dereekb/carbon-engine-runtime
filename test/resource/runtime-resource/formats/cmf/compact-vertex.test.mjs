import assert from "node:assert/strict";
import test from "node:test";
import { CjsCmfFormat } from "../../../../../src/resource/formats/cmf/index.js";
import { packVertexBuffer } from "../../../../../src/resource/formats/cmf/core/pack.js";
import { readElementComponent } from "../../../../../src/resource/formats/cmf/core/utils/vertex.js";
import { WebgpuVertexFormat } from "../../../../../src/trinityal/webgpu/core/vertexFormat.js";

const COMPACT = { boneIndexType: "UInt8", boneWeightType: "UInt8Norm", packedTangentLegacyType: "UInt8Norm" };

/**
 * A three-vertex skinned piece shaped like scene-director's hull cut.
 *
 * @param {number} bindings Bone bindings on the mesh.
 * @returns {object} The shared root.
 */
function piece(bindings = 2)
{
    return {
        meshes: [ {
            name: "piece",
            boneBindings: Array.from({ length: bindings }, (_, index) => ({ name: `bone${index}` })),
            vertex: {
                position: [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ],
                texcoord0: [ 0, 0, 1, 0, 0, 1 ],
                blendIndice: [ 1, 0, 0, 0, 0, 1, 0, 0, bindings - 1, 0, 0, 0 ],
                blendWeight: [ 1, 0, 0, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0 ],
                packedTangentLegacy: [ 0.25, 0.5, 0.75, 1, 0, 0, 0, 1, 0.1, 0.2, 0.3, 0.4 ]
            },
            indices: [ { name: "main", bytesPerIndex: 2, faces: [ 0, 1, 2 ] } ]
        } ]
    };
}

/**
 * Reads one vertex element's components back out of a packed buffer.
 *
 * @param {Uint8Array} bytes Packed vertex bytes.
 * @param {number} stride Vertex stride.
 * @param {object} element Declaration element.
 * @param {number} vertex Vertex index.
 * @returns {Array<number>} The components.
 */
function readBack(bytes, stride, element, vertex)
{
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const size = element.type === "Float32" ? 4 : 1;
    return Array.from({ length: element.elementCount }, (_, index) =>
        readElementComponent(view, vertex * stride + element.offset + index * size, element.type));
}

test("loadShared keeps the 52 B skinned piece layout by default", () =>
{
    const mesh = CjsCmfFormat.loadShared(piece()).meshes[0];
    assert.deepEqual(mesh.decl.map(element => element.type), [ "Float32", "Float32", "UInt16", "Float32", "UInt16Norm" ]);
    assert.equal(mesh.lods[0].vb.stride, 52);
});

test("loadShared packs a compact 32 B piece layout on request", () =>
{
    const mesh = CjsCmfFormat.loadShared(piece(), COMPACT).meshes[0];
    assert.deepEqual(mesh.decl.map(element => [ element.usage, element.type, element.offset ]), [
        [ "Position", "Float32", 0 ],
        [ "TexCoord", "Float32", 12 ],
        [ "BoneIndices", "UInt8", 20 ],
        [ "BoneWeights", "UInt8Norm", 24 ],
        [ "PackedTangentLegacy", "UInt8Norm", 28 ]
    ]);
    assert.equal(mesh.lods[0].vb.stride, 32);
    assert.deepEqual(mesh.decl.slice(2).map(element => WebgpuVertexFormat(element)), [ "uint8x4", "unorm8x4", "unorm8x4" ]);

    // One option alone moves only its own channel.
    const tangentWide = CjsCmfFormat.loadShared(piece(), { ...COMPACT, packedTangentLegacyType: "UInt16Norm" }).meshes[0];
    assert.equal(tangentWide.lods[0].vb.stride, 36);
});

test("the compact layout round-trips indices exactly and weights and tangents within 1/255", () =>
{
    const shared = piece();
    const mesh = CjsCmfFormat.loadShared(shared, COMPACT).meshes[0];
    const { bytes, stride } = packVertexBuffer(mesh.decl, mesh.vertex);
    assert.equal(stride, 32);
    const source = shared.meshes[0].vertex;
    const channel = { BoneIndices: source.blendIndice, BoneWeights: source.blendWeight, PackedTangentLegacy: source.packedTangentLegacy };
    for (const element of mesh.decl.filter(entry => channel[entry.usage]))
    {
        for (let vertex = 0; vertex < 3; vertex++)
        {
            const actual = readBack(bytes, stride, element, vertex);
            const expected = channel[element.usage].slice(vertex * 4, vertex * 4 + 4);
            const tolerance = element.usage === "BoneIndices" ? 0 : 0.5 / 255;
            actual.forEach((value, index) =>
                assert.ok(Math.abs(value - expected[index]) <= tolerance, `${element.usage}[${vertex}][${index}] ${value} vs ${expected[index]}`));
        }
    }
});

test("UInt8 bone indices are refused past 255 bone bindings", () =>
{
    assert.throws(() => CjsCmfFormat.writeShared(piece(256), COMPACT), /more than 255 bindings/);
    assert.doesNotThrow(() => CjsCmfFormat.loadShared(piece(255), COMPACT));
});
