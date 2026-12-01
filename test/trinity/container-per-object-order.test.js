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
