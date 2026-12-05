// EveChildSocket update, visibility, renderables, bounds, quads, LOD and parameter binding
// (trinity/trinity/Eve/SpaceObject/Children/EveChildSocket.cpp:47-172, 256-342, 415-445 at a0d47196).
import test from "node:test";
import assert from "node:assert/strict";

import {
  Allign,
  BoundingSphereQuery,
  EveChildMesh,
  EveChildParticleSystem,
  EveChildPlug,
  EveChildQuad,
  EveChildRef,
  EveChildSocket,
  EveChildUpdateParams,
  EveSocketParameterBool,
  EveSocketParameterColor,
  EveSocketParameterFilePath,
  EveSocketParameterFloat,
  EveSocketParameterInt,
  EveSocketParameterString,
  EveSocketParameterVector2,
  EveSocketParameterVector3,
  EveSocketParameterVector4,
  EveUpdateContext,
  Tr2ExternalParameter,
  Tr2PointLight,
  Tr2Vector2Parameter,
  Tr2Vector3Parameter,
  Tr2Vector4Parameter
} from "../../npm/dist/trinity/index.js";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { quat } from "../../npm/dist/global/math/quat.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";
import { vec4 } from "../../npm/dist/global/math/vec4.js";

const { EVE_BOUNDS_WITH_CHILDREN } = BoundingSphereQuery;

/** A rotating, non-uniformly scaled, translated parent: an identity parent would hide a composition. */
function makeParent()
{
  const rotation = quat.setAxisAngle(quat.create(), vec3.normalize(vec3.create(), [ 1, 2, 3 ]), 0.7);
  return mat4.fromRotationTranslationScale(mat4.create(), rotation, [ 10, -20, 30 ], [ 2, 3, 0.5 ]);
}

/** A socket with its own rotation, non-uniform scale and translation. */
function makeSocket()
{
  const socket = new EveChildSocket();
  vec3.set(socket.translation, 5, 6, 7);
  vec3.set(socket.scaling, 4, 1, 2);
  quat.setAxisAngle(socket.rotation, [ 0, 1, 0 ], 1.1);
  return socket;
}

/** Carbon `local * parent` (row-vector, local first) is gl `parent . local`. */
function compose(parent, scaling, rotation, translation)
{
  const local = mat4.fromRotationTranslationScale(mat4.create(), rotation, translation, scaling);
  return mat4.multiply(mat4.create(), parent, local);
}

function assertClose(actual, expected, message)
{
  for (let i = 0; i < 16; i++)
  {
    assert.ok(Math.abs(actual[i] - expected[i]) < 1e-5, `${message}: [${i}] ${actual[i]} != ${expected[i]}`);
  }
}

function makeExternal(name, target, attribute)
{
  const external = new Tr2ExternalParameter();
  external.SetName(name);
  external.SetDestinationObject(target);
  external.SetDestinationAttribute(attribute);
  external.Initialize();
  return external;
}

function makeParams(parent)
{
  const params = new EveChildUpdateParams();
  params.spaceObjectParent = null;
  params.childParent = null;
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

test("UpdateAsyncronous composes the socket's SRT onto the parent and the plug's objects compose onto that (cpp:322-342)", () =>
{
  const parent = makeParent();
  const socket = makeSocket();
  const plug = new EveChildPlug();
  const mesh = new EveChildMesh();
  vec3.set(mesh.translation, -3, 2, 1);
  vec3.set(mesh.scaling, 1, 2, 3);
  quat.setAxisAngle(mesh.rotation, [ 1, 0, 0 ], 0.4);
  plug.objects.push(mesh);
  socket.plug = plug;

  assert.deepEqual(Array.from(socket.GetLocalToWorldTransform(mat4.create())), Array.from(mat4.create()), "identity before the first update");

  const params = makeParams(parent);
  socket.UpdateAsyncronous(new EveUpdateContext(), params);

  const socketWorld = compose(parent, socket.scaling, socket.rotation, socket.translation);
  assertClose(socket.worldTransform, socketWorld, "socket world = local * parent");
  const transform = mat4.create();
  assert.equal(socket.GetLocalToWorldTransform(transform), transform, "out is returned");
  assertClose(transform, socketWorld, "GetLocalToWorldTransform");

  // The wrong operand order differs, so the assertion above discriminates.
  const wrong = mat4.multiply(mat4.create(), mat4.fromRotationTranslationScale(mat4.create(), socket.rotation, socket.translation, socket.scaling), parent);
  assert.ok(Math.abs(wrong[12] - socketWorld[12]) > 1e-3 || Math.abs(wrong[1] - socketWorld[1]) > 1e-3);

  assertClose(plug.GetLocalToWorldTransform(mat4.create()), socketWorld, "the plug takes the socket's world transform");
  assertClose(mesh.worldTransform, compose(socketWorld, mesh.scaling, mesh.rotation, mesh.translation), "the plug's object composes onto the socket's world");

  assert.deepEqual(Array.from(params.localToWorldTransform), Array.from(parent), "the caller's params are untouched");
  assert.equal(params.childParent, null);
});

test("UpdateAsyncronous builds the world transform without a plug (cpp:324-326)", () =>
{
  const parent = makeParent();
  const socket = makeSocket();
  socket.UpdateAsyncronous(new EveUpdateContext(), makeParams(parent));
  assertClose(socket.worldTransform, compose(parent, socket.scaling, socket.rotation, socket.translation), "world without a plug");
});

test("the plug gets a copy of the params: the socket as child parent, its world transform, hidden with the socket (cpp:304-337)", () =>
{
  const parent = makeParent();
  const socket = makeSocket();
  const plug = new EveChildPlug();
  const seen = [];
  const record = phase => (updateContext, params) => seen.push({
    phase,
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
  plug.UpdateSyncronous = record("sync");
  plug.UpdateAsyncronous = record("async");
  socket.plug = plug;

  const params = makeParams(parent);
  params.spaceObjectParent = { name: "owner" };
  const updateContext = new EveUpdateContext();
  socket.UpdateSyncronous(updateContext, params);
  socket.UpdateAsyncronous(updateContext, params);
  socket.UpdateSyncronous(updateContext, params);

  const socketWorld = compose(parent, socket.scaling, socket.rotation, socket.translation);
  assert.deepEqual(seen.map(call => call.phase), [ "sync", "async", "sync" ]);
  for (const call of seen)
  {
    assert.notEqual(call.params, params, "the plug gets a copy, not the caller's params");
    assert.equal(call.updateContext, updateContext);
    assert.equal(call.spaceObjectParent, params.spaceObjectParent);
    assert.equal(call.childParent, socket, "the socket is the plug's child parent");
    assert.equal(call.boneCount, params.boneCount);
    assert.equal(call.bones, params.bones);
    assert.equal(call.ownerMaxSpeed, params.ownerMaxSpeed);
    assert.equal(call.activationStrength, params.activationStrength);
    assert.equal(call.controllerUpdateFrequency, params.controllerUpdateFrequency);
    assert.equal(call.isVisible, true);
    assert.deepEqual(Array.from(call.worldVelocity), [ 1, 2, 3 ]);
  }
  assert.deepEqual(Array.from(seen[0].localToWorldTransform), Array.from(mat4.create()), "sync before any async: the identity world");
  assertClose(seen[1].localToWorldTransform, socketWorld, "async: this frame's world");
  assertClose(seen[2].localToWorldTransform, socketWorld, "sync: the last async's world");
  assert.equal(params.childParent, null, "the caller's child parent is untouched");

  seen.length = 0;
  socket.display = false;
  socket.UpdateSyncronous(updateContext, params);
  socket.UpdateAsyncronous(updateContext, params);
  assert.deepEqual(seen.map(call => [ call.phase, call.isVisible ]), [ [ "sync", false ], [ "async", false ] ], "a hidden socket still updates its plug, as hidden");

  seen.length = 0;
  socket.display = true;
  params.isVisible = false;
  socket.UpdateAsyncronous(updateContext, params);
  assert.equal(seen[0].isVisible, false, "isVisible &= m_display keeps the caller's false");
});

test("UpdateSyncronous propagates the parameters before the plug, and only with a plug (cpp:304-320)", () =>
{
  const socket = new EveChildSocket();
  const order = [];
  const parameter = new EveSocketParameterString();
  parameter.Propagate = () => order.push("propagate");
  socket.parameters.push(parameter);

  const params = makeParams(makeParent());
  socket.UpdateSyncronous(new EveUpdateContext(), params);
  assert.deepEqual(order, [], "no plug, no propagation");

  const plug = new EveChildPlug();
  plug.UpdateSyncronous = () => order.push("plug");
  plug.UpdateAsyncronous = () => order.push("plug async");
  socket.plug = plug;
  socket.UpdateSyncronous(new EveUpdateContext(), params);
  socket.UpdateAsyncronous(new EveUpdateContext(), params);
  assert.deepEqual(order, [ "propagate", "plug", "plug async" ], "UpdateAsyncronous does not propagate");
});

test("visibility, renderables and quads stop at a hidden socket; quad registration, LOD and colours do not (cpp:256-302, 415-445)", () =>
{
  const socket = new EveChildSocket();
  const updateContext = new EveUpdateContext(), parent = makeParent(), frustum = {}, quadRenderer = {};
  const renderables = [];

  // No plug: nothing to forward to.
  socket.UpdateVisibility(updateContext, parent, 2);
  socket.GetRenderables(renderables);
  socket.RegisterWithQuadRenderer(quadRenderer);
  socket.AddQuadsToQuadRenderer(frustum, quadRenderer);
  socket.ChangeLOD(1);
  socket.SetInheritProperties([]);
  assert.deepEqual(renderables, []);

  const plug = new EveChildPlug();
  const object = new EveChildRef();
  const seen = [];
  plug.UpdateVisibility = (context, transform, lod) => seen.push([ "visibility", context, transform, lod ]);
  plug.RegisterWithQuadRenderer = renderer => seen.push([ "register", renderer ]);
  plug.AddQuadsToQuadRenderer = (view, renderer) => seen.push([ "quads", view, renderer ]);
  plug.ChangeLOD = lod => seen.push([ "lod", lod ]);
  plug.SetInheritProperties = colorSet => seen.push([ "colours", colorSet ]);
  object.GetRenderables = out => out.push(object);
  plug.objects.push(object);
  socket.plug = plug;

  const colorSet = [ vec4.fromValues(1, 0, 0, 1) ];
  socket.UpdateVisibility(updateContext, parent, 2);
  socket.GetRenderables(renderables);
  socket.RegisterWithQuadRenderer(quadRenderer);
  socket.AddQuadsToQuadRenderer(frustum, quadRenderer);
  socket.ChangeLOD(1);
  socket.SetInheritProperties(colorSet);

  assert.deepEqual(renderables, [ object ], "the plug's objects render; the socket itself does not");
  assert.deepEqual(seen, [
    [ "visibility", updateContext, parent, 2 ],
    [ "register", quadRenderer ],
    [ "quads", frustum, quadRenderer ],
    [ "lod", 1 ],
    [ "colours", colorSet ]
  ]);

  seen.length = 0;
  renderables.length = 0;
  socket.display = false;
  socket.UpdateVisibility(updateContext, parent, 2);
  socket.GetRenderables(renderables);
  socket.RegisterWithQuadRenderer(quadRenderer);
  socket.AddQuadsToQuadRenderer(frustum, quadRenderer);
  socket.ChangeLOD(0);
  socket.SetInheritProperties(colorSet);

  assert.deepEqual(renderables, []);
  assert.deepEqual(seen, [
    [ "register", quadRenderer ],
    [ "lod", 0 ],
    [ "colours", colorSet ]
  ]);
});

test("GetBoundingSphere takes the plug's merged sphere, asks with the default query and ignores display (cpp:276-286)", () =>
{
  const socket = new EveChildSocket();
  const sphere = vec4.fromValues(9, 9, 9, 9);
  assert.equal(socket.GetBoundingSphere(sphere), false, "no plug, no sphere");
  assert.deepEqual(Array.from(sphere), [ 9, 9, 9, 9 ]);

  const plug = new EveChildPlug();
  const makeSphereObject = value =>
  {
    const object = new EveChildRef();
    object.GetBoundingSphere = out =>
    {
      vec4.copy(out, value);
      return true;
    };
    return object;
  };
  plug.objects.push(makeSphereObject([ 0, 0, 0, 1 ]), makeSphereObject([ 4, 0, 0, 1 ]));
  socket.plug = plug;
  socket.display = false;

  assert.equal(socket.GetBoundingSphere(sphere, EVE_BOUNDS_WITH_CHILDREN), true, "display is not consulted");
  // The plug's BoundingSphereUpdate merge (BoundingSphere.cpp:63-67), copied out unchanged.
  assert.deepEqual(Array.from(sphere), [ 2, 0, 0, 3 ]);

  const calls = [];
  plug.GetBoundingSphere = (...args) =>
  {
    calls.push([ Array.from(args[0]), args.length ]);
    return false;
  };
  vec4.set(sphere, 9, 9, 9, 9);
  assert.equal(socket.GetBoundingSphere(sphere, EVE_BOUNDS_WITH_CHILDREN), false, "the plug did not answer");
  assert.deepEqual(Array.from(sphere), [ 9, 9, 9, 9 ], "an unanswered query leaves the sphere alone");
  assert.deepEqual(calls, [ [ [ 0, 0, 0, -1 ], 1 ] ], "the plug gets (0, 0, 0, -1) and no query, as Carbon's default argument");
});

test("BindParameters binds the plug's external parameters through GetExternalParameters, making parameters by destination type (cpp:47-172)", () =>
{
  const quad = new EveChildQuad();
  const light = new Tr2PointLight();
  light.name = "lamp";
  light.lightProfilePath = "res:/profile.ies";

  const plug = new EveChildPlug();
  plug.AddExternalParameter(makeExternal("Visible", quad, "display"));
  plug.AddExternalParameter(makeExternal("Glow", quad, "brightness"));
  plug.AddExternalParameter(makeExternal("Tint", quad, "color"));
  plug.AddExternalParameter(makeExternal("Label", light, "name"));
  plug.AddExternalParameter(makeExternal("Profile", light, "lightProfilePath"));
  plug.AddExternalParameter(new Tr2ExternalParameter());

  let asked = 0;
  plug.GetExternalParameters = function ()
  {
    asked++;
    return EveChildPlug.prototype.GetExternalParameters.call(this);
  };

  const socket = new EveChildSocket();
  socket.BindParameters();
  assert.equal(socket.parameters.length, 0, "no plug, nothing bound");

  socket.plug = plug;
  socket.BindParameters();
  assert.equal(asked, 1, "the plug's list is read through GetExternalParameters (cpp:153)");
  assert.deepEqual(
    Array.from(socket.parameters, parameter => [ parameter.constructor, parameter.GetName() ]),
    [
      [ EveSocketParameterBool, "Visible" ],
      [ EveSocketParameterFloat, "Glow" ],
      [ EveSocketParameterColor, "Tint" ],
      [ EveSocketParameterString, "Label" ],
      [ EveSocketParameterFilePath, "Profile" ]
    ],
    "an unbound external parameter adds nothing (cpp:56-60)"
  );
  assert.equal(socket.parameters[3].value, "lamp", "the new parameter starts at the destination's value");
  assert.equal(socket.parameters[4].value, "res:/profile.ies");
  assert.ok(socket.parameters.every(parameter => parameter.Used()), "each new parameter bound its external parameter");

  socket.parameters[1].value = 2;
  vec4.set(socket.parameters[2].value, 0.1, 0.2, 0.3, 0.4);
  socket.parameters[3].value = "beacon";
  socket.Propogate();
  assert.equal(quad.brightness, 2);
  assert.deepEqual(Array.from(quad.color), Array.from(vec4.fromValues(0.1, 0.2, 0.3, 0.4)));
  assert.equal(light.name, "beacon");
});

test("AddParameterForExternal makes Int and Vector2/3/4 parameters, and adds nothing for an unsigned member, as Carbon (cpp:63-125)", () =>
{
  const behavior = new Allign();
  const vector2 = new Tr2Vector2Parameter();
  const vector3 = new Tr2Vector3Parameter();
  const vector4 = new Tr2Vector4Parameter();
  const particles = new EveChildParticleSystem();

  const socket = new EveChildSocket();
  assert.equal(socket.AddParameterForExternal(makeExternal("Frames", behavior, "framesBetweenUpdates")), true, "int32 is Be::LONG");
  assert.equal(socket.AddParameterForExternal(makeExternal("Offset2", vector2, "value")), true);
  assert.equal(socket.AddParameterForExternal(makeExternal("Offset3", vector3, "value")), true);
  assert.equal(socket.AddParameterForExternal(makeExternal("Offset4", vector4, "value")), true, "four floats not named color");
  assert.equal(
    socket.AddParameterForExternal(makeExternal("Clamp", particles, "lodClampLow")),
    false,
    "uint32 is Be::ULONG, which Carbon's switch sends to default (cpp:122-124)"
  );

  assert.deepEqual(
    Array.from(socket.parameters, parameter => [ parameter.constructor, parameter.GetName() ]),
    [
      [ EveSocketParameterInt, "Frames" ],
      [ EveSocketParameterVector2, "Offset2" ],
      [ EveSocketParameterVector3, "Offset3" ],
      [ EveSocketParameterVector4, "Offset4" ]
    ]
  );
});

test("BindParameters rebinds an existing parameter of the same name instead of adding one (cpp:155-169)", () =>
{
  const light = new Tr2PointLight();
  light.name = "lamp";
  const external = new Tr2ExternalParameter();
  external.SetName("Label");
  external.SetDestinationObject(light);
  external.SetDestinationAttribute("name");
  external.Initialize();
  const plug = new EveChildPlug();
  plug.AddExternalParameter(external);

  const socket = new EveChildSocket();
  socket.plug = plug;
  socket.BindParameters();
  socket.BindParameters();
  assert.equal(socket.parameters.length, 1);

  socket.parameters[0].value = "beacon";
  socket.Propogate();
  assert.equal(light.name, "beacon");
});

test("AddParameterForExternal refuses an external parameter with no destination (cpp:55-60)", () =>
{
  const socket = new EveChildSocket();
  assert.equal(socket.AddParameterForExternal(new Tr2ExternalParameter()), false);
  assert.equal(socket.parameters.length, 0);
  assert.equal(EveChildSocket.contains("BaseColor", "color"), true, "Contains lowers the string (cpp:47-51)");
  assert.equal(EveChildSocket.contains("geometryResPath", "Path"), false, "but not the term");
});
