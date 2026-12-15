import assert from "node:assert/strict";
import test from "node:test";

import { Tr2RenderBatch, Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import {
  CreateLodAllocations,
  DEFAULT_SHARED_BUFFER_KEY,
  EnsureReversedRange,
  RealizeBatchGeometry,
  ReleaseSharedGeometryBuffer,
  SharedGeometryBuffer
} from "../../npm/dist/trinity/core/mesh/TriGeometryResAllocations.js";
import { TriGeometryRes, g_ccpStatistics_geometryResBytes } from "../../npm/dist/trinity/resources/geometry/index.js";

// Ours: a by-range geometry (TriGeometryRes.reversedIndicesByRange) keeps no
// whole reversed copy of a LOD's indices; each range drawn reversed gets its
// own reversed list at its first reversed draw. A keyed geometry
// (sharedBufferKey) allocates from its own pool.

const DECL = [
  { usage: "Position", usageIndex: 0, type: "Float32", elementCount: 3, offset: 0 },
  { usage: "TexCoord", usageIndex: 0, type: "Float32", elementCount: 2, offset: 12 }
];

const FACES = [ 0, 1, 2, 0, 2, 3, 3, 2, 4, 4, 2, 5 ];

/** Six vertices, four triangles, three areas: 1, 2 and 1 triangles. */
function meshPayload()
{
  return {
    meshes: [ {
      decl: DECL,
      vertex: {
        position: [ 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 2, 1, 0, 2, 2, 0 ],
        texcoord0: [ 0, 0, 1, 0, 1, 1, 0, 1, 1, 1, 0, 0 ]
      },
      indices: [ { faces: FACES } ],
      areas: [ { firstElement: 0, elementCount: 1 }, { firstElement: 1, elementCount: 2 }, { firstElement: 3, elementCount: 1 } ]
    } ]
  };
}

function context()
{
  const renderContext = new Tr2RenderContext();
  renderContext.GetRenderContextAL().CreateDevice();
  return renderContext;
}

function geometry({ byRange = true, key } = {})
{
  const resource = new TriGeometryRes();
  resource.reversedIndicesByRange = byRange;
  if (key) resource.sharedBufferKey = key;
  resource.ReadCMFFile(meshPayload());
  resource._SetGood(true);
  return resource;
}

/** Records every upload a pool makes: its stride, count and the indices. */
function recordUploads(pool)
{
  const uploads = [];
  const allocate = pool.Allocate.bind(pool);
  pool.Allocate = (stride, count, data, renderContext) =>
  {
    const allocation = allocate(stride, count, data, renderContext);
    uploads.push({ allocation, indices: stride === 2 && data ? Array.from(new Uint16Array(data.buffer, data.byteOffset, count)) : null });
    return allocation;
  };
  return uploads;
}

function drawReversed(resource, lod, areaIndex, areaCount, renderContext)
{
  const batch = new Tr2RenderBatch();
  batch.SetGeometrySource(resource, 0, areaIndex, areaCount, true, lod);
  return { realized: RealizeBatchGeometry(batch, renderContext), batch };
}

test("a by-range LOD allocates no whole reversed list and still draws reversed", () =>
{
  const renderContext = context();
  try
  {
    const resource = geometry();
    const lod = resource.GetMeshLod__LodIndex(0, 0);

    assert.equal(CreateLodAllocations(resource, 0, lod, renderContext), true);
    assert.equal(lod.reversedIndexAllocation, null);
    assert.equal(lod.reversedIndicesValid, true);
    assert.equal(lod.reversedRangeAllocations.size, 0);
    assert.equal(resource.GetMemoryUsage(), lod.vertexAllocation.GetSize() + lod.indexAllocation.GetSize(), "no reversed copy counted");

    // Tr2MeshBase asks before the batch exists: a draw, with no list to bind yet.
    const precheck = Tr2RenderBatch.resolveDrawArguments(lod, 1, 1, true);
    assert.ok(precheck);
    assert.equal(precheck.indices, null);
  }
  finally
  {
    ReleaseSharedGeometryBuffer(renderContext);
  }
});

test("a reversed draw builds its range's list once, equal to the whole list's slice", () =>
{
  const renderContext = context();
  try
  {
    const uploads = recordUploads(SharedGeometryBuffer(renderContext));
    const resource = geometry();
    const lod = resource.GetMeshLod__LodIndex(0, 0);

    const { realized, batch } = drawReversed(resource, lod, 1, 1, renderContext);
    assert.equal(realized, true);
    assert.equal(lod.reversedRangeAllocations.size, 1);
    const range = lod.reversedRangeAllocations.get("3:6");
    assert.ok(range, "keyed by first index and index count");

    // The whole reversed list's slice for area 1: reversed offset 12 - 3 - 6.
    const whole = FACES.slice().reverse();
    assert.deepEqual(uploads.find(upload => upload.allocation === range).indices, whole.slice(3, 9));
    assert.equal(batch.indexBuffer, range.GetBuffer());
    assert.equal(batch.startIndexLocation, range.GetStartIndex());
    assert.equal(batch.indexCountPerInstance, 6);
    assert.equal(batch.baseVertexLocation, lod.vertexAllocation.GetStartIndex());

    // Again: reused. Another range: its own list. A forward draw: the forward list.
    drawReversed(resource, lod, 1, 1, renderContext);
    assert.equal(lod.reversedRangeAllocations.get("3:6"), range);
    assert.equal(drawReversed(resource, lod, 0, 3, renderContext).realized, true);
    assert.equal(lod.reversedRangeAllocations.size, 2);
    assert.deepEqual(uploads.find(upload => upload.allocation === lod.reversedRangeAllocations.get("0:12")).indices, whole);
    const forward = new Tr2RenderBatch();
    forward.SetGeometrySource(resource, 0, 1, 1, false, lod);
    assert.equal(RealizeBatchGeometry(forward, renderContext), true);
    assert.equal(forward.startIndexLocation, lod.indexAllocation.GetStartIndex() + 3);
    assert.equal(resource.GetMemoryUsage(), lod.vertexAllocation.GetSize() + lod.indexAllocation.GetSize() + (6 + 12) * 2);

    // An area past the LOD's: no range, no draw.
    assert.equal(EnsureReversedRange(resource, 0, lod, 9, 1, renderContext), false);
  }
  finally
  {
    ReleaseSharedGeometryBuffer(renderContext);
  }
});

test("shutdown frees a by-range LOD's lists with its other allocations", () =>
{
  const renderContext = context();
  try
  {
    const pool = SharedGeometryBuffer(renderContext);
    const before = pool._allocations.length;
    const resource = geometry();
    const lod = resource.GetMeshLod__LodIndex(0, 0);
    drawReversed(resource, lod, 0, 1, renderContext);
    drawReversed(resource, lod, 2, 1, renderContext);
    assert.equal(pool._allocations.length, before + 4, "vertices, indices and two ranges");

    resource._OnShutdown();
    assert.equal(pool._allocations.length, before);
  }
  finally
  {
    ReleaseSharedGeometryBuffer(renderContext);
  }
});

test("the geometry statistic counts each range as it is built, and shutdown takes back exactly that", () =>
{
  const renderContext = context();
  try
  {
    // A statistic's value is what its last capture saw.
    const total = () => { g_ccpStatistics_geometryResBytes.Capture(); return g_ccpStatistics_geometryResBytes.GetValue(); };
    const before = total();
    const counted = () => total() - before;
    const resource = geometry();
    const lod = resource.GetMeshLod__LodIndex(0, 0);

    assert.equal(CreateLodAllocations(resource, 0, lod, renderContext), true);
    const forward = lod.vertexAllocation.GetSize() + lod.indexAllocation.GetSize();
    assert.equal(counted(), forward, "vertices and forward indices; no reversed copy");

    drawReversed(resource, lod, 1, 1, renderContext);
    assert.equal(counted(), forward + 6 * 2, "the range's bytes join at its first reversed draw");
    drawReversed(resource, lod, 1, 1, renderContext);
    assert.equal(counted(), forward + 6 * 2, "a reused range counts once");
    assert.equal(counted(), resource.GetMemoryUsage());

    resource._OnShutdown();
    assert.equal(counted(), 0, "not negative: every byte released was counted");
  }
  finally
  {
    ReleaseSharedGeometryBuffer(renderContext);
  }
});

test("a geometry with the whole reversed list is unchanged", () =>
{
  const renderContext = context();
  try
  {
    const resource = geometry({ byRange: false });
    const lod = resource.GetMeshLod__LodIndex(0, 0);
    const { realized, batch } = drawReversed(resource, lod, 1, 1, renderContext);
    assert.equal(realized, true);
    assert.equal(lod.reversedRangeAllocations, null);
    assert.equal(batch.indexBuffer, lod.reversedIndexAllocation.GetBuffer());
    assert.equal(batch.startIndexLocation, lod.reversedIndexAllocation.GetStartIndex() + 12 - 3 - 6);
  }
  finally
  {
    ReleaseSharedGeometryBuffer(renderContext);
  }
});

test("a keyed geometry allocates from its own pool; the release ends every pool", () =>
{
  const renderContext = context();
  const fallback = SharedGeometryBuffer(renderContext);
  assert.equal(SharedGeometryBuffer(renderContext, DEFAULT_SHARED_BUFFER_KEY), fallback);
  const transient = SharedGeometryBuffer(renderContext, "transient");
  assert.notEqual(transient, fallback);
  assert.match(transient._name, /\(transient\)$/);

  const resource = geometry({ key: "transient" });
  const lod = resource.GetMeshLod__LodIndex(0, 0);
  drawReversed(resource, lod, 1, 1, renderContext);
  assert.equal(lod.vertexAllocation._parent, transient);
  assert.equal(lod.reversedRangeAllocations.get("3:6")._parent, transient);
  assert.equal(fallback._allocations.length, 0);

  ReleaseSharedGeometryBuffer(renderContext);
  assert.equal(transient.GetBlocks().length, 0);
  assert.notEqual(SharedGeometryBuffer(renderContext, "transient"), transient, "a new pool after the release");
  ReleaseSharedGeometryBuffer(renderContext);
});
