import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { BitmapDimensions, HostBitmap } from "../../npm/dist/global/imageio/index.js";
import { CjsPngFormat } from "../../npm/dist/resource/formats/png/index.js";
import { Tr2HostBitmap } from "../../npm/dist/trinity/core/Tr2HostBitmap.js";
import { Tr2AsyncSave } from "../../npm/dist/trinity/resources/Tr2AsyncSave.js";
import { blue, BlueResManQueue, CjsBlueResOutputMemory } from "../../npm/dist/blue/index.js";

/** A 16 x 8 Trinity bitmap holding a decoded PNG. */
async function DecodedBitmap()
{
  const rgba = Uint8Array.from({ length: 16 * 8 * 4 }, (_, i) => (i * 37 + 11) & 255);
  const decoded = new HostBitmap();
  await CjsPngFormat.readImageNativeAsync(await CjsPngFormat.writeAsync({ width: 16, height: 8, data: rgba }), {}, decoded);
  const bitmap = new Tr2HostBitmap();
  bitmap.Swap(decoded);
  return bitmap;
}

/** A memory output for `res:` files, registered for one test. */
function MemoryOutput(t)
{
  const output = new CjsBlueResOutputMemory();
  blue.outputs.RegisterOutput(output);
  t.after(() => blue.outputs.UnregisterOutput(output));
  return output;
}

test("Trinity bitmap destruction releases CPU bytes while retaining native dimensions and external views", () =>
{
  const bitmap = new Tr2HostBitmap(), peer = new Tr2HostBitmap();
  const format = Tr2HostBitmap.PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM;
  assert.equal(bitmap.Create(2, 2, 1, format), true);
  assert.equal(peer.Create(2, 2, 1, format), true);
  const retained = bitmap.GetRawData();
  retained.fill(23);
  peer.GetRawData().fill(51);
  for (let repeat = 0; repeat < 2; repeat++)
  {
    bitmap.Destruct();
    assert.equal(bitmap.IsValid(), false);
    assert.equal(bitmap.GetRawData(), null);
    assert.equal(bitmap.GetRawDataSize(), 0);
    assert.deepEqual([bitmap.GetWidth(), bitmap.GetHeight()], [2, 2]);
    assert.ok(retained.every(value => value === 23));
    assert.equal(peer.IsValid(), true);
    assert.ok(peer.GetRawData().every(value => value === 51));
  }
  peer.Destruct();
});

test("maintained Trinity host bitmap shares native storage with a decoded PNG", async () =>
{
  const rgba = Uint8Array.from({ length: 16 * 8 * 4 }, (_, i) => (i * 37 + 11) & 255);
  const bytes = await CjsPngFormat.writeAsync({ width: 16, height: 8, data: rgba });
  const decoded = new HostBitmap();
  await CjsPngFormat.readImageNativeAsync(bytes, {}, decoded);
  assert.ok(decoded.GetWidth() > 0);
  assert.ok(decoded.GetHeight() > 0);
  const expected = [decoded.GetWidth(), decoded.GetHeight(), decoded.GetRawDataSize()];
  const bitmap = new Tr2HostBitmap();
  bitmap.Swap(decoded);
  // Carbon's first base is IRoot (Tr2HostBitmap.h:21-22); HostBitmap, with its BitmapDimensions, is a second base.
  assert.equal(Object.getPrototypeOf(Tr2HostBitmap.prototype), IRoot.prototype);
  assert.equal(bitmap instanceof HostBitmap, false);
  assert.equal(BeClasses.DynamicCast(bitmap, HostBitmap), bitmap);
  assert.equal(BeClasses.DynamicCast(bitmap, BitmapDimensions), bitmap);
  assert.deepEqual([bitmap.width, bitmap.height, bitmap.GetRawDataSize()], expected);
  // The READ rows width, height and format store at _width, _height and _format; values do not carry READ rows.
  assert.deepEqual([bitmap._width, bitmap._height, bitmap._format], [bitmap.GetWidth(), bitmap.GetHeight(), bitmap.GetFormat()]);
  bitmap.SetValues({ name: "decoded-png" });
  assert.equal(bitmap._name, "decoded-png");
  assert.equal(bitmap.name, "decoded-png");
  const control = new Tr2HostBitmap();
  Object.defineProperty(control, "width", { value: 0 });
  control.Swap(bitmap);
  assert.notEqual(control.width, control.GetWidth(),
    "negative control: the old independent width snapshot diverges from native storage");
  assert.equal(existsSync(new URL("../../src/trinity/generated/trinityCore/Tr2HostBitmap.js", import.meta.url)), false);
  const manifest = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  assert.equal(manifest.exports["./trinity/generated/trinityCore/Tr2HostBitmap.js"], null);
});

test("PopulateMargin clamps the inner block's edge pixels into the border, as Tr2HostBitmap.cpp:387-443", () =>
{
  const bitmap = new Tr2HostBitmap();
  assert.equal(bitmap.Create(4, 4, 1, Tr2HostBitmap.PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM), true);
  const bytes = bitmap.GetRawData();
  for (let i = 0; i < 16; i++) bytes[i * 4] = i;

  assert.equal(bitmap.PopulateMargin(2), false, "a margin of half the width or more");
  assert.equal(bitmap.PopulateMargin(1), true);
  // Rows of the first byte of each pixel; the corners are not written.
  assert.deepEqual(Array.from({ length: 16 }, (_, i) => bytes[i * 4]), [
    0, 5, 6, 3,
    5, 5, 6, 6,
    9, 9, 10, 10,
    12, 9, 10, 15
  ]);
});

test("Tr2HostBitmap's Destroy cleans up through its Tr2AsyncSave base (Tr2HostBitmap.cpp:25-29)", () =>
{
  const bitmap = new Tr2HostBitmap();
  assert.deepEqual([ bitmap.IsSaving(), bitmap.IsSaveCompleted(), bitmap.IsSaveSucceeded() ], [ false, true, false ]);
  assert.equal(BeClasses.DynamicCast(bitmap, Tr2AsyncSave), bitmap);
  bitmap.Destroy();
  // CleanupAsyncSave( false ) records a save that did not fail (Tr2AsyncSave.cpp:114-116).
  assert.deepEqual([ bitmap.IsSaving(), bitmap.IsSaveCompleted(), bitmap.IsSaveSucceeded() ], [ false, true, true ]);
});
