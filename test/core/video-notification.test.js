import assert from "node:assert/strict";
import test from "node:test";
import { VideoPlayer } from "../../npm/dist/core/platform/VideoPlayer.js";
import { TriTextureRes } from "../../npm/dist/trinity/resources/texture/TriTextureRes.js";

test("changing the video target invalidates presentation once without starting media", () =>
{
    const player = new VideoPlayer();
    const target = new TriTextureRes();
    const serial = player._serial;
    player._sampleRequest = {};
    player._texture = {};
    player._uploadedSource = {};
    player.SetBgraTexture(target);
    assert.equal(player.GetBgraTexture(), target);
    assert.equal(player._serial, serial + 1);
    assert.equal(player._sampleRequest, null);
    assert.equal(player._texture, null);
    assert.equal(player._uploadedSource, null);
    player.SetBgraTexture(target);
    assert.equal(player._serial, serial + 1);
    assert.equal(player.video, null);
});
