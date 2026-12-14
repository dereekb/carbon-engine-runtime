// Ours: a recipe (TriTextureRes.LoadPipeline) waits for an input whose bitmap was let go. Carbon keeps m_loadedBitmap
// for the resource's life (TriTextureRes.cpp:606), so its fence of loads is enough. Here a texture that was drawn has
// let its bitmap go (textureCpuDataMode ON_REQUEST); GetBitmap answers null and loads it again. scene-director's
// faded cut faces are recipes over a hull's own maps, which the hull is drawing.
import assert from "node:assert/strict";
import test from "node:test";
import { blue, BlueResMan } from "../../npm/dist/blue/index.js";
import { RealizeTexture } from "../../npm/dist/trinity/core/Tr2ImageIOHelpers.js";
import { Tr2RenderContext_GetMainThreadRenderContext, TriTextureRes } from "../../npm/dist/trinity/index.js";
import { CpuDataMode } from "../../npm/dist/trinity/resources/cpuDataMode.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { configureResourceManager } from "../support/configuredResMan.js";
import "../support/frameLoop.js";

/** A one-row BGRA DDS with the legacy header, `width` pixels of `value`. */
function dds(width, value)
{
  const bytes = new Uint8Array(128 + width * 4).fill(value, 128);
  const v = new DataView(bytes.buffer);
  v.setUint32(0, 0x20534444, true);
  v.setUint32(4, 124, true);
  v.setUint32(8, 0x1007, true);
  v.setUint32(12, 1, true);
  v.setUint32(16, width, true);
  v.setUint32(28, 1, true);
  v.setUint32(76, 32, true);
  v.setUint32(80, 0x41, true);
  v.setUint32(88, 32, true);
  [ 0xFF0000, 0xFF00, 0xFF, 0xFF000000 ].forEach((mask, i) => v.setUint32(92 + i * 4, mask, true));
  v.setUint32(108, 0x1000, true);
  return bytes;
}

const A = "res:/recipe/a.dds", B = "res:/recipe/b.dds";

/** A manager over two files and the stub AL; `held` files wait for their release, `gone` ones fail to read. */
async function setup(t)
{
  const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
  const al = new Tr2RenderContextALStub();
  al.CreateDevice({ mode: { width: 64, height: 64 } });
  context.SetRenderContextAL(al);
  const previousMode = TriTextureRes.textureCpuDataMode;
  TriTextureRes.textureCpuDataMode = CpuDataMode.ON_REQUEST;
  t.after(() => { context.SetRenderContextAL(previousAL); TriTextureRes.textureCpuDataMode = previousMode; });

  const files = new Map([ [ A, dds(2, 10) ], [ B, dds(4, 20) ] ]), reads = [], held = new Map();
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  resMan.Register({ source: { Read: async path =>
  {
    reads.push(path);
    if (held.has(path)) await held.get(path);
    if (!files.has(path)) throw new Error("no such file: " + path);
    return files.get(path);
  } } });
  await configureResourceManager(resMan);

  /** Loads a texture and draws it, which lets its bitmap go. */
  const draw = async path =>
  {
    const texture = resMan.GetResource(path);
    await resMan.Ready(texture);
    RealizeTexture(texture, context);
    assert.equal(texture.loadedBitmap, null, "precondition: the drawn texture let its bitmap go");
    return texture;
  };

  /** Runs a recipe over textures (factory suffix "") and answers the width of each input's bitmap, or null. */
  const recipe = async (...paths) =>
  {
    const seen = [];
    const texture = new TriTextureRes();
    await texture.LoadPipeline({
      GetResourceDependencies: () => paths,
      Execute: async (_result, inputs) =>
      {
        for (const path of paths) seen.push(inputs.get(path) === null ? null : inputs.get(path).GetWidth());
        return false;
      }
    }, resMan, "");
    return seen;
  };

  return { context, resMan, files, reads, held, draw, recipe };
}

test("a recipe over a texture that was drawn waits for its bitmap", async t =>
{
  const { context, reads, draw, recipe } = await setup(t);
  const input = await draw(A);

  assert.deepEqual(await recipe(A), [ 2 ]);
  assert.deepEqual(reads, [ A, A ], "by reading the file once more");
  assert.equal(input.IsGood(), true);
  assert.equal(RealizeTexture(input, context).IsValid(), true, "and the input still draws");
});

test("two recipes over one drawn texture both get its bitmap, from one load", async t =>
{
  const { reads, draw, recipe } = await setup(t);
  await draw(A);

  assert.deepEqual(await Promise.all([ recipe(A), recipe(A) ]), [ [ 2 ], [ 2 ] ]);
  assert.deepEqual(reads, [ A, A ]);
});

test("an input drawn while the recipe's other input loads is still read", async t =>
{
  const { reads, held, resMan, context, recipe } = await setup(t);
  let release;
  held.set(B, new Promise(resolve => { release = resolve; }));

  const running = recipe(A, B);
  const input = resMan.GetResource(A);
  await resMan.Ready(input);
  await new Promise(resolve => setTimeout(resolve, 10));
  RealizeTexture(input, context);
  assert.equal(input.loadedBitmap, null);
  release();

  assert.deepEqual(await running, [ 2, 4 ]);
  assert.deepEqual(reads, [ A, B ], "with no second read");
});

test("an input whose file cannot be read again gives the recipe null", async t =>
{
  const { files, draw, recipe } = await setup(t);
  await draw(A);
  files.delete(A);

  assert.deepEqual(await recipe(A, B), [ null, 4 ]);
});

test("an input that was not drawn is read once", async t =>
{
  const { reads, recipe } = await setup(t);

  assert.deepEqual(await recipe(A, B), [ 2, 4 ]);
  assert.deepEqual(reads, [ A, B ]);
});
