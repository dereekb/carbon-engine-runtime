import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";

import { classRows } from "../support/classRows.js";
import { blue, DictReader, Copier } from "../../npm/dist/blue/index.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { ITr2ControllerAction } from "../../npm/dist/trinity/controllers/action/ITr2ControllerAction.js";
import { Tr2ActionChildEffect } from "../../npm/dist/trinity/controllers/action/Tr2ActionChildEffect.js";
import { EveChildContainer } from "../../npm/dist/trinity/index.js";
const { memberRows } = classRows(ClassInfo);

for (const [Type, values, extra] of [
  [Tr2ActionChildEffect, { childName: "spark", path: "res:/child.red", addOnStart: false }, []]
]) test(`${getRegisteredClassName(Type)} has native contracts and Blue construction without model state`, () =>
{
  const instance = new Type();
  assert.equal(Object.getPrototypeOf(Type.prototype), ITr2ControllerAction.prototype);
  assert.deepEqual([...exposedInterfaces(Type)], [ExposureRoot, Type, ITr2ControllerAction, ...extra]);
  for (const key of ["UpdateValues", "Dispose"])
    assert.equal(instance[key], undefined);
  const created = new DictReader().CreateObject({ _type: getRegisteredClassName(Type), ...values });
  const clone = new Copier().CloneTo(created);
  assert.ok(clone instanceof Type);
  const written = clone.GetValues();
  for (const [key, value] of Object.entries(values)) assert.equal(written[key], value);
  for (const key of ["_child", "_loadRequest", "_instance", "_controller", "_loadedState"])
    assert.equal(Object.hasOwn(written, key), false);
});

test("ChildEffect retains native declaration order and forwards prefetch with a required controller", t =>
{
  assert.deepEqual(memberRows(Tr2ActionChildEffect).map(field => field.name),
    ["path", "childName", "targetAnotherOwner", "addOnStart", "removeOnStop"]);
  const calls = [], owner = {}, action = new Tr2ActionChildEffect();
  const previous = Tr2ActionChildEffect.registerResourcePrefetcher((...args) => calls.push(args));
  t.after(() => Tr2ActionChildEffect.registerResourcePrefetcher(previous));
  action.path = "res:/child.red";
  action.Link({ GetOwner: () => owner });
  assert.deepEqual(calls, [[action.path, owner]]);
  Tr2ActionChildEffect.clearResourcePrefetcher();
  action.Link({ GetOwner: () => owner });
  assert.equal(calls.length, 1);
  assert.throws(() => action.Link({}), TypeError);
  assert.throws(() => action.Start({}), TypeError);
});

test("ChildEffect discards an older load and releases its cache without removing a retained child", async t =>
{
  const pending = [], events = [], owner = new EveChildContainer();
  t.mock.method(blue.resMan, "LoadObject", () => new Promise(resolve => pending.push(resolve)));
  const action = new Tr2ActionChildEffect(), controller = { GetOwner: () => owner };
  action.path = "res:/child.red";
  action.childName = "spark";
  action.Start(controller);
  action.Start(controller);
  const first = new EveChildContainer(), second = new EveChildContainer();
  first.StartControllers = () => events.push("stale");
  second.StartControllers = () => events.push("start");
  pending[0](first);
  pending[1](second);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual([ ...owner.objects ], [second]);
  assert.deepEqual(events, ["start"]);
  assert.equal(action._child, second);
  action.removeOnStop = false;
  action.Stop(controller);
  assert.equal(action._child, null);
  assert.deepEqual([ ...owner.objects ], [second]);
  action.removeOnStop = true;
  action.Stop(controller);
  assert.deepEqual([ ...owner.objects ], [second]);
});
