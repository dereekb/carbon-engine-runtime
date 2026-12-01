// CjsIncarnaBalcony builds the Caldari captain's quarters walkway from real Incarna content: build 1142708's pieces,
// which tools-core's Incarna overlay serves under the current build. Game files are never committed (org rule), so the
// build reads them through tools-core's service and skips when it is not running (CJS_TOOLS_SERVER, default
// http://127.0.0.1:5510).
//
// Headless on Carbon's stub AL.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsIncarnaBalcony, Tr2InteriorCell, Tr2InteriorStatic } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2Renderer } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { TriD3DRenderState } from "../../../npm/dist/global/consts/graphics/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const skip = resources.skip ?? false;
const base = skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/** The pieces and offsets Graphene's character preview placed (graphene `features/interior/balcony.js`). */
const PIECES = [
  [ "walkway_01_cal", 0 ],
  [ "walkway_02_cal", 0 ],
  [ "walkway_02_cal", 5.25 ],
  [ "walkway_03_cal", 3.5 ],
  [ "walkway_04_cal", 8.75 ],
  [ "walkway_05_cal", 10.5 ],
  [ "walkway_06_cal", 10.25 ],
  [ "walkway_07_cal", 17.5 ]
];

/**
 * A shipped file's bytes from the service's resource route. The Incarna overlay's index rows carry no sizes, so
 * clientResources' `Read`, which checks each download's size against its row, refuses them.
 * @param {string} path The file's res: path.
 * @returns {Promise<Uint8Array>} Its bytes.
 */
async function Bytes(path)
{
  const response = await fetch(base + "/resources/" + path.replace(/^res:\//u, ""));
  if (!response.ok) throw new Error(path + ": " + response.status);
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * Blue's services reading the client's resources from tools-core, and Carbon's stub backend on the main-thread
 * context, for one test; both are put back after it.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<BlueResMan>} The installed resource manager.
 */
async function Content(t)
{
  const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
  const al = new Tr2RenderContextALStub();
  al.CreateDevice({ mode: { width: 64, height: 64 } });
  context.SetRenderContextAL(al);
  t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);

  const paths = new BluePaths();
  paths.RegisterFileSystem(new BlueResFileSystemRemote(resources.cache));
  const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: Bytes } });
  await configureResourceManager(resMan);
  const previous = installBlueServices({ paths, resMan }, false);
  t.after(() =>
  {
    installBlueServices(previous, previous.running);
    resMan.Clear();
    context.SetRenderContextAL(previousAL);
  });
  return resMan;
}

/** Whether two arrays agree to 1e-5. */
function AssertClose(actual, expected, message)
{
  assert.equal(actual.length, expected.length, message);
  for (let i = 0; i < expected.length; i++)
  {
    assert.ok(Math.abs(actual[i] - expected[i]) < 1e-5, `${message}: element ${i} is ${actual[i]}, expected ${expected[i]}`);
  }
}

test("the kit, its pieces and offsets, and the light inputs are Graphene's", () =>
{
  assert.equal(CjsIncarnaBalcony.className, "CjsIncarnaBalcony");
  assert.equal(CjsIncarnaBalcony.kit, "res:/graphics/interior/caldari/modular_walkway/");
  assert.deepEqual(CjsIncarnaBalcony.pieces, PIECES);
  assert.equal(CjsIncarnaBalcony.irradiance, "dynamic:/color/1,1,1,1");
  assert.equal(CjsIncarnaBalcony.lightAccumulation, "dynamic:/color/0,0,0,1");
});

test("the default root turns the assembly's +x to +z and puts walkway_04's deck under the origin", () =>
{
  // Translation (-14.5, -0.7, 0) first, then a quarter turn about y taking +x to +z: (x, y, z) -> (-z, y, x).
  const root = CjsIncarnaBalcony.root();
  AssertClose([ ...root ], [ 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, -0.7, -14.5, 1 ], "root");
  assert.notEqual(CjsIncarnaBalcony.root(), root, "each call answers a new matrix");
});

/**
 * Whether a loaded effect's shader authors ZWRITEENABLE in any pass.
 * @param {object} effect A Tr2Effect, its resource loaded.
 * @returns {boolean} Whether a pass sets the state.
 */
function AuthorsZWrite(effect)
{
  for (const technique of effect.effectResource.GetShader(effect.options).GetEffect().techniques)
  {
    for (const pass of technique.passes)
    {
      if (pass.renderStateValues.some(entry => entry.state === TriD3DRenderState.D3DRS_ZWRITEENABLE)) return true;
    }
  }
  return false;
}

/**
 * The checks on a built balcony.
 * @param {Tr2InteriorCell} cell The cell `build` answered.
 * @param {BlueResMan} resMan The manager it loaded through.
 * @param {Map<object, boolean>} authored For each effect resource `writeDepth` edited, whether its shader authored
 *   ZWRITEENABLE when first edited.
 * @returns {void}
 */
function CheckBalcony(cell, resMan, authored)
{
  assert.equal(cell.constructor, Tr2InteriorCell);
  assert.equal(cell.name, "Balcony_Cal");

  // The eight statics, in the order of the piece list, each its own object.
  assert.equal(cell.statics.length, PIECES.length);
  for (let i = 0; i < PIECES.length; i++)
  {
    const piece = cell.statics[i], [ name, x ] = PIECES[i];
    assert.equal(piece.constructor, Tr2InteriorStatic, `static ${i}`);
    assert.equal(piece.GetParentCell(), cell, `static ${i} joined the cell`);
    assert.ok(piece.detailMeshes.length > 0, `static ${i} has meshes`);
    for (const mesh of piece.detailMeshes)
    {
      assert.equal(mesh.geometryResPath.toLowerCase(), CjsIncarnaBalcony.kit + name + ".gr2", `static ${i} is ${name}`);
    }
    assert.equal(cell.statics.indexOf(piece), i, `static ${i} is placed once`);

    // Where Graphene placed it: offset (x, 0, 0), then the root, so (0, -0.7, x - 14.5), turned a quarter about y.
    AssertClose([ ...piece.worldPosition ], [ 0, -0.7, x - 14.5 ], `${name} at ${x}: worldPosition`);
    const sign = Math.sign(piece.rotation[3]);
    AssertClose([ ...piece.rotation ].map(value => value * sign), [ 0, -Math.SQRT1_2, 0, Math.SQRT1_2 ], `${name} at ${x}: rotation`);
    const expected = mat4.multiply(mat4.create(), CjsIncarnaBalcony.root(), mat4.fromTranslation(mat4.create(), [ x, 0, 0 ]));
    AssertClose([ ...piece.GetWorldTransform() ], [ ...expected ], `${name} at ${x}: world transform`);
  }

  // The light inputs are the cell's own: its irradiance map, and its store's light accumulation.
  const store = cell.GetVariableStore();
  assert.equal(cell.irradianceTexturePath, "dynamic:/color/1,1,1,1");
  assert.ok(cell.irradianceTexture, "the irradiance map is loaded");
  assert.equal(store.FindLocalVariable("IrradianceMap").GetValue(), cell.irradianceTexture);
  assert.equal(store.FindLocalVariable("LightAccumulationMap").GetValue(), resMan.GetResource("dynamic:/color/0,0,0,1"));
  for (const piece of cell.statics)
  {
    for (const mesh of piece.detailMeshes)
    {
      for (const area of mesh.opaquePrepassAreas) assert.equal(area.GetMaterialInterface().GetVariableStore(), store);
    }
  }

  // Each solid shader authored ZWRITEENABLE, and every opaque-prepass area's shader no longer does, so its passes
  // write depth. The glass keeps its authored states.
  assert.ok(authored.size > 0, "the opaque-prepass areas were edited");
  for (const [ resource, had ] of authored) assert.equal(had, true, `${resource.GetPath()} authored ZWRITEENABLE`);
  let glass = 0;
  for (const piece of cell.statics)
  {
    for (const mesh of piece.detailMeshes)
    {
      for (const area of mesh.opaquePrepassAreas)
      {
        const effect = area.GetMaterialInterface();
        assert.ok(authored.has(effect.effectResource), `${piece.name} ${area.name} was edited`);
        assert.equal(AuthorsZWrite(effect), false, `${piece.name} ${area.name}`);
      }
      for (const area of mesh.transparentAreas)
      {
        const effect = area.GetMaterialInterface();
        if (authored.has(effect.effectResource)) continue;
        glass++;
        assert.equal(AuthorsZWrite(effect), true, `${piece.name} ${area.name} keeps its authored state`);
      }
    }
  }
  assert.ok(glass > 0, "the glass was checked");
}

test("the balcony is one cell of eight statics, in order, placed for the default root, lit by its own store, with depth-writing solids",
  { skip, timeout: 600000 }, async t =>
  {
    const resMan = await Content(t);
    const authored = new Map();
    const writeDepth = CjsIncarnaBalcony.writeDepth;
    t.mock.method(CjsIncarnaBalcony, "writeDepth", effect =>
    {
      if (!authored.has(effect.effectResource)) authored.set(effect.effectResource, AuthorsZWrite(effect));
      writeDepth(effect);
    });
    const cell = await CjsIncarnaBalcony.build(CjsIncarnaBalcony.root());
    try
    {
      CheckBalcony(cell, resMan, authored);
    }
    finally
    {
      // The cell lets go of its statics before the manager clears: a static whose geometry link the manager expires
      // while it sits in a cell throws (Tr2InteriorStatic.RemoveCachedData has its cell rebuild its box from that
      // geometry first).
      cell.ClearStatics();
    }
  });
