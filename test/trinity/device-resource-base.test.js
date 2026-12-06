import assert from "node:assert/strict";
import test from "node:test";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import { CjsGraph } from "../../npm/dist/global/graph/index.js";
import { Tr2GpuUsage } from "../../npm/dist/global/consts/renderContext/index.js";
import {
  EveBannerSet,
  EveChildCloud,
  EveChildCloud2,
  EveChildLineSet,
  EveTrailsSet,
  Tr2Blitter,
  Tr2DeviceResource,
  Tr2DynamicRingBuffer,
  Tr2GpuResourcePool,
  Tr2LightManager,
  Tr2OcclusionBuffer,
  Tr2PickBuffer,
  Tr2Renderer,
  Tr2RingVertexBuffer,
  Tr2Sprite2dDisplayList,
  TriDebugResourceHelper,
  TriDebugTextRenderer,
  TriDevice, trinity
} from "../../npm/dist/trinity/index.js";
import { Tr2SuballocatedBuffer } from "../../npm/dist/trinity/core/device/Tr2SuballocatedBuffer/Tr2SuballocatedBuffer.js";

test("Tr2DeviceResource registers on first use and gates preparation on resource creation (cpp:6-27)", t =>
{
  const calls = [];
  class Resource extends Tr2DeviceResource
  {
    _OnPrepareResources()
    {
      calls.push("prepare");
      return false;
    }

    ReleaseResources() {}
  }

  CjsGraph.defineLifetime(Resource, { name: "TestDeviceResource", bases: [ Tr2DeviceResource ] });
  const resource = new Resource();
  // Use-driven residency: Carbon's constructor registers (cpp:10-13); ours registers on first KeepAlive.
  assert.equal(TriDevice.GetResourcesRegistered().includes(resource), false, "construction does not register");
  resource.KeepAlive();
  assert.ok(TriDevice.GetResourcesRegistered().includes(resource), "first use registers");
  assert.equal(resource.GetDescription(), "<Unknown>");

  t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => false);
  assert.equal(resource.PrepareResources(), true, "nothing is created mid-reset, and that succeeds");
  assert.deepEqual(calls, []);

  Tr2Renderer.IsResourceCreationAllowed.mock.mockImplementation(() => true);
  assert.equal(resource.PrepareResources(), false, "a failed _OnPrepareResources fails the prepare");
  assert.deepEqual(calls, [ "prepare" ]);

  const peer = new Resource();
  peer.KeepAlive();
  // A holder ends a device resource that is not a graph root with UnregisterResource, which also has it release.
  const release = t.mock.method(resource, "ReleaseResources");
  TriDevice.UnregisterResource(resource);
  assert.equal(TriDevice.GetResourcesRegistered().includes(resource), false);
  assert.equal(TriDevice.GetResourcesRegistered().includes(peer), true);
  assert.equal(release.mock.callCount(), 1);
  TriDevice.UnregisterResource(peer);
  assert.equal(TriDevice.GetResourcesRegistered().includes(peer), false);
});

test("Tr2DeviceResource's two obligations are abstract", () =>
{
  const resource = new Tr2DeviceResource();
  assert.throws(() => resource.ReleaseResources(0), /ReleaseResources/u);
  assert.throws(() => resource._OnPrepareResources(), /_OnPrepareResources/u);
});

test("the classes whose Carbon first base is Tr2DeviceResource extend it, build GPU-free and cast to it", () =>
{
  // Carbon's headers: Tr2Blitter.h:17, Tr2DynamicRingBuffer.h:22, Tr2GpuResourcePool.h:41, Tr2LightManager.h:76,
  // EveOccluder.h:20, Tr2PickBuffer.h:11, Sprite2d/Tr2Sprite2dDisplayList.h:18, Tr2SuballocatedBuffer.h:14,
  // TriDebugResourceHelper.h:12, TriDebugTextRenderer.h:18. Tr2DynamicRingBuffer is abstract, so its vertex ring
  // stands in for it.
  const owner = { SetDirty() {} };
  const classes = [
    [ Tr2Blitter, () => new Tr2Blitter(), true ],
    [ Tr2DynamicRingBuffer, () => new Tr2RingVertexBuffer(), false ],
    [ Tr2GpuResourcePool, () => new Tr2GpuResourcePool(), true ],
    [ Tr2LightManager, () => new Tr2LightManager(), true ],
    [ Tr2OcclusionBuffer, () => new Tr2OcclusionBuffer(), true ],
    [ Tr2PickBuffer, () => new Tr2PickBuffer(), true ],
    [ Tr2Sprite2dDisplayList, () => new Tr2Sprite2dDisplayList(owner), false ],
    [ Tr2SuballocatedBuffer, () => new Tr2SuballocatedBuffer("test", Tr2GpuUsage.VERTEX_BUFFER), true ],
    [ TriDebugResourceHelper, () => new TriDebugResourceHelper(), true ],
    [ TriDebugTextRenderer, () => new TriDebugTextRenderer(), true ]
  ];

  assert.equal(trinity.device, null, "no device is built");
  for (const [ Class, build, neverPurge ] of classes)
  {
    const name = getRegisteredClassName(Class);
    assert.equal(Object.getPrototypeOf(Class.prototype), Tr2DeviceResource.prototype, name);

    const resource = build();
    assert.equal(BeClasses.DynamicCast(resource, Tr2DeviceResource), resource, name);
    assert.equal(BeClasses.DynamicCast(resource, Class), resource, name);
    assert.equal(resource._neverPurge, neverPurge, `${name}: only shared infrastructure is never purged`);
    TriDevice.UnregisterResource(resource);
  }
});

test("the classes Carbon derives from Tr2DeviceResource delegate PrepareResources", t =>
{
  const result = Symbol("prepared");
  const prepare = t.mock.method(Tr2DeviceResource.prototype, "PrepareResources", () => result);
  for (const Class of [ EveBannerSet, EveTrailsSet, EveChildCloud, EveChildCloud2, EveChildLineSet ])
  {
    const receiver = Object.create(Class.prototype);
    assert.equal(receiver.PrepareResources(), result, getRegisteredClassName(Class));
    assert.equal(prepare.mock.calls.at(-1).this, receiver);
  }
});
