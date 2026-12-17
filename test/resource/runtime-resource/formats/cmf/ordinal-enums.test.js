import assert from "node:assert/strict";
import test from "node:test";
import { Usage, ElementType, MeshTopology, SectionType, SectionCompression, AnimationChannelTargetType, Interpolation } from "../../../../../npm/dist/resource/formats/cmf/core/constants.js";

test("Usage preserves every original ordinal wire value", () =>
{
    const values = Usage;
    const originalNames = ["Position","Normal","Tangent","Binormal","TexCoord","Color","BoneIndices","BoneWeights","PackedTangent","PackedTangentLegacy"];
    assert.equal(Object.keys(values).length, originalNames.length);
    for (const [index, name] of originalNames.entries())
    {
        assert.equal(values[name], index, name);
        assert.equal(Object.keys(values)[index], name);
    }
});

test("ElementType preserves every original ordinal wire value", () =>
{
    const values = ElementType;
    const originalNames = ["Float32","Float16","UInt16Norm","UInt16","Int16Norm","Int16","UInt8Norm","UInt8","Int8Norm","Int8"];
    assert.equal(Object.keys(values).length, originalNames.length);
    for (const [index, name] of originalNames.entries())
    {
        assert.equal(values[name], index, name);
        assert.equal(Object.keys(values)[index], name);
    }
});

test("MeshTopology preserves every original ordinal wire value", () =>
{
    const values = MeshTopology;
    const originalNames = ["TriangleList","PointList"];
    assert.equal(Object.keys(values).length, originalNames.length);
    for (const [index, name] of originalNames.entries())
    {
        assert.equal(values[name], index, name);
        assert.equal(Object.keys(values)[index], name);
    }
});

test("SectionType preserves every original ordinal wire value", () =>
{
    const values = SectionType;
    const originalNames = ["Data","GpuBuffer","Metadata"];
    assert.equal(Object.keys(values).length, originalNames.length);
    for (const [index, name] of originalNames.entries())
    {
        assert.equal(values[name], index, name);
        assert.equal(Object.keys(values)[index], name);
    }
});

test("SectionCompression preserves every original ordinal wire value", () =>
{
    const values = SectionCompression;
    const originalNames = ["None","MeshOptimizerVertexBuffer","MeshOptimizerIndexBuffer"];
    assert.equal(Object.keys(values).length, originalNames.length);
    for (const [index, name] of originalNames.entries())
    {
        assert.equal(values[name], index, name);
        assert.equal(Object.keys(values)[index], name);
    }
});

test("AnimationChannelTargetType preserves every original ordinal wire value", () =>
{
    const values = AnimationChannelTargetType;
    const originalNames = ["BonePosition","BoneRotation","BoneScale","MorphTarget","Other"];
    assert.equal(Object.keys(values).length, originalNames.length);
    for (const [index, name] of originalNames.entries())
    {
        assert.equal(values[name], index, name);
        assert.equal(Object.keys(values)[index], name);
    }
});

test("Interpolation preserves every original ordinal wire value", () =>
{
    const values = Interpolation;
    const originalNames = ["Step","Linear"];
    assert.equal(Object.keys(values).length, originalNames.length);
    for (const [index, name] of originalNames.entries())
    {
        assert.equal(values[name], index, name);
        assert.equal(Object.keys(values)[index], name);
    }
});
