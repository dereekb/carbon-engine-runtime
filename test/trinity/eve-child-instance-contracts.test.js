import assert from "node:assert/strict";
import test from "node:test";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { EveEntity } from "../../npm/dist/trinity/eve/EveEntity.js";
import { EveChildContainer } from "../../npm/dist/trinity/eve/child/EveChildContainer.js";
import { EveChildInstanceContainer } from "../../npm/dist/trinity/eve/child/EveChildInstanceContainer.js";
import { EveChildMesh } from "../../npm/dist/trinity/eve/child/EveChildMesh.js";
import { EveChildTransform } from "../../npm/dist/trinity/eve/child/EveChildTransform.js";
import { EveChildModifierSRT } from "../../npm/dist/trinity/eve/child/modifiers/EveChildModifierSRT.js";
import { mat4 } from "../../npm/dist/global/math/mat4.js";

test("instance containers expose their native EveEntity interface without mapping the shared transform base", () =>
{
  // EveChildInstanceContainer_Blue.cpp:21; native EveChildTransform has no entity exposure.
  const container = new EveChildInstanceContainer();
  const transform = new EveChildTransform();
  assert.equal(exposedInterfaces(container.constructor).has(EveEntity), true);
  assert.equal(exposedInterfaces(transform.constructor).has(EveEntity), false);
});

test("shader options reach the real source child when no instances exist", t =>
{
  const container = new EveChildInstanceContainer();
  const source = new EveChildContainer();
  container.source = source;
  const forwarded = t.mock.method(source, "SetShaderOption");

  container.SetShaderOption("Pattern", "Primary");

  assert.equal(container.instances.length, 0);
  assert.equal(forwarded.mock.callCount(), 1);
  assert.equal(forwarded.mock.calls[0].this, source);
  assert.deepEqual(forwarded.mock.calls[0].arguments, [ "Pattern", "Primary" ]);
});

test("disabling edit mode suppresses source fallback when no instances exist", t =>
{
  const container = new EveChildInstanceContainer();
  const source = new EveChildContainer();
  container.source = source;
  container.disableEditMode = true;
  const forwarded = t.mock.method(source, "SetShaderOption");

  container.SetShaderOption("Pattern", "Primary");

  assert.equal(forwarded.mock.callCount(), 0);
});

test("shader options reach each real instance in order without changing the source", t =>
{
  const container = new EveChildInstanceContainer();
  const source = new EveChildContainer();
  const first = new EveChildContainer();
  const second = new EveChildMesh();
  container.source = source;
  container.instances.push(first, second);
  // Disabling source edit mode must not disable already-created instances.
  container.disableEditMode = true;
  const sourceCalls = t.mock.method(source, "SetShaderOption");
  const calls = [];
  for (const instance of [ first, second ])
  {
    const original = instance.SetShaderOption;
    t.mock.method(instance, "SetShaderOption", function(name, value)
    {
      calls.push([ this, name, value ]);
      return original.call(this, name, value);
    });
  }

  container.SetShaderOption("MaterialUsage", "Turret");

  assert.deepEqual(calls, [
    [ first, "MaterialUsage", "Turret" ],
    [ second, "MaterialUsage", "Turret" ]
  ]);
  assert.equal(sourceCalls.mock.callCount(), 0);
});

// Carbon EveChildInstanceContainer::PopFront (cpp:346-360): drops the oldest instance; empty is a no-op.
test("PopFront removes the oldest instance and leaves an empty list alone", () =>
{
  const container = new EveChildInstanceContainer();
  container.PopFront();
  assert.equal(container.instances.length, 0);
  const first = new EveChildContainer(), second = new EveChildContainer();
  container.instances.push(first, second);
  container.PopFront();
  assert.deepEqual(Array.from(container.instances), [ second ]);
});

// The five overrides EveSpaceObjectChild answers with nothing or false (EveChildInstanceContainer.cpp:412-498).
test("an instance container reports its authored alwaysOn (cpp:495-498)", () =>
{
  const container = new EveChildInstanceContainer();
  assert.equal(container.IsAlwaysOn(), false);
  container.alwaysOn = true;
  assert.equal(container.IsAlwaysOn(), true);
});

test("a transform modifier joins the container and asks for new instances (cpp:412-416)", () =>
{
  const container = new EveChildInstanceContainer();
  container.reset = false;
  const modifier = new EveChildModifierSRT();
  container.AddTransformModifier(modifier);
  assert.deepEqual(Array.from(container.transformModifiers), [ modifier ]);
  assert.equal(container.reset, true);
});

test("a LOD change reaches every instance (cpp:480-483)", t =>
{
  const container = new EveChildInstanceContainer();
  const instances = [ new EveChildContainer(), new EveChildMesh() ];
  container.instances.push(...instances);
  const calls = instances.map(instance => t.mock.method(instance, "ChangeLOD", () => {}));
  container.ChangeLOD(2);
  assert.deepEqual(calls.map(call => call.mock.calls.map(({ arguments: args }) => args)), [ [ [ 2 ] ], [ [ 2 ] ] ]);
});

test("the local-to-world query copies the container's world transform (cpp:450-453)", () =>
{
  const container = new EveChildInstanceContainer();
  mat4.fromTranslation(container.worldTransform, [ 4, 5, 6 ]);
  const out = mat4.create();
  container.GetLocalToWorldTransform(out);
  assert.deepEqual(Array.from(out), Array.from(container.worldTransform));
  assert.notEqual(out, container.worldTransform);
});

test("SetOrigin stores the origin on the container alone (cpp:485-488)", t =>
{
  const container = new EveChildInstanceContainer();
  const instance = new EveChildContainer();
  container.instances.push(instance);
  const forwarded = t.mock.method(instance, "SetOrigin");
  container.SetOrigin(2);
  assert.equal(container.origin, 2);
  assert.equal(forwarded.mock.callCount(), 0);
});
