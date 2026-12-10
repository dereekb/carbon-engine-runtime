import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Tr2SuballocatedBuffer, SHARED_BUFFER_BLOCK_SIZE, SHARED_BUFFER_MAX_SIZE, SHARED_BUFFER_WARN_STEP } from "../../npm/dist/trinity/core/device/Tr2SuballocatedBuffer/Tr2SuballocatedBuffer.js";
import { CreateLodAllocations, SharedGeometryBuffer } from "../../npm/dist/trinity/core/mesh/TriGeometryResAllocations.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/geometry/index.js";
import { Tr2GpuUsage } from "../../npm/dist/global/consts/renderContext/index.js";
import { StubContext } from "../support/stubContext.js";

test("oversized reservations include stride padding, reuse freed storage and account for all physical bytes", () =>
{
  const context = new StubContext(), pool = new Tr2SuballocatedBuffer("oversized", Tr2GpuUsage.VERTEX_BUFFER, 64, 256);
  try
  {
    const first = pool.Allocate(12, 10, new Uint8Array(120), context);
    assert.ok(first);
    assert.equal(first.GetBuffer().GetSize(), 192, "120 bytes plus native padding rounds to three blocks");
    assert.equal(first.GetOffset() % 12, 0);
    const second = pool.Allocate(4, 16, null, context);
    assert.ok(second);
    assert.equal(second.GetBuffer().GetSize(), 64);
    assert.equal(pool._budgetWarnings, 0, "no warning inside the budget");
    assert.ok(pool.Allocate(4, 16, null, context), "the budget warns; it does not refuse growth");
    assert.equal(pool._budgetWarnings, 1, "the crossing is counted once");
    const old = first.GetBuffer();
    pool.Free(first);
    const reused = pool.Allocate(12, 10, null, context);
    assert.equal(reused.GetBuffer(), old);
    assert.equal(pool.GetBlocks().length, 3, "growth past the budget adds a block; it is warned, not refused");
  }
  finally { pool.ReleaseResources(); context.Destruct(); }
});

test("the pool's constants have one home and its budget warnings are counted a step apart", () =>
{
  // The barrel star-exports both files; a name both declare is ambiguous, and importing it through the barrel is a
  // link-time SyntaxError. The barrel is not emitted into npm/dist (rollup inlines it), so read the source.
  const folder = new URL("../../src/trinity/core/device/Tr2SuballocatedBuffer/", import.meta.url);
  const homes = new Map();
  for (const [, file] of readFileSync(new URL("index.js", folder), "utf8").matchAll(/export \* from "\.\/([^"]+)"/g))
  {
    for (const [, name] of readFileSync(new URL(file, folder), "utf8").matchAll(/^export (?:const|let|var|class|function) (\w+)/gm))
      homes.set(name, [...(homes.get(name) ?? []), file]);
  }
  assert.deepEqual([...homes].filter(([, files]) => files.length > 1), [], "every star-exported name has one home");
  assert.deepEqual(homes.get("SHARED_BUFFER_MAX_SIZE"), ["Tr2SuballocatedBuffer.js"]);
  assert.deepEqual(homes.get("SHARED_BUFFER_WARN_STEP"), ["Tr2SuballocatedBuffer.js"]);
  assert.equal(SHARED_BUFFER_MAX_SIZE, 2048 * 1024 * 1024);
  assert.equal(SHARED_BUFFER_WARN_STEP, 1024 * 1024 * 1024);

  const context = new StubContext(), defaults = new Tr2SuballocatedBuffer("defaults", Tr2GpuUsage.VERTEX_BUFFER);
  const pool = new Tr2SuballocatedBuffer("stepped", Tr2GpuUsage.VERTEX_BUFFER, 64, 128);
  try
  {
    assert.equal(defaults._blockSize, SHARED_BUFFER_BLOCK_SIZE);
    assert.equal(defaults._maxSize, SHARED_BUFFER_MAX_SIZE);
    assert.equal(defaults._budgetWarnings, 0);
    for (let block = 0; block < 2; block++) assert.ok(pool.Allocate(4, 16, null, context));
    assert.equal(pool._budgetWarnings, 0, "reaching the budget exactly is not past it");
    assert.ok(pool.Allocate(4, 16, null, context));
    assert.equal(pool._budgetWarnings, 1);
    for (let block = 0; block < 3; block++) assert.ok(pool.Allocate(4, 16, null, context));
    assert.equal(pool._budgetWarnings, 1, "growth short of SHARED_BUFFER_WARN_STEP past the last warning stays quiet");
    assert.equal(pool.GetBlocks().length, 6);
  }
  finally { pool.ReleaseResources(); defaults.ReleaseResources(); context.Destruct(); }
});

test("Chjita-sized mesh realizes once and reuses its allocation across render passes", () =>
{
  const context = new StubContext(), geometry = new TriGeometryRes();
  const count = 639825, stride = 60;
  const uploads = [], create = context.CreateBuffer.bind(context);
  context.CreateBuffer = (...args) =>
  {
    const buffer = create(...args);
    if (!buffer) return buffer;
    const update = buffer.UpdateBuffer.bind(buffer);
    buffer.UpdateBuffer = (offset, size, data, ...rest) =>
    {
      if (size === 38389500)
      {
        const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
        uploads.push({offset,size,first:view.getFloat32(48,true),last:view.getFloat32(size-4,true)});
      }
      return update(offset,size,data,...rest);
    };
    return buffer;
  };
  const position = new Array(count * 3).fill(0);
  position[0] = 7;
  position[position.length - 1] = 19;
  geometry.ReadCMFFile({ meshes: [{
    decl: [{usage:"Position",usageIndex:0,type:"Float32",elementCount:3,offset:48}],
    vertex: {position}, indices:[{faces:[0,1,2]}], areas:[{firstElement:0,elementCount:1}]
  }] });
  geometry._SetGood(true);
  const lod = geometry.GetMeshLod__LodIndex(0,0);
  try
  {
    assert.equal(CreateLodAllocations(geometry,0,lod,context), true);
    const allocation = lod.vertexAllocation;
    assert.equal(allocation.GetStride(), stride);
    assert.equal(allocation.GetSize(), 38389500);
    assert.equal(allocation.GetBuffer().GetSize(), SHARED_BUFFER_BLOCK_SIZE * 2);
    const before = SharedGeometryBuffer(context)._allocations.length;
    const getPayload = geometry.GetPayload;
    geometry.GetPayload = () => { throw new Error("already-realized LOD must not repack"); };
    for (let pass = 0; pass < 12; pass++) assert.equal(CreateLodAllocations(geometry,0,lod,context), true);
    geometry.GetPayload = getPayload;
    assert.equal(lod.vertexAllocation, allocation);
    assert.equal(SharedGeometryBuffer(context)._allocations.length, before);
    assert.deepEqual(uploads, [{offset:allocation.GetOffset(),size:38389500,first:7,last:19}]);
  }
  finally { SharedGeometryBuffer(context).ReleaseResources(); context.Destruct(); }
});
