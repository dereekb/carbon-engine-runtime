import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";
import test from "node:test";
import assert from "node:assert/strict";
import { prepareResourceFixture } from "../support/resourceFixtures.js";
import { PixelFormat } from "../../npm/dist/global/consts/renderContext/index.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/index.js";
import {
  BehaviorGroup,
  EveChildMesh,
  EveEffectRoot2,
  EveMeshOverlayEffect,
  EveSpaceObject2,
  EveSpaceScene,
  Tr2ActionAnimateCurveSet,
  Tr2ActionAnimateValue,
  Tr2ActionBindRTPC,
  Tr2ActionPlayMeshAnimation,
  Tr2DynamicEmitter,
  Tr2GrannyAnimation,
  Tr2HostBitmap,
  Tr2Mesh,
  Tr2ParticleElementDeclaration,
  Tr2ParticleSystem,
  Tr2StreamingBitmapSaver
} from "../../npm/dist/trinity/index.js";

/** What Carbon does where the thing asked for is missing: it logs, returns, and leaves the object as it was. */
function captureLog(t)
{
  const messages = [];
  const sink = (...args) => messages.push(args.find(value => typeof value === "string" && value.length > 0 && value !== "trinity"));
  CcpLog.UnregisterLogEcho(CcpLog.LogToDebugger);
  CcpLog.RegisterLogEcho(sink);
  t.after(() =>
  {
    CcpLog.UnregisterLogEcho(sink);
    CcpLog.RegisterLogEcho(CcpLog.LogToDebugger);
  });
  return messages;
}

for (const Action of [ Tr2ActionAnimateCurveSet, Tr2ActionAnimateValue, Tr2ActionBindRTPC ])
{
  test(`${Action.name} refuses to evaluate an expression before it is linked`, () =>
  {
    assert.throws(() => new Action().EvaluateExpression("1 + 1"), /controller needs to be running when evaluating expressions/);
  });
}

test("a mesh animation action that drives its owner has no destination before it is linked (Tr2ActionPlayMeshAnimation.cpp:137-147)", () =>
{
  const action = new Tr2ActionPlayMeshAnimation();
  action.destinationType = Tr2ActionPlayMeshAnimation.DestinationType.OWNER;
  assert.equal(action.GetDestination(), null);
});

test("a behavior group takes only a space object as its parent (BehaviorGroup.cpp:918-924)", () =>
{
  const group = new BehaviorGroup();
  group.UpdateSyncronous({}, { spaceObjectParent: new EveEffectRoot2() });
  assert.equal(group.GetParent(), null);

  const ship = new EveSpaceObject2();
  group.UpdateSyncronous({}, { spaceObjectParent: ship });
  assert.equal(group.GetParent(), ship);
});

const model = (name, meshBindings) => ({ name, meshBindings, skeleton: { name, bones: [ { name: `${name} root`, parentIndex: -1 } ] } });
const file = (...models) => ({ models, meshes: [ { boneBindings: [ { name: "bound root" } ] }, { boneBindings: [] } ], animations: [] });

test("a granny file without the named model logs it and builds nothing (Tr2GrannyAnimation.cpp:738-751, :795-799)", t =>
{
  const messages = captureLog(t);
  const animation = new Tr2GrannyAnimation();
  animation.model_ = "missing";
  animation.SetGrannyResource(file(model("ship", [ 0 ])));
  assert.equal(animation._runtimeModel, null);
  assert.ok(messages.some(message => message.includes("Model 'missing' not found")), messages.join("\n"));
});

test("a granny file with no models logs it and builds nothing (Tr2GrannyAnimation.cpp:800-819)", t =>
{
  const messages = captureLog(t);
  const animation = new Tr2GrannyAnimation();
  animation.SetGrannyResource(file());
  assert.equal(animation._runtimeModel, null);
  assert.ok(messages.some(message => message.includes("No model to animate")), messages.join("\n"));
});

test("with a mesh binding the granny model is the one that binds the file's first mesh (Tr2GrannyAnimation.cpp:717-736)", () =>
{
  const animation = new Tr2GrannyAnimation();
  animation.SetUseMeshBinding(true);
  animation.SetGrannyResource(file(model("other", [ 1 ]), model("bound", [ 1, 0 ])));
  assert.equal(animation._runtimeModel.model.name, "bound");
  assert.deepEqual(animation._meshBoneIndices, [ 0 ]);
});

test("changing the SH lighting manager leaves the planets' received lighting alone (EveSpaceScene.cpp:3344-3364)", t =>
{
  const scene = new EveSpaceScene(), planet = new EveSpaceObject2(), ship = new EveSpaceObject2();
  scene.planets.push(planet);
  scene.objects.push(ship);
  const manager = {};
  for (const object of [ planet, ship ])
  {
    t.mock.method(object, "RegisterSecondaryLightSource", () => {});
    t.mock.method(object, "UnregisterSecondaryLightSource", () => {});
  }
  const planetClear = t.mock.method(planet, "ClearShLighting", () => {}), shipClear = t.mock.method(ship, "ClearShLighting", () => {});
  scene.SetShLightingManager(manager);
  scene.SetShLightingManager(null);
  assert.equal(shipClear.mock.callCount(), 1);
  assert.equal(planetClear.mock.callCount(), 0);
});

test("a morph target the mesh lacks is logged (Tr2Mesh.cpp:261-288)", t =>
{
  const resource = new TriGeometryRes();
  resource.SetupMeshes({ meshes: [ { lods: [ {} ] } ] });
  prepareResourceFixture(resource);
  const mesh = new Tr2Mesh(), messages = captureLog(t);
  mesh.SetMorphTargetWeight("Frown", 1);
  assert.equal(mesh.GetMorphTargetWeight("Frown"), 0);
  assert.deepEqual(messages, [ "Tr2Mesh::SetMorphTargetWeight cannot find Frown", "Tr2Mesh::GetMorphTargetWeight cannot find Frown" ]);
});

/** One particle element. */
function element(elementType, values = {})
{
  return Object.assign(new Tr2ParticleElementDeclaration(), { elementType }, values);
}

/** A system over these elements, its declaration just rebuilt. */
function particles(...elements)
{
  const system = new Tr2ParticleSystem();
  for (const item of elements) system.elements.push(item);
  return system;
}

const { POSITION, CUSTOM } = Tr2ParticleElementDeclaration.Type;

test("a particle declaration Carbon refuses is logged and left empty (Tr2ParticleSystem.cpp:1170-1207)", t =>
{
  const messages = captureLog(t);
  const cases = [
    [ [ element(POSITION), element(POSITION) ], "Duplicate semantics POSITION in a particle system" ],
    [ [ element(POSITION), element(CUSTOM, { customName: "size", usedByGPU: true, usageIndex: 8 }) ],
      "Particle declaration element size usage index 8 is out of range (needs to be less than 8)" ],
    [ [ element(CUSTOM, { customName: "size", usedByGPU: true, usageIndex: 1 }), element(CUSTOM, { customName: "spin", usedByGPU: true, usageIndex: 1 }) ],
      "Duplicate usage index 1 for particle declaration element spin" ]
  ];
  for (const [ elements, message ] of cases)
  {
    messages.length = 0;
    const system = particles(...elements);
    system.UpdateElementDeclaration();
    assert.equal(system.IsValid(), false);
    assert.equal(system.GetElementDeclaration().size, 0);
    assert.deepEqual([ ...new Set(messages) ], [ message ]);
  }
});

test("an emitter with an element no generator fills logs its name (Tr2DynamicEmitter.cpp:247-254)", t =>
{
  const system = particles(element(POSITION));
  system.UpdateElementDeclaration();
  const emitter = new Tr2DynamicEmitter();
  emitter.particleSystem = system;
  const messages = captureLog(t);
  emitter.Rebind();
  assert.equal(emitter.isValid, false);
  assert.deepEqual(messages, [ "Unbound particle element POSITION in a particle emitter" ]);
});

test("a child mesh passes a shader option to its overlay effects, after the mesh and before the decals (EveChildMesh.cpp:1281-1303)", t =>
{
  const child = new EveChildMesh(), overlay = new EveMeshOverlayEffect(), calls = [];
  child.mesh = Object.assign(new Tr2Mesh(), { SetShaderOption: (...args) => calls.push([ "mesh", ...args ]) });
  t.mock.method(overlay, "SetShaderOption", (...args) => calls.push([ "overlay", ...args ]));
  child.overlayEffects.push(overlay);
  child.SetShaderOption("SPACE_OBJECT_STATE", "ON");
  assert.deepEqual(calls, [ [ "mesh", "SPACE_OBJECT_STATE", "ON" ], [ "overlay", "SPACE_OBJECT_STATE", "ON" ] ]);
});

test("compressing without the compression callbacks registered says so instead of returning false", async () =>
{
  const bitmap = new Tr2HostBitmap();
  bitmap.Create(4, 4, 1, PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
  await assert.rejects(bitmap.Compress(6, 2, new Tr2HostBitmap()), /BCN_CALLBACK_MODULES/);
});

test("the bitmap saver logs why it did not start (Tr2StreamingBitmapSaver.cpp:63-90)", t =>
{
  const messages = captureLog(t), saver = new Tr2StreamingBitmapSaver();
  const sink = { Write: bytes => bytes.length }, full = { Write: () => 0 };
  const { PIXEL_FORMAT_B8G8R8A8_UNORM, PIXEL_FORMAT_R32G32B32A32_FLOAT } = PixelFormat;
  saver.StartSaving(sink, 0, 32, PIXEL_FORMAT_B8G8R8A8_UNORM);
  saver.StartSaving(null, 4, 4, PIXEL_FORMAT_B8G8R8A8_UNORM);
  saver.StartSaving(sink, 4, 4, PIXEL_FORMAT_R32G32B32A32_FLOAT);
  saver.StartSaving(full, 4, 4, PIXEL_FORMAT_B8G8R8A8_UNORM);
  assert.deepEqual(messages, [
    "Tr2StreamingBitmapSaver::StartSaving invalid image dimensions (0 x 32)",
    "Tr2StreamingBitmapSaver::StartSaving failed to open Blue stream",
    "Tr2StreamingBitmapSaver::StartSaving failed to write TGA header",
    "Tr2StreamingBitmapSaver::StartSaving failed to write TGA header"
  ]);
});
