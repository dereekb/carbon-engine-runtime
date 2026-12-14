import { configureResourceManager } from "../support/configuredResMan.js";
import { StubContext } from "../support/stubContext.js";
import { blue } from "../../npm/dist/blue/index.js";
import assert from "node:assert/strict";
import test from "node:test";

import { BlueResMan, MotherLode } from "../../npm/dist/blue/index.js";
import { TriTextureRes } from "../../npm/dist/trinity/resources/texture/TriTextureRes.js";
import { HostBitmap } from "../../npm/dist/global/imageio/index.js";
import { PixelFormat } from "../../npm/dist/global/consts/renderContext/index.js";
import { RealizeTexture } from "../../npm/dist/trinity/core/Tr2ImageIOHelpers.js";
import "../support/frameLoop.js";

// Ours, not Carbon's: TriTextureRes.releaseBitmapAfterUpload lets a texture's CPU
// bitmap go once RealizeTexture makes its GPU texture, for textures their own
// source makes again. Carbon keeps m_loadedBitmap (TriTextureRes.cpp:606) for a
// device reset, a LOD change or a save; with the setting off, so does this port.

/** A 2x1 BGRA DDS, the legacy (non-DX10) header Carbon's reader accepts. */
function legacyDds(width, height, pixels)
{
  const header = new Uint8Array(128);
  const v = new DataView(header.buffer);
  v.setUint32(0, 0x20534444, true);
  v.setUint32(4, 124, true);
  v.setUint32(8, 0x1007, true);
  v.setUint32(12, height, true);
  v.setUint32(16, width, true);
  v.setUint32(28, 1, true);
  v.setUint32(76, 32, true);
  v.setUint32(80, 0x41, true);
  v.setUint32(88, 32, true);
  [ 0xFF0000, 0xFF00, 0xFF, 0xFF000000 ].forEach((mask, i) => v.setUint32(92 + i * 4, mask, true));
  v.setUint32(108, 0x1000, true);
  const out = new Uint8Array(128 + pixels.length);
  out.set(header);
  out.set(pixels, 128);
  return out;
}

const FILES = {
  "res:/x/a.dds": legacyDds(2, 1, [ 1, 2, 3, 255, 4, 5, 6, 255 ]),
  "res:/x/detail1.dds": legacyDds(2, 2, new Array(4).fill([ 1, 2, 3, 255 ]).flat()),
  "res:/x/detail2.dds": legacyDds(1, 1, [ 4, 5, 6, 255 ])
};

/** A manager serving the files above (or `files`), counting reads per path. */
async function manager(files = FILES, resMan = new BlueResMan())
{
  const reads = new Map();
  blue.resMan = resMan;
  resMan.Register({ source: { Read: path =>
  {
    reads.set(path, (reads.get(path) ?? 0) + 1);
    return path in files ? Promise.resolve(files[path]) : Promise.reject(new Error("no such file: " + path));
  } } });
  await configureResourceManager(resMan);
  return { resMan, reads };
}

/** Turns the setting on (or `value`) for one test and zeroes the counters; both are restored after it. */
function setting(t, value = true)
{
  const original = TriTextureRes.releaseBitmapAfterUpload, stats = { ...TriTextureRes.bitmapStats };
  TriTextureRes.releaseBitmapAfterUpload = value;
  for (const key in TriTextureRes.bitmapStats) TriTextureRes.bitmapStats[key] = 0;
  t.after(() =>
  {
    TriTextureRes.releaseBitmapAfterUpload = original;
    Object.assign(TriTextureRes.bitmapStats, stats);
  });
}

/** A small valid RGBA bitmap a caller publishes. */
function publishedBitmap()
{
  const bitmap = new HostBitmap();
  bitmap.Create(2, 2, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM);
  bitmap.GetMipRawData(0).fill(7);
  return bitmap;
}

test("off by default: the bitmap stays after upload, as Carbon keeps it", async (t) =>
{
  setting(t, TriTextureRes.releaseBitmapAfterUpload);
  assert.equal(TriTextureRes.releaseBitmapAfterUpload, false, "Carbon's behaviour is the default");
  const { resMan } = await manager();
  const texture = await resMan.FetchResource("res:/x/a.dds");
  const bitmap = texture.GetBitmap();
  assert.notEqual(RealizeTexture(texture, StubContext()), null);
  assert.equal(texture.GetBitmap(), bitmap, "the same bitmap");
  assert.equal(texture._bitmapReleased, false);
  assert.equal(TriTextureRes.bitmapStats.released, 0);
});

test("on: the bitmap goes after upload, and what the resource copied from it stays", async (t) =>
{
  setting(t);
  const { resMan } = await manager();
  const texture = await resMan.FetchResource("res:/x/a.dds");
  const before = {
    width: texture.GetWidth(), height: texture.GetHeight(), mips: texture.GetMipCount(), memory: texture.GetMemoryUsage(),
    format: texture.format, average: [ ...texture.averageColor ]
  };
  const context = StubContext();
  const made = RealizeTexture(texture, context);
  assert.notEqual(made, null);
  assert.equal(texture.GetBitmap(), null, "released");
  assert.equal(texture._bitmapReleased, true);
  assert.deepEqual({
    width: texture.GetWidth(), height: texture.GetHeight(), mips: texture.GetMipCount(), memory: texture.GetMemoryUsage(),
    format: texture.format, average: [ ...texture.averageColor ]
  }, before);
  assert.equal(texture.GetTexture(), made, "the GPU texture is untouched");
  assert.equal(RealizeTexture(texture, context), made, "a second bind finds it");
  assert.equal(texture.IsGood(), true);
  assert.equal(TriTextureRes.bitmapStats.released, 1);
  assert.equal(TriTextureRes.bitmapStats.releasedBytes, 8);
});

test("on, but kept: a texture its own source cannot make again keeps its bitmap", async (t) =>
{
  setting(t);
  const context = StubContext();

  // Pathless, with a bitmap a caller published.
  const pathless = new TriTextureRes();
  pathless.CreateFromHostBitmap(publishedBitmap());
  RealizeTexture(pathless, context);
  assert.notEqual(pathless.GetBitmap(), null, "pathless");

  const { resMan } = await manager();

  // A pathed texture whose bitmap a caller published over its load.
  const published = await resMan.FetchResource("res:/x/a.dds");
  published.CreateFromHostBitmap(publishedBitmap());
  RealizeTexture(published, context);
  assert.notEqual(published.GetBitmap(), null, "published");

  // A procedural colour.
  const colour = resMan.GetResource("dynamic:/color/1,0,0,1");
  await resMan.Ready(colour);
  assert.notEqual(RealizeTexture(colour, context), null);
  assert.notEqual(colour.GetBitmap(), null, "procedural");

  // KeepBitmap before the bind.
  const kept = await resMan.FetchResource("res:/x/detail1.dds");
  kept.KeepBitmap();
  RealizeTexture(kept, context);
  assert.notEqual(kept.GetBitmap(), null, "KeepBitmap");

  // Video, a wrapped render target and LOD.
  for (const [ name, field, value ] of [ [ "video", "videoController", {} ], [ "wrapped", "wrappedRenderTarget", null ], [ "lod", "lodEnabled", true ] ])
  {
    const texture = new TriTextureRes();
    texture._path = "res:/x/" + name + ".dds";
    texture.CreateFromHostBitmap(publishedBitmap());
    texture._bitmapFromSource = true;
    texture.texture = { IsValid: () => true };
    if (field === "wrappedRenderTarget") texture.wrappedRenderTarget = { KeepAlive() {} };
    else texture[field] = value;
    assert.equal(texture._ReleaseBitmapAfterUpload(), false, name);
    assert.notEqual(texture.GetBitmap(), null, name);
  }
  assert.equal(TriTextureRes.bitmapStats.released, 0);
});

test("releasing drops only the reference: a held bitmap stays valid with its bytes", async (t) =>
{
  setting(t);
  const { resMan } = await manager();
  const texture = await resMan.FetchResource("res:/x/a.dds");
  const held = texture.GetBitmap();
  const bytes = [ ...held.GetRawData() ];
  RealizeTexture(texture, StubContext());
  assert.equal(texture.GetBitmap(), null);
  assert.equal(held.IsValid(), true);
  assert.deepEqual([ ...held.GetRawData() ], bytes);
});

test("device loss: a released texture reloads in place, then is made and released again", async (t) =>
{
  setting(t);
  const { resMan, reads } = await manager();
  const texture = await resMan.FetchResource("res:/x/a.dds");
  const context = StubContext();
  const first = RealizeTexture(texture, context);
  assert.equal(texture.GetBitmap(), null);

  // Device loss destroys the backend texture underneath a prepared resource.
  first.Destroy();
  assert.equal(texture.IsPrepared(), true);
  assert.equal(RealizeTexture(texture, context), null, "the fallback binds meanwhile");
  assert.equal(TriTextureRes.bitmapStats.reloads, 1);
  assert.equal(texture.IsLoading(), true, "reloading in place");
  assert.equal(RealizeTexture(texture, context), null, "asked once");
  assert.equal(TriTextureRes.bitmapStats.reloads, 1);

  await resMan.Ready(texture);
  assert.equal(texture.IsGood(), true);
  assert.equal(reads.get("res:/x/a.dds"), 2, "read from its file again");
  const second = RealizeTexture(texture, context);
  assert.notEqual(second, null);
  assert.notEqual(second, first);
  assert.equal(texture.GetBitmap(), null, "released again");
  assert.equal(TriTextureRes.bitmapStats.released, 2);
  assert.equal(resMan.GetResource("res:/x/a.dds"), texture, "the same handle");
});

test("device loss: a released recipe texture reruns its recipe", async (t) =>
{
  setting(t);
  const { RegisterTextureArray } = await import("../../npm/dist/trinity/resources/index.js");
  const { resMan } = await manager();
  RegisterTextureArray(resMan);
  const path = "dynamic:/texturearray/res:/x/detail1.dds;res:/x/detail2.dds";
  const texture = resMan.GetResource(path);
  await resMan.Ready(texture);
  const context = StubContext();
  const first = RealizeTexture(texture, context);
  assert.equal(texture.GetBitmap(), null, "a recipe's output goes too");

  first.Destroy();
  assert.equal(RealizeTexture(texture, context), null);
  await resMan.Ready(texture);
  assert.equal(texture.IsGood(), true);
  const second = RealizeTexture(texture, context);
  assert.notEqual(second, null);
  assert.equal(texture.arraySize, 2, "the recipe ran again");
  assert.equal(TriTextureRes.bitmapStats.reloads, 1);
});

test("KeepBitmap after a release reloads in place, and the bitmap stays from then on", async (t) =>
{
  setting(t);
  const { resMan } = await manager();
  const texture = await resMan.FetchResource("res:/x/a.dds");
  const context = StubContext();
  const first = RealizeTexture(texture, context);
  assert.equal(texture.GetBitmap(), null);

  assert.equal(texture.KeepBitmap(), null, "null while it reloads");
  assert.equal(TriTextureRes.bitmapStats.reloads, 1);
  await resMan.Ready(texture);
  assert.notEqual(texture.GetBitmap(), null);
  const second = RealizeTexture(texture, context);
  assert.notEqual(second, null);
  assert.notEqual(second, first, "the reload remade it");
  assert.notEqual(texture.GetBitmap(), null, "kept");
  assert.equal(texture.KeepBitmap(), texture.GetBitmap());
});

test("a recipe reads a released texture input again for its build only", async (t) =>
{
  setting(t);
  const { RegisterTextureArray } = await import("../../npm/dist/trinity/resources/index.js");
  const { resMan, reads } = await manager();
  RegisterTextureArray(resMan);

  // The input is drawn (uploaded and released) before the recipe asks for it.
  const input = await resMan.FetchResource("res:/x/detail2.dds");
  const original = [ ...input.GetBitmap().GetMipRawData(0) ];
  RealizeTexture(input, StubContext());
  assert.equal(input.GetBitmap(), null);

  const texture = resMan.GetResource("dynamic:/texturearray/res:/x/detail1.dds;res:/x/detail2.dds");
  await resMan.Ready(texture);
  const bitmap = texture.GetBitmap();
  assert.equal(bitmap.GetArraySize(), 2);
  assert.deepEqual([ ...bitmap.GetMipRawData(0, 1).subarray(0, 4) ], original, "the layer is the input's original pixels");
  assert.equal(input.GetBitmap(), null, "the input keeps no bitmap");
  assert.equal(input._bitmapReleased, true);
  assert.equal(TriTextureRes.bitmapStats.rereads, 1);
  assert.equal(reads.get("res:/x/detail2.dds"), 2);

  // ReadBitmapAsync on its own: the bytes equal the original, and nothing is stored.
  const again = await input.ReadBitmapAsync();
  assert.deepEqual([ ...again.GetMipRawData(0) ], original);
  assert.equal(input.GetBitmap(), null);
  RealizeTexture(texture, StubContext());
  assert.equal(texture.GetBitmap(), null);
  assert.equal(await texture.ReadBitmapAsync(), null, "a released recipe texture's output is not a file");
});

test("a failed re-read answers null, counts the failure and leaves the texture alone", async (t) =>
{
  setting(t);
  const files = { ...FILES };
  const { resMan } = await manager(files);
  const input = await resMan.FetchResource("res:/x/a.dds");
  RealizeTexture(input, StubContext());
  delete files["res:/x/a.dds"];
  assert.equal(await input.ReadBitmapAsync(), null);
  assert.equal(TriTextureRes.bitmapStats.rereadFailures, 1);
  assert.equal(TriTextureRes.bitmapStats.rereads, 0);
  assert.equal(input.IsGood(), true, "the live texture is untouched");
});

test("a delete after a release forgets it and never revives the handle", async (t) =>
{
  setting(t);
  const { resMan } = await manager();
  const texture = await resMan.FetchResource("res:/x/a.dds");
  const context = StubContext();
  RealizeTexture(texture, context);
  assert.equal(texture._bitmapReleased, true);

  resMan.Delete("res:/x/a.dds");
  assert.equal(texture._bitmapReleased, false, "cleared by _OnShutdown");
  assert.equal(RealizeTexture(texture, context), null);
  assert.equal(texture.IsLoading(), false, "not revived");
  assert.equal(TriTextureRes.bitmapStats.reloads, 0);
});

test("a purge after a release goes through _OnShutdown, and the revival loads normally", async (t) =>
{
  setting(t);
  const { resMan } = await manager();
  const texture = await resMan.FetchResource("res:/x/a.dds");
  const context = StubContext();
  RealizeTexture(texture, context);

  // The manager's own purge: cleanup, then the purge mark (MotherLode _CleanupRecord, BlueResMan._MarkResourcePurged).
  resMan._CleanupResource(texture);
  resMan._MarkResourcePurged(texture);
  assert.equal(texture._bitmapReleased, false);

  texture.KeepAlive();
  assert.equal(texture.IsLoading(), true, "revived by the purge mark");
  assert.equal(RealizeTexture(texture, context), null, "no second reload of our own");
  assert.equal(TriTextureRes.bitmapStats.reloads, 0);
  await resMan.Ready(texture);
  assert.notEqual(RealizeTexture(texture, context), null);
  assert.equal(texture.GetBitmap(), null, "released again after the revival's upload");
});

test("a released texture the cache evicts comes back once through the purge path, and is released again", async (t) =>
{
  setting(t);
  let time = 1000;
  const clocked = new BlueResMan({ motherLode: new MotherLode({ now: () => time }), autoPurgePolicy: false });
  const { resMan, reads } = await manager(FILES, clocked);
  const texture = await resMan.FetchResource("res:/x/a.dds");
  const context = StubContext();
  const first = RealizeTexture(texture, context);
  assert.equal(texture._bitmapReleased, true);
  const bytes = texture.GetMemoryUsage();
  assert.ok(bytes > 0, "the release leaves the reported size");

  // Idle long enough to expire into a cache with room for it, then squeezed out.
  resMan.motherLode.SetCacheSize(bytes * 4);
  time += 10_000;
  resMan.activityTime = time;
  const swept = resMan.PurgeInactive({ time, maxIdleMilliseconds: 5 });
  assert.equal(swept.cached, 1);
  // No IsGood() here: it counts as use and would take the texture back out of the cache.
  assert.equal(texture.IsPrepared(), true, "held by the cache");
  assert.equal(texture._bitmapReleased, true);
  resMan.motherLode.SetCacheSize(0);
  assert.equal(texture._bitmapReleased, false, "cleared by _OnShutdown");
  assert.equal(texture.IsPrepared(), false);

  texture.KeepAlive();
  assert.equal(texture.IsLoading(), true, "revived by the purge mark");
  assert.equal(RealizeTexture(texture, context), null, "no second reload of our own");
  assert.equal(TriTextureRes.bitmapStats.reloads, 0);
  await resMan.Ready(texture);
  const second = RealizeTexture(texture, context);
  assert.notEqual(second, null);
  assert.notEqual(second, first);
  assert.equal(texture.GetBitmap(), null, "released again");
  assert.equal(TriTextureRes.bitmapStats.released, 2);
  assert.equal(reads.get("res:/x/a.dds"), 2);
});
