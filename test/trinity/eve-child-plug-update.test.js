// EveChildPlug update, visibility, LOD, renderables, bounds and world transform
// (trinity/trinity/Eve/SpaceObject/Children/EveChildPlug.cpp:159-261, 467-484 at a0d47196).
import test from "node:test";
import assert from "node:assert/strict";

import { EveChildPlug, EveChildRef, EveChildUpdateParams, Tr2Controller, Tr2ExternalParameter } from "../../npm/dist/trinity/index.js";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { quat } from "../../npm/dist/global/math/quat.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";
import { vec4 } from "../../npm/dist/global/math/vec4.js";
import { sph3 } from "../../npm/dist/global/math/sph3.js";

const EVE_BOUNDS_NORMAL = 0; // BoundingSphereQuery::EVE_BOUNDS_NORMAL
const EVE_BOUNDS_WITH_CHILDREN = 1;

/** A rotating, non-uniformly scaled, translated parent: an identity parent would hide a composition. */
function makeParent()
{
  const rotation = quat.setAxisAngle(quat.create(), vec3.normalize(vec3.create(), [ 1, 2, 3 ]), 0.7);
  return mat4.fromRotationTranslationScale(mat4.create(), rotation, [ 10, -20, 30 ], [ 2, 3, 0.5 ]);
}

/** An object that records each params it is handed, as a copy: the plug reuses its record. */
function makeRecorder(calls)
{
  const object = new EveChildRef();
  const record = phase => (updateContext, params) => calls.push({
    phase,
    object,
    updateContext,
    params,
    spaceObjectParent: params.spaceObjectParent,
    childParent: params.childParent,
    boneCount: params.boneCount,
    bones: params.bones,
    ownerMaxSpeed: params.ownerMaxSpeed,
    activationStrength: params.activationStrength,
    controllerUpdateFrequency: params.controllerUpdateFrequency,
    isVisible: params.isVisible,
    localToWorldTransform: mat4.clone(params.localToWorldTransform),
    worldVelocity: vec3.clone(params.worldVelocity)
  });
  object.UpdateSyncronous = record("sync");
  object.UpdateAsyncronous = record("async");
  return object;
}

function makeParams(parent)
{
  const params = new EveChildUpdateParams();
  params.spaceObjectParent = { name: "owner" };
  params.childParent = { name: "socket" };
  params.boneCount = 3;
  params.bones = new Float32Array(3 * 12);
  params.ownerMaxSpeed = 250;
  params.activationStrength = 0.25;
  params.controllerUpdateFrequency = 0.125;
  params.isVisible = true;
  mat4.copy(params.localToWorldTransform, parent);
  vec3.set(params.worldVelocity, 1, 2, 3);
  return params;
}

function assertForwarded(call, params, plug, isVisible)
{
  assert.notEqual(call.params, params, "the objects get a copy, not the caller's params");
  assert.equal(call.spaceObjectParent, params.spaceObjectParent);
  assert.equal(call.childParent, plug, "the plug is its objects' child parent");
  assert.equal(call.boneCount, params.boneCount);
  assert.equal(call.bones, params.bones);
  assert.equal(call.ownerMaxSpeed, params.ownerMaxSpeed);
  assert.equal(call.activationStrength, params.activationStrength);
  assert.equal(call.controllerUpdateFrequency, params.controllerUpdateFrequency);
  assert.equal(call.isVisible, isVisible);
  assert.deepEqual(Array.from(call.localToWorldTransform), Array.from(params.localToWorldTransform), "the transform passes on unchanged");
  assert.deepEqual(Array.from(call.worldVelocity), Array.from(params.worldVelocity));
}

test("UpdateAsyncronous takes the parent's transform as the plug's world transform, not its SRT composed with it (cpp:232-253)", () =>
{
  const parent = makeParent();
  const plug = new EveChildPlug();
  vec3.set(plug.translation, 5, 6, 7);
  vec3.set(plug.scaling, 4, 1, 2);
  quat.setAxisAngle(plug.rotation, [ 0, 1, 0 ], 1.1);
  plug.RebuildLocalTransform();

  const transform = mat4.create();
  assert.deepEqual(Array.from(plug.GetLocalToWorldTransform(transform)), Array.from(mat4.create()), "identity before the first update (cpp:16)");

  const params = makeParams(parent);
  plug.UpdateAsyncronous({}, params);

  assert.equal(plug.GetLocalToWorldTransform(transform), transform, "out is returned");
  for (let i = 0; i < 16; i++)
  {
    assert.ok(Math.abs(transform[i] - parent[i]) < 1e-5, `world[${i}] is the parent's`);
  }

  // Carbon `m_localTransform * parentTransform` (EveChildTransform.cpp:70), with the local built from the SRT as
  // EveChildTransform::RebuildLocalTransform does (TransformationMatrix(s, r, t)), is what EveChildTransform would
  // give; the plug does not apply it. Compare every element: with this parent the x translation alone differs by
  // only about 0.5, while the translation's y and the scaled basis differ by far more.
  const local = mat4.fromRotationTranslationScale(mat4.create(), plug.rotation, plug.translation, plug.scaling);
  const composed = mat4.multiply(mat4.create(), parent, local);
  let difference = 0;
  for (let i = 0; i < 16; i++) difference = Math.max(difference, Math.abs(composed[i] - transform[i]));
  assert.ok(difference > 1, "the plug's own SRT is not composed onto the parent");
  assert.ok(Math.abs(composed[13] - transform[13]) > 1, "the composed translation is elsewhere");

  assert.deepEqual(Array.from(params.localToWorldTransform), Array.from(parent), "the caller's params are untouched");
});

test("objects see the plug's transform through childParent: this frame's in async, the last one's in sync (cpp:220-253)", () =>
{
  const plug = new EveChildPlug();
  const seen = [];
  const object = new EveChildRef();
  object.UpdateSyncronous = (updateContext, params) => seen.push([ "sync", mat4.clone(params.childParent.GetLocalToWorldTransform(mat4.create())) ]);
  object.UpdateAsyncronous = (updateContext, params) => seen.push([ "async", mat4.clone(params.childParent.GetLocalToWorldTransform(mat4.create())) ]);
  plug.objects.push(object);

  const first = makeParent();
  const second = mat4.translate(mat4.create(), first, [ 1, 2, 3 ]);
  const identity = Array.from(mat4.create());

  plug.UpdateSyncronous({}, makeParams(first));
  plug.UpdateAsyncronous({}, makeParams(first));
  plug.UpdateSyncronous({}, makeParams(second));
  plug.UpdateAsyncronous({}, makeParams(second));

  assert.deepEqual(seen.map(entry => entry[0]), [ "sync", "async", "sync", "async" ]);
  assert.deepEqual(Array.from(seen[0][1]), identity, "before the first async update the plug answers identity");
  assert.deepEqual(Array.from(seen[1][1]), Array.from(first), "async writes the transform before the objects run");
  assert.deepEqual(Array.from(seen[2][1]), Array.from(first), "sync sees the previous frame's");
  assert.deepEqual(Array.from(seen[3][1]), Array.from(second));
});

test("UpdateAsyncronous forwards a copy of the params to every object, then updates the controllers (cpp:232-248)", () =>
{
  const calls = [];
  const plug = new EveChildPlug();
  const first = makeRecorder(calls), second = makeRecorder(calls);
  plug.objects.push(first, second);

  const frequencies = [];
  const controller = new Tr2Controller();
  controller.Update = frequency => frequencies.push(frequency);
  plug.controllers.push(controller);

  const parent = makeParent();
  const params = makeParams(parent);
  const updateContext = {};
  plug.UpdateAsyncronous(updateContext, params);

  assert.deepEqual(calls.map(call => call.object), [ first, second ]);
  for (const call of calls)
  {
    assert.equal(call.phase, "async");
    assert.equal(call.updateContext, updateContext);
    assertForwarded(call, params, plug, true);
  }
  assert.deepEqual(frequencies, [ 0.125 ]);
  assert.equal(params.childParent.name, "socket", "the caller's child parent is untouched");

  calls.length = 0;
  plug.display = false;
  plug.UpdateAsyncronous(updateContext, params);
  assert.equal(calls.length, 2, "a hidden plug still updates its objects");
  for (const call of calls) assertForwarded(call, params, plug, false);
  assert.deepEqual(frequencies, [ 0.125, 0.125 ]);
});

test("UpdateSyncronous forwards the same copy and leaves the world transform alone (cpp:220-230)", () =>
{
  const calls = [];
  const plug = new EveChildPlug();
  const object = makeRecorder(calls);
  plug.objects.push(object);

  const params = makeParams(makeParent());
  plug.UpdateSyncronous({}, params);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].phase, "sync");
  assertForwarded(calls[0], params, plug, true);
  assert.deepEqual(Array.from(plug.GetLocalToWorldTransform(mat4.create())), Array.from(mat4.create()));

  calls.length = 0;
  params.isVisible = false;
  plug.UpdateSyncronous({}, params);
  assertForwarded(calls[0], params, plug, false);
});

test("visibility, renderables and quads stop at a hidden plug; quad registration and LOD do not (cpp:159-218, 255-261)", () =>
{
  const plug = new EveChildPlug();
  const seen = [];
  const object = new EveChildRef();
  object.UpdateVisibility = (updateContext, parentTransform, parentLod) => seen.push([ "visibility", updateContext, parentTransform, parentLod ]);
  object.GetRenderables = renderables => renderables.push(object);
  object.RegisterWithQuadRenderer = quadRenderer => seen.push([ "register", quadRenderer ]);
  object.AddQuadsToQuadRenderer = (frustum, quadRenderer) => seen.push([ "quads", frustum, quadRenderer ]);
  object.ChangeLOD = lod => seen.push([ "lod", lod ]);
  plug.objects.push(object);

  const updateContext = {}, parent = makeParent(), frustum = {}, quadRenderer = {};
  plug.UpdateVisibility(updateContext, parent, 2);
  const renderables = [];
  plug.GetRenderables(renderables);
  plug.RegisterWithQuadRenderer(quadRenderer);
  plug.AddQuadsToQuadRenderer(frustum, quadRenderer);
  plug.ChangeLOD(1);

  assert.deepEqual(renderables, [ object ], "the plug itself is not a renderable");
  assert.deepEqual(seen, [
    [ "visibility", updateContext, parent, 2 ],
    [ "register", quadRenderer ],
    [ "quads", frustum, quadRenderer ],
    [ "lod", 1 ]
  ]);

  seen.length = 0;
  plug.display = false;
  plug.UpdateVisibility(updateContext, parent, 2);
  renderables.length = 0;
  plug.GetRenderables(renderables);
  plug.RegisterWithQuadRenderer(quadRenderer);
  plug.AddQuadsToQuadRenderer(frustum, quadRenderer);
  plug.ChangeLOD(0);

  assert.deepEqual(renderables, []);
  assert.deepEqual(seen, [
    [ "register", quadRenderer ],
    [ "lod", 0 ]
  ]);
});

test("GetBoundingSphere merges the objects' spheres as BoundingSphereUpdate does and ignores the query (cpp:185-198)", () =>
{
  const plug = new EveChildPlug();
  const sphere = vec4.fromValues(9, 9, 9, 9);
  assert.equal(plug.GetBoundingSphere(sphere, EVE_BOUNDS_NORMAL), false, "no objects, no sphere");
  assert.deepEqual(Array.from(sphere), [ 9, 9, 9, 9 ], "an unanswered query leaves the sphere alone");

  const queries = [], received = [];
  const makeSphereObject = value =>
  {
    const object = new EveChildRef();
    object.GetBoundingSphere = (out, query) =>
    {
      queries.push(query);
      received.push(Array.from(out));
      if (!value) return false;
      vec4.copy(out, value);
      return true;
    };
    return object;
  };
  plug.objects.push(
    makeSphereObject([ 0, 0, 0, 1 ]),
    makeSphereObject(null),
    makeSphereObject([ 4, 0, 0, 1 ]),
    makeSphereObject([ 3, 0, 0, 0.5 ])
  );
  plug.display = false;

  assert.equal(plug.GetBoundingSphere(sphere, EVE_BOUNDS_WITH_CHILDREN), true, "display is not consulted");
  assert.deepEqual(queries, [ EVE_BOUNDS_NORMAL, EVE_BOUNDS_NORMAL, EVE_BOUNDS_NORMAL, EVE_BOUNDS_NORMAL ]);
  // One sphere, initialised once to (0, 0, 0, -1), is handed to every object.
  assert.deepEqual(received, [ [ 0, 0, 0, -1 ], [ 0, 0, 0, 1 ], [ 0, 0, 0, 1 ], [ 4, 0, 0, 1 ] ]);
  // (0,0,0,1) grown by (4,0,0,1): delta 4, centre += 0.5 * (1 + 0 / 4) * 4, radius 0.5 * (1 + 1 + 4)
  // (BoundingSphere.cpp:63-67); (3,0,0,0.5) is then inside (cpp:52-55).
  assert.deepEqual(Array.from(sphere), [ 2, 0, 0, 3 ]);
});

test("boundingSphereUpdateCarbon__AddSphere: a result inside add becomes add; a negative radius has no special case (BoundingSphere.cpp:49-68)", () =>
{
  // cpp:56-60: the result lies inside the added sphere, so it becomes the added sphere.
  const inside = sph3.boundingSphereUpdateCarbon__AddSphere(vec4.fromValues(1, 0, 0, 1), vec4.fromValues(0, 0, 0, 5));
  assert.deepEqual(Array.from(inside), [ 0, 0, 0, 5 ]);

  // (0,0,0,1) + (5,0,0,-1): neither is inside the other; centre += 0.5 * (1 + (-1 - 1) / 5) * 5, radius
  // 0.5 * (1 - 1 + 5). sph3.union would treat the negative radius as empty and return (0,0,0,1).
  const negative = sph3.boundingSphereUpdateCarbon__AddSphere(vec4.fromValues(0, 0, 0, 1), vec4.fromValues(5, 0, 0, -1));
  const expected = [ 1.5, 0, 0, 2.5 ];
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(negative[i] - expected[i]) < 1e-6, `sphere[${i}]`);

  assert.equal(sph3.boundingSphereIsSphereInsideCarbon(vec4.fromValues(0, 0, 0, 3), vec4.fromValues(1, 0, 0, 2)), true);
  assert.equal(sph3.boundingSphereIsSphereInsideCarbon(vec4.fromValues(0, 0, 0, 2), vec4.fromValues(0, 0, 0, 3)), false);
});

test("SetInheritProperties stores the colours without passing them on; external parameters append (cpp:467-484)", () =>
{
  const plug = new EveChildPlug();
  const object = new EveChildRef();
  let forwarded = false;
  object.SetInheritProperties = () => { forwarded = true; };
  plug.objects.push(object);

  const colorSet = Array.from({ length: 64 }, (_, index) => vec4.fromValues(index, 0, 0, 1));
  plug.SetInheritProperties(colorSet);
  plug.SetInheritProperties(colorSet);
  assert.equal(forwarded, false, "the plug keeps the colours; its objects are not told");

  const parameter = new Tr2ExternalParameter();
  plug.AddExternalParameter(parameter);
  assert.equal(plug.GetExternalParameters(), plug.externalParameters);
  assert.deepEqual(Array.from(plug.GetExternalParameters()), [ parameter ]);
});
