import assert from "node:assert/strict";
import test from "node:test";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { EveChildContainer } from "../../npm/dist/trinity/eve/child/EveChildContainer.js";
import { EveChildUpdateParams } from "../../npm/dist/trinity/eve/EveChildUpdateParams.js";

// Carbon's EveChildContainer::DoUpdateAsyncronous refreshes its per-object data after the transform modifiers, and
// only when it has renderables, its attachments (EveChildContainer.cpp:550-579, HasRenderables :1150-1153).

/** A modifier that moves the transform 10 along x. */
const shift = {
  ApplyTransform(source, _boneCount, _bones, out)
  {
    mat4.copy(out, source);
    out[12] += 10;
    return out;
  }
};

/** A space-object parent that records what asks it for its per-object values. */
function Parent(calls)
{
  return { GetPerObjectStructs: () => calls.push("parent per-object"), GetWorldVelocity() {} };
}

function Update(container, parent)
{
  const params = new EveChildUpdateParams();
  params.spaceObjectParent = parent;
  container.UpdateAsyncronous({}, params);
}

test("with attachments, the container stamps its transform after the modifiers", () =>
{
  const calls = [];
  const container = new EveChildContainer();
  Array.prototype.push.call(container.transformModifiers, shift);
  Array.prototype.push.call(container.attachments, { UpdateLights() {} });
  Update(container, Parent(calls));

  assert.equal(container.worldTransform[12], 10, "the modifier moved the container");
  assert.deepEqual(Array.from(container._perObjectData.vs.Get("worldTransform")),
    Array.from(mat4.transpose(mat4.create(), container.worldTransform)), "the stamp holds the modified transform");
  assert.deepEqual(calls, [ "parent per-object" ]);
});

test("without attachments, the container leaves its per-object data alone", () =>
{
  const calls = [];
  const container = new EveChildContainer();
  const before = Array.from(container._perObjectData.vs.Get("worldTransform"));
  Update(container, Parent(calls));

  assert.deepEqual(calls, [], "the parent's per-object values are not asked for");
  assert.deepEqual(Array.from(container._perObjectData.vs.Get("worldTransform")), before);
});

// Carbon snapshots incoming bones before controller updates, then consults the owner's current controller
// (EveChildContainer.cpp:538-549; Tr2GrannyAnimation.cpp:24-45).
for (const state of [ "absent owner", "null controller", "uninitialized", "empty", "ready" ])
{
  test(`animation-owner bone propagation: ${state}`, () =>
  {
    const incoming = new Float32Array(9 * 12), palette = new Float32Array(2 * 12);
    const controller = {
      IsInitialized: () => state !== "uninitialized",
      GetMeshBoneCount: () => state === "empty" ? 0 : 2,
      GetMeshBoneMatrixList: () => palette
    };
    const container = new EveChildContainer(), params = new EveChildUpdateParams(), seen = [];
    params.boneCount = 9;
    params.bones = incoming;
    let currentController = null;
    if (state !== "absent owner") container.SetAnimationOwner({ GetAnimationController: () => currentController });
    Array.prototype.push.call(container.controllers, {
      Update()
      {
        // Changing the borrowed caller record pins the snapshot's position relative to this callback.
        if (state === "absent owner" || state === "null controller")
        {
          params.boneCount = 0;
          params.bones = null;
        }
        currentController = state === "null controller" ? null : controller;
      }
    });
    Array.prototype.push.call(container.transformModifiers, {
      ApplyTransform(source, boneCount, bones, out)
      {
        seen.push([ boneCount, bones ]);
        return mat4.copy(out, source);
      }
    });
    Array.prototype.push.call(container.objects, {
      UpdateAsyncronous: (_context, childParams) => seen.push([ childParams.boneCount, childParams.bones ])
    });
    container.UpdateAsyncronous({}, params);
    const usesIncoming = state === "absent owner" || state === "null controller";
    const expectedCount = usesIncoming ? 9 : state === "ready" ? 2 : 0;
    const expectedBones = usesIncoming ? incoming : state === "ready" ? palette : null;
    assert.equal(seen.length, 2);
    for (const [ count, bones ] of seen)
    {
      assert.equal(count, expectedCount);
      assert.equal(bones, expectedBones, "the borrowed palette is passed through by identity");
    }
  });
}
