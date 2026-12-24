import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RuntimeInstanceData } from "../../npm/dist/trinity/index.js";
import { SharedGeometryBuffer } from "../../npm/dist/trinity/core/mesh/TriGeometryResAllocations.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";

// A caller that moves every instance every frame writes the packed stream in
// place: the same bytes SetData packs, the same buffer and allocation.

const LAYOUT = [
  { usage: "POSITION", usageIndex: 0, type: "FLOAT32_3", name: "position" },
  { usage: "TEXCOORD", usageIndex: 0, type: "FLOAT32_1", name: "size" },
  { usage: "TEXCOORD", usageIndex: 1, type: "FLOAT32_4", name: "tint" }
];
// Values a 32-bit float rounds, so the two paths have to round alike.
const ROWS = [
  [ [ 1.1, -2.2, 3e9 ], 0.1, [ 0.3, 0.6, 0.9, 1 ] ],
  [ [ -0, 1e-9, 7 ], 4, [ 1, 1, 1, 0 ] ]
];

function provider(rows, layout = LAYOUT)
{
  const data = new Tr2RuntimeInstanceData();
  data.SetElementLayout(layout);
  data.SetData(rows);
  return data;
}

/** A stub device for one test. */
function device(t)
{
  const context = Tr2RenderContext_GetMainThreadRenderContext(), prior = context.GetRenderContextAL();
  const al = new Tr2RenderContextALStub();
  context.SetRenderContextAL(al);
  al.CreateDevice();
  t.after(() =>
  {
    SharedGeometryBuffer(context).ReleaseResources();
    context.SetRenderContextAL(prior);
  });
}

function blank(count)
{
  return Array.from({ length: count }, () => [ [ 0, 0, 0 ], 0, [ 0, 0, 0, 0 ] ]);
}

test("SetFloats packs the bytes SetData does", () =>
{
  const expected = provider(ROWS), data = provider(blank(2));
  assert.notDeepEqual(data.GetData(), expected.GetData());

  data.SetFloats(new Float32Array(ROWS.flat(2)));

  assert.deepEqual(data.GetData(), expected.GetData());
  assert.equal(data.count, 2);
});

test("SetFloats publishes through UpdateData into the same allocation, a write at a time", t =>
{
  device(t);
  const data = provider(blank(2));
  assert.equal(data.UpdateData(), true);
  const { buffer, offset } = data.GetInstanceData();
  const revision = data.dataRevision;
  assert.equal(data.dirty, false);

  const floats = new Float32Array(ROWS.flat(2));
  for (let frame = 1; frame <= 3; frame++)
  {
    floats[0] = frame;
    data.SetFloats(floats);
    assert.equal(data.dirty, true);
    assert.equal(data.UpdateData(), true);
    assert.equal(data.dataRevision, revision + frame);
    assert.equal(new Float32Array(data.GetData().buffer)[0], frame);
  }

  const after = data.GetInstanceData();
  assert.equal(after.buffer, buffer);
  assert.equal(after.offset, offset);
  assert.equal(data.IsInstanceDataReady(), true);
  data.Destruct();
});

test("SetFloats copies, leaves the rows, and follows a repacked stream", () =>
{
  const data = provider(ROWS);
  const floats = new Float32Array(16).fill(5);
  data.SetFloats(floats);
  floats.fill(6);
  assert.deepEqual(new Float32Array(data.GetData().buffer), new Float32Array(16).fill(5));
  // the rows are SetData's until the next SetData
  assert.deepEqual(data.GetItem(0), ROWS[0]);

  data.SetData([ ...ROWS, ROWS[0] ]);
  assert.throws(() => data.SetFloats(floats), RangeError);
  data.SetFloats(new Float32Array(24).fill(7));
  assert.deepEqual(new Float32Array(data.GetData().buffer), new Float32Array(24).fill(7));
});

test("SetFloats refuses what it cannot write whole, and changes nothing", () =>
{
  const data = provider(ROWS);
  const before = data.GetData();
  assert.throws(() => data.SetFloats(new Float32Array(15)), RangeError);
  assert.throws(() => data.SetFloats(new Float32Array(24)), RangeError);
  assert.throws(() => data.SetFloats(ROWS.flat(2)), TypeError);
  assert.throws(() => data.SetFloats(new Uint8Array(64)), TypeError);
  assert.deepEqual(data.GetData(), before);

  assert.throws(() => new Tr2RuntimeInstanceData().SetFloats(new Float32Array(16)), RangeError);
  data.DestroyData();
  assert.throws(() => data.SetFloats(new Float32Array(16)), RangeError);

  const packed = provider([ [ 1, 7 ] ], [
    { usage: "TEXCOORD", usageIndex: 0, type: "FLOAT32_1", name: "size" },
    { usage: "BLENDINDICES", usageIndex: 0, type: "UBYTE_4", name: "bones" }
  ]);
  assert.throws(() => packed.SetFloats(new Float32Array(2)), TypeError);
});
