import assert from "node:assert/strict";
import test from "node:test";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import { CjsGraph } from "../../npm/dist/global/graph/index.js";
import {
  EveBannerSet,
  EveChildCloud,
  EveChildCloud2,
  EveChildLineSet,
  EveTrailsSet,
  Tr2DeviceResource,
  Tr2Renderer,
  TriDevice, trinity
} from "../../npm/dist/trinity/index.js";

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
  const release = t.mock.method(resource, "ReleaseResources", () => assert.fail("base destruction must not dispatch resource release"));
  for (let repeat = 0; repeat < 2; repeat++)
  {
    resource.Destruct();
    assert.equal(TriDevice.GetResourcesRegistered().includes(resource), false);
    assert.equal(TriDevice.GetResourcesRegistered().includes(peer), true);
    assert.equal(release.mock.callCount(), 0);
  }
  peer.Destruct();
  assert.equal(TriDevice.GetResourcesRegistered().includes(peer), false);
});

test("Tr2DeviceResource's two obligations are abstract", () =>
{
  const resource = new Tr2DeviceResource();
  assert.throws(() => resource.ReleaseResources(0), /ReleaseResources/u);
  assert.throws(() => resource._OnPrepareResources(), /_OnPrepareResources/u);
  resource.Destruct();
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
