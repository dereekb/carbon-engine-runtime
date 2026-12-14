import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2SuballocatedBuffer } from "../../npm/dist/trinity/core/device/Tr2SuballocatedBuffer/Tr2SuballocatedBuffer.js";
import { Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import { Tr2GpuUsage } from "../../npm/dist/global/consts/renderContext/index.js";

// Tiny pools on Carbon's CPU stub: 64-byte blocks, each filled by one 64-byte
// allocation, so every allocation past the first opens a block of its own.
// The size budget is far above what any test grows to.
const BUDGET = 64 * 64;

function context()
{
  const renderContext = new Tr2RenderContext();
  renderContext.GetRenderContextAL().CreateDevice();
  return renderContext;
}

function fill(buffer, renderContext, count)
{
  const allocations = [];
  for (let index = 0; index < count; index += 1) allocations.push(buffer.Allocate(4, 16, null, renderContext));
  return allocations;
}

function counted(block)
{
  let destroyed = 0;
  const destroy = block.Destroy.bind(block);
  block.Destroy = () =>
  {
    destroyed += 1;
    destroy();
  };
  return () => destroyed;
}

test("a block left empty beside an empty spare is destroyed; the spare stays", () =>
{
  const renderContext = context();
  const buffer = new Tr2SuballocatedBuffer("drop", Tr2GpuUsage.VERTEX_BUFFER, 64, BUDGET);
  const [ first, second, third ] = fill(buffer, renderContext, 3);
  assert.equal(buffer.GetBlocks().length, 3);
  const [ firstBlock, secondBlock, thirdBlock ] = buffer.GetBlocks();
  const firstDestroyed = counted(firstBlock), secondDestroyed = counted(secondBlock);

  buffer.Free(first);
  assert.equal(buffer.GetBlocks().length, 3, "the first empty block is kept as the spare");
  assert.equal(firstDestroyed(), 0);

  buffer.Free(second);
  assert.deepEqual(buffer.GetBlocks(), [ firstBlock, thirdBlock ], "the second empty block goes, the spare stays");
  assert.equal(buffer._allocators.length, 2, "the block's allocator goes with it");
  assert.equal(secondDestroyed(), 1);
  assert.equal(firstDestroyed(), 0);

  assert.equal(third.IsValid(), true, "a survivor keeps its block");
  assert.equal(third.GetBuffer(), thirdBlock);
  buffer.Free(third);
  assert.deepEqual(buffer.GetBlocks(), [ firstBlock ], "a third empty block goes too");
  assert.equal(firstDestroyed(), 0);
  buffer.ReleaseResources();
  assert.equal(firstDestroyed(), 1);
});

test("the last block is never destroyed", () =>
{
  const renderContext = context();
  const buffer = new Tr2SuballocatedBuffer("last", Tr2GpuUsage.VERTEX_BUFFER, 64, BUDGET);
  const [ only ] = fill(buffer, renderContext, 1);
  const [ block ] = buffer.GetBlocks();
  const destroyed = counted(block);
  buffer.Free(only);
  assert.deepEqual(buffer.GetBlocks(), [ block ]);
  assert.equal(destroyed(), 0);
  const again = buffer.Allocate(4, 16, null, renderContext);
  assert.equal(again.GetBuffer(), block, "the kept block takes the next allocation");
  buffer.ReleaseResources();
  assert.equal(destroyed(), 1);
});

test("a block still holding an allocation is never destroyed", () =>
{
  const renderContext = context();
  const buffer = new Tr2SuballocatedBuffer("partial", Tr2GpuUsage.VERTEX_BUFFER, 64, BUDGET);
  const [ a, b ] = fill(buffer, renderContext, 2);
  const shared = buffer.Allocate(4, 4, null, renderContext);
  const tail = buffer.Allocate(4, 4, null, renderContext);
  const [ aBlock, , sharedBlock ] = buffer.GetBlocks();
  assert.equal(buffer.GetBlocks().length, 3);
  assert.equal(tail.GetBuffer(), sharedBlock, "two small allocations share the third block");
  buffer.Free(a);
  buffer.Free(b);
  assert.deepEqual(buffer.GetBlocks(), [ aBlock, sharedBlock ]);
  buffer.Free(shared);
  assert.deepEqual(buffer.GetBlocks(), [ aBlock, sharedBlock ], "the block keeps its other allocation");
  assert.equal(tail.IsValid(), true);
  assert.equal(tail.GetBuffer(), sharedBlock);
  buffer.Free(tail);
  assert.deepEqual(buffer.GetBlocks(), [ aBlock ], "it goes once empty beside the spare");
  buffer.ReleaseResources();
});

test("ReleaseResources destroys each block once and detaches every handle", () =>
{
  const renderContext = context();
  const buffer = new Tr2SuballocatedBuffer("release", Tr2GpuUsage.VERTEX_BUFFER, 64, BUDGET);
  const allocations = fill(buffer, renderContext, 4);
  const counters = buffer.GetBlocks().map(counted);
  buffer.ReleaseResources();
  assert.deepEqual(counters.map((count) => count()), [ 1, 1, 1, 1 ]);
  assert.equal(buffer.GetBlocks().length, 0);
  assert.equal(buffer._allocators.length, 0);
  for (const allocation of allocations) assert.equal(allocation.IsValid(), false);
  assert.ok(buffer.Allocate(4, 16, null, renderContext), "the pool grows again after a release");
  buffer.ReleaseResources();
});
