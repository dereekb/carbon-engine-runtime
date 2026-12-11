import assert from "node:assert/strict";
import test from "node:test";
import {
    DxgiFormat,
    StreamType,
    ReflectionMode,
    RenderingMode,
    TriBatchType,
    TRIEXTRAPOLATION
} from "../../../npm/dist/global/index.js";

test("exports canonical media and graphics tokens", () =>
{
    assert.equal(StreamType.STREAM_AUDIO_VIDEO, 3);
});

test("exports shared Trinity enum vocabulary", () =>
{
    assert.equal(TriBatchType.TRIBATCHTYPE_DISTORTION, 13);
    assert.equal(TriBatchType.TRIBATCHTYPE_COUNT_OF_BATCH_TYPES, 14);
    assert.equal(RenderingMode.RM_ANY, 0);
    assert.equal(RenderingMode.RM_ALPHA_ADDITIVE, 5);
    assert.equal(RenderingMode.RM_PREPASS_COLOR, 13);
    assert.equal(RenderingMode.RM_COUNT, 14);
    assert.equal(ReflectionMode.REFLECT_NEVER, 3);
    assert.deepEqual(TRIEXTRAPOLATION, {
        TRIEXT_NONE: 0,
        TRIEXT_CONSTANT: 1,
        TRIEXT_GRADIENT: 2,
        TRIEXT_CYCLE: 3
    });
});

test("exports the DXGI format enum", () =>
{
    assert.equal(DxgiFormat.BC7_UNORM, 98);
});
