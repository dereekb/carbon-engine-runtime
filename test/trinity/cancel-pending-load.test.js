import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { EveChildContainer, EveChildPlug, EveChildRef, EveChildSocket, EveMeshOverlayEffect, EveMultiEffect, EveMultiEffectParameter, EveShip2, Tr2ActionChildEffect, Tr2ActionOverlay, Tr2Controller, Tr2ControllerReference, Tr2StateMachine, Tr2StateMachineState, UnlinkReason } from "../../npm/dist/trinity/index.js";

// Carbon's BeResMan->LoadObject returns before its caller can end, so no load outlives its owner there. Ours arrives
// later, and is dropped as BlueAsyncRes drops a queued load (BlueAsyncRes.cpp:48-60, :234-255).

const tick = () => new Promise(resolve => setImmediate(resolve));

/** Holds every load until the test lets its file arrive. */
function holdLoads(t)
{
  const loads = [];
  t.mock.method(blue.resMan, "LoadObject", path => new Promise(resolve => loads.push({ path, resolve })));
  return loads;
}

/** A started controller on `owner` whose only state runs `action`. */
function runAction(owner, action)
{
  const controller = new Tr2Controller();
  const machine = new Tr2StateMachine();
  const state = new Tr2StateMachineState();
  state.actions.Append(action);
  machine.states.Append(state);
  machine.startState = state;
  controller.stateMachines.Append(machine);
  owner.controllers.Append(controller);
  controller.Link(owner);
  controller.Start();
  return controller;
}

/** A multi-effect whose parameter `name` holds `target`. */
function multiEffectFor(name, target)
{
  const multiEffect = new EveMultiEffect();
  const parameter = new EveMultiEffectParameter();
  parameter.name = name;
  parameter.object = target;
  multiEffect.parameters.Append(parameter);
  return multiEffect;
}

test("a plug arriving after its socket ended is ended, not installed", async t =>
{
  const loads = holdLoads(t);
  const socket = new EveChildSocket();
  socket.resPath = "res:/plug.red";
  socket.Initialize();
  socket.SetControllerVariable("heat", 1);
  const plug = new EveChildPlug();

  socket.Destruct();
  loads[0].resolve(plug);
  await tick();

  assert.equal(socket.plug, null);
  assert.equal(socket._pendingPlugCalls, null, "the calls waiting for the plug go with it");
  assert.equal(plug.IsDestructed(), true);
});

test("a plug superseded by a reload is ended", async t =>
{
  const loads = holdLoads(t);
  const socket = new EveChildSocket();
  socket.resPath = "res:/plug.red";
  socket.Initialize();
  socket.Reload();
  const stale = new EveChildPlug(), current = new EveChildPlug();
  loads[0].resolve(stale);
  loads[1].resolve(current);
  await tick();

  assert.equal(socket.plug, current);
  assert.equal(stale.IsDestructed(), true);
  assert.equal(current.IsDestructed(), false);
});

test("a child arriving after its ref ended is ended, not installed", async t =>
{
  const loads = holdLoads(t);
  const ref = new EveChildRef();
  ref.SetResPath("res:/child.red");
  const child = new EveChildContainer();

  ref.Destruct();
  loads[0].resolve(child);
  await tick();

  assert.equal(ref.child, null);
  assert.equal(child.IsDestructed(), true);
});

test("a child effect arriving after its controller's owner ended is ended, not added", async t =>
{
  const loads = holdLoads(t);
  const owner = new EveChildContainer(), action = new Tr2ActionChildEffect();
  action.path = "res:/child.red";
  runAction(owner, action);
  assert.equal(loads.length, 1);
  const child = new EveChildContainer();

  owner.Destruct();
  loads[0].resolve(child);
  await tick();

  assert.equal(action._child, null);
  assert.equal(child.IsDestructed(), true);
});

test("a child effect arriving after its redirected target ended is ended, not added", async t =>
{
  const loads = holdLoads(t);
  const target = new EveShip2(), action = new Tr2ActionChildEffect();
  action.path = "res:/child.red";
  action.targetAnotherOwner = "target";
  runAction(multiEffectFor("target", target), action);
  assert.equal(loads.length, 1);
  const child = new EveChildContainer();

  target.Destruct();
  loads[0].resolve(child);
  await tick();

  assert.equal(action._child, null);
  assert.equal(child.IsDestructed(), true);
});

test("an overlay arriving after its controller's owner ended is ended, not added", async t =>
{
  const loads = holdLoads(t);
  const owner = new EveShip2(), action = new Tr2ActionOverlay();
  action.path = "res:/overlay.red";
  runAction(owner, action);
  assert.equal(loads.length, 1);
  const overlay = new EveMeshOverlayEffect();

  owner.Destruct();
  loads[0].resolve(overlay);
  await tick();

  assert.equal(action._overlay, null);
  assert.equal(overlay.IsDestructed(), true);
});

test("an overlay arriving after Stop is ended, and its redirected owner is not rebound", async t =>
{
  const loads = holdLoads(t);
  const target = new EveShip2(), action = new Tr2ActionOverlay();
  action.path = "res:/overlay.red";
  action.targetAnotherOwner = "target";
  const multiEffect = multiEffectFor("target", target);
  const controller = runAction(multiEffect, action);
  const rebind = t.mock.method(multiEffect, "Rebind", () => {});
  const overlay = new EveMeshOverlayEffect();

  controller.Stop();
  loads[0].resolve(overlay);
  await tick();

  assert.equal(target.overlayEffects.length, 0);
  assert.equal(overlay.IsDestructed(), true);
  assert.equal(rebind.mock.callCount(), 0);
});

test("an overlay arriving after its redirected target ended is ended, not added", async t =>
{
  const loads = holdLoads(t);
  const target = new EveShip2(), action = new Tr2ActionOverlay();
  action.path = "res:/overlay.red";
  action.targetAnotherOwner = "target";
  runAction(multiEffectFor("target", target), action);
  assert.equal(loads.length, 1);
  const overlay = new EveMeshOverlayEffect();

  target.Destruct();
  loads[0].resolve(overlay);
  await tick();

  assert.equal(action._overlay, null);
  assert.equal(overlay.IsDestructed(), true);
});

test("a controller arriving after its reference's owner ended is ended, not installed", async t =>
{
  const loads = holdLoads(t);
  const owner = new EveChildContainer(), reference = new Tr2ControllerReference();
  reference.path = "res:/controller.red";
  reference.Initialize();
  owner.controllers.Append(reference);
  reference.Link(owner);
  const controller = new Tr2Controller();

  owner.Destruct();
  assert.equal(reference.IsDestructed(), true);
  loads[0].resolve(controller);
  await tick();

  assert.equal(reference.controller, null);
  assert.equal(controller.IsDestructed(), true);
});

test("a reference unlinked while loading still gets its controller for the next owner", async t =>
{
  const loads = holdLoads(t);
  const reference = new Tr2ControllerReference(), next = new EveChildContainer();
  reference.path = "res:/controller.red";
  reference.Initialize();
  reference.Link(new EveChildContainer());
  reference.Unlink(UnlinkReason.UNLINKING);
  reference.Link(next);
  const controller = new Tr2Controller();
  loads[0].resolve(controller);
  await tick();

  assert.equal(reference.controller, controller, "Tr2ControllerReference.cpp:47-54 unlinks without dropping m_controller");
  assert.equal(controller.GetOwner(), next);
});
