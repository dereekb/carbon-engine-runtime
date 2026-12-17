import assert from "node:assert/strict";
import test from "node:test";
import { BitmapDimensions, HostBitmap } from "../../src/resource/imageio/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";

test("imageio defines none of its classes to Blue", () =>
{
    assert.equal(ClassInfo.hasData(BitmapDimensions), false);
    assert.equal(ClassInfo.hasData(HostBitmap), false);
});

test("Trinity defines the two its members name, with their fields outside the records", async () =>
{
    await import("../../src/trinity/core/imageioDefinitions.js");

    for (const Constructor of [ BitmapDimensions, HostBitmap ])
    {
        const info = ClassInfo.exposeToBlue(Constructor);
        assert.equal(info.classId, Constructor.name);
        assert.equal(info.storageMembers.length, 0);
        assert.equal(info.GetEntries().length, 0);
    }
});
