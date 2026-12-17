import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
import assert from "node:assert/strict";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import test from "node:test";
import { BlueList } from "../../npm/dist/blue/exposure/BlueList.js";
import { be, meta, type } from "../../npm/dist/blue/exposure/index.js";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { IListNotify } from "../../npm/dist/blue/exposure/interfaces/IListNotify.js";
import { INotify } from "../../npm/dist/blue/exposure/interfaces/INotify.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { classRows } from "../support/classRows.js";
import { Tr2Controller } from "../../npm/dist/trinity/controllers/Tr2Controller.js";
import { ITr2ActionController } from "../../npm/dist/trinity/controllers/ITr2Controller/ITr2ActionController.js";
import { ITr2Controller } from "../../npm/dist/trinity/controllers/ITr2Controller/ITr2Controller.js";
import { EveThrottleable } from "../../npm/dist/trinity/eve/EveThrottleable.js";
import { listHolders } from "../support/listMembers.js";

const boundList = listHolders({ IRoot, BlueList, ClassInfo, meta, type, be });
const { memberRows, propertyRows } = classRows(ClassInfo);

test("controller callbackCount is a live READ uint64 property before construction", () =>
{
    const property = propertyRows(Tr2Controller).find(entry => entry.name === "callbackCount");
  assert.ok(property);
  assert.equal(property.key, "callbackCount");
  assert.equal(property.role, "property");
  assert.equal(VarEntry.typeNameOf(property), "uint64");
  assert.equal(((property.editFlags & EDITFLAGS.READ) !== 0), true);
  assert.equal(((property.editFlags & EDITFLAGS.WRITE) !== 0), false);
  assert.equal(((property.editFlags & EDITFLAGS.PERSIST) !== 0), false);
  assert.equal(((property.editFlags & EDITFLAGS.NOTIFY) !== 0), false);
  assert.equal(memberRows(Tr2Controller).some(entry => entry.name === "callbackCount"), false);
});

test("controller callbackCount remains computed, getter-only and numeric", () =>
{
  const controller = new Tr2Controller();
  const descriptor = Object.getOwnPropertyDescriptor(Tr2Controller.prototype, "callbackCount");
  assert.equal(typeof descriptor.get, "function");
  assert.equal(descriptor.set, undefined);
  assert.equal(Object.hasOwn(controller, "callbackCount"), false);
  assert.equal(controller.callbackCount, 0);
  controller.RegisterCallback("first", () => {});
  controller.RegisterCallback("second", () => {});
  assert.equal(controller.callbackCount, 2);
  assert.equal(controller.GetCallbackCount(), 2);
  assert.equal(typeof controller.callbackCount, "number");
  assert.throws(() => { controller.callbackCount = 19; }, TypeError);
  controller.ClearCallbacks();
  assert.equal(controller.callbackCount, 0);
});

test("controller composes the native observer without replacing its own handler", () =>
{
  const controller = new Tr2Controller();
  assert.equal(BeClasses.DynamicCast(controller, IListNotify), controller);
  assert.equal(BeClasses.DynamicCast(controller, ITr2ActionController), controller);
  assert.equal(BeClasses.DynamicCast(controller, EveThrottleable), controller);
  assert.equal(Object.hasOwn(Tr2Controller.prototype, "OnListModified"), true);
  assert.notEqual(controller.OnListModified, IListNotify.prototype.OnListModified);

  // This separate empty list checks observer admission, not controller list migration.
  const list = boundList(ITr2Controller);
  list.SetNotify(controller);
  const info = {};
  list.GetInfo(info);
  assert.equal(info.notify, controller);
  list.SetNotify(null);
});

test("controller exposes its exact supported own table without invented lifecycle interfaces", () =>
{
  const expected = new Set([IRoot, Tr2Controller, ITr2Controller, ITr2ActionController, IListNotify]);
  for (const Interface of exposedInterfaces(EveThrottleable)) expected.add(Interface);
  assert.deepEqual([...exposedInterfaces(Tr2Controller)], [...expected]);
  assert.equal(exposedInterfaces(Tr2Controller).has(IInitialize), false);
  assert.equal(exposedInterfaces(Tr2Controller).has(INotify), false);
});

test("controller exposure follows its explicit EveThrottleable parent table", () =>
{
  // EXPOSURE_CHAINTO( EveThrottleable ) (Tr2Controller_Blue.cpp:65): QueryInterface reads the controller's own table,
  // then its parent's (blueexposure/BlueClasses.cpp:388-400). The parent's table is the one its bag declares.
  const record = ClassInfo.exposeToBlue(Tr2Controller);
  assert.equal(record.parentClassInfo, ClassInfo.exposeToBlue(EveThrottleable));
  const parentTable = [...exposedInterfaces(EveThrottleable)];
  assert.ok(parentTable.includes(EveThrottleable));
  const controller = new Tr2Controller();
  for (const Interface of parentTable)
  {
    assert.equal(exposedInterfaces(Tr2Controller).has(Interface), true, Interface.name);
    assert.equal(BeClasses.DynamicCast(controller, Interface), controller, Interface.name);
  }
});

test("controller declarations retain independent owned typed lists", () =>
{
  const first = new Tr2Controller(), second = new Tr2Controller();
  for (const name of ["stateMachines", "variables", "eventHandlers"])
  {
    assert.equal(Object.getPrototypeOf(first[name]), BlueList.prototype);
    const info = {};
    first[name].GetInfo(info);
    assert.equal(info.notify, first);
    assert.notEqual(first[name], second[name]);
    const member = memberRows(Tr2Controller).find(entry => entry.name === name);
    assert.equal(VarEntry.typeNameOf(member), "list");
    assert.equal(((member.editFlags & EDITFLAGS.READ) !== 0), true);
    assert.equal(((member.editFlags & EDITFLAGS.PERSIST) !== 0), true);
  }
});
