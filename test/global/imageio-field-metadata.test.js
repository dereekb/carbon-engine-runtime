import assert from "node:assert/strict";
import test from "node:test";
import { BitmapDimensions } from "../../src/global/imageio/BitmapDimensions.js";
import { HostBitmap } from "../../src/global/imageio/HostBitmap.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";

for (const Constructor of [ BitmapDimensions, HostBitmap ])
{
    test(`${Constructor.name} keeps image fields outside graph member metadata`, () =>
    {
        const info = ClassInfo.exposeToBlue(Constructor);
        assert.equal(info.storageMembers.length, 0);
        assert.equal(info.GetEntries().length, 0);
    });
}
