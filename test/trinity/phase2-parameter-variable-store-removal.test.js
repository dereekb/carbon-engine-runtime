import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/global/blueexposure/VarEntry.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { Copier, IInitialize, INotify } from "../../npm/dist/blue/index.js";
import { Tr2VariableStore, TriVariable } from "../../npm/dist/trinity/core/index.js";
import { TriVariableParameter } from "../../npm/dist/trinity/shader/parameter/TriVariableParameter.js";
import { Tr2Effect } from "../../npm/dist/trinity/shader/Tr2Effect.js";
import { TriVariableContentType } from "../../npm/dist/trinity/generated/trinityCore/enums.js";
import "../support/frameLoop.js";
const { memberRows, propertyRows } = classRows(ClassInfo);


test("variable store retains exact native nominal and query contracts", () =>
{
  const variable = new Tr2VariableStore();
  assert.equal(Object.getPrototypeOf(Tr2VariableStore.prototype), ExposureRoot.prototype);
  assert.deepEqual([...exposedInterfaces(Tr2VariableStore)], [ExposureRoot, Tr2VariableStore]);
  assert.equal(BeClasses.DynamicCast(variable, IInitialize), null);
  assert.equal(BeClasses.DynamicCast(variable, INotify), null);
  for (const store of [variable])
  {
    for (const name of ["SetValues", "Traverse"])
      assert.equal(store[name], ExposureRoot.prototype[name], name);
    for (const name of ["UpdateValues", "GetResources", "OnEvent"])
      assert.equal(name in store, false, name);
  }
});

test("variable store exposes native parent property without persisting runtime backing", () =>
{
    assert.deepEqual(memberRows(Tr2VariableStore), []);
  assert.deepEqual(propertyRows(Tr2VariableStore).map(field => field.name), ["parentStore"]);
  assert.equal(((propertyRows(Tr2VariableStore)[0].editFlags & EDITFLAGS.READ) !== 0), true);
  assert.equal(((propertyRows(Tr2VariableStore)[0].editFlags & EDITFLAGS.WRITE) !== 0), true);
  assert.notEqual(((propertyRows(Tr2VariableStore)[0].editFlags & EDITFLAGS.PERSIST) !== 0), true);
  const root = Tr2VariableStore.globalStore(), store = new Tr2VariableStore(), parent = new Tr2VariableStore();
  assert.equal(store.parentStore, root);
  store.parentStore = parent;
  assert.equal(store.GetParentVariableStore(), parent);
  root.parentStore = store;
  assert.equal(root.parentStore, null);
  store.RegisterVariableInternal("local", TriVariableContentType.TRIVARIABLE_INT, 1);
  const copy = new Copier().CopyTo(store);
  assert.equal(copy.parentStore, root);
  assert.deepEqual(copy.GetLocalNames(), []);
  assert.equal(Tr2VariableStore.GlobalStore, undefined);
  assert.equal(Tr2VariableStore.SetGlobalStore, undefined);
});

test("variable reservations preserve identity conflicts lookup and invalidation", () =>
{
  const parent = new Tr2VariableStore(), store = new Tr2VariableStore();
  parent.parentStore = null; store.parentStore = parent;
  const inherited = parent.RegisterVariableInternal("shared", TriVariableContentType.TRIVARIABLE_FLOAT, 2.5);
  assert.equal(store.FindVariable("shared"), inherited);
  const reserved = store.GetLocalVariable("shared");
  assert.equal(store.FindVariable("shared"), reserved);
  assert.equal(store.RegisterVariableInternal("shared", TriVariableContentType.TRIVARIABLE_FLOAT2, [1, 2]), reserved);
  assert.equal(store.RegisterVariableInternal("shared", TriVariableContentType.TRIVARIABLE_INT, 3), null);
  assert.deepEqual(Array.from(reserved.GetValue()), [1, 2]);
  assert.equal(store.UnregisterLocalVariable("shared"), true);
  assert.equal(reserved.GetType(), TriVariable.ContentType.TRIVARIABLE_INVALID);
  assert.equal(store.FindVariable("shared"), inherited);
  store.UnregisterVariable("shared");
  assert.equal(inherited.GetType(), TriVariable.ContentType.TRIVARIABLE_INVALID);
  assert.equal(parent.FindVariable("shared"), null);
});

test("real variable parameter and effect retain selected store lookup and value identity", () =>
{
  const store = new Tr2VariableStore(), variable = store.RegisterVariableInternal("speed", TriVariableContentType.TRIVARIABLE_FLOAT, 1.5);
  const parameter = new TriVariableParameter();
  parameter.variableName = "speed";
  assert.equal(parameter.Initialize(store), true);
  assert.equal(parameter.variable, variable);
  const output = new Float32Array(1);
  parameter.CopyValueToEffect(0, output, 4, null);
  assert.equal(output[0], 1.5);
  assert.equal(store.RegisterVariableInternal("speed", TriVariableContentType.TRIVARIABLE_FLOAT, 2.5), variable);
  parameter.CopyValueToEffect(0, output, 4, null);
  assert.equal(output[0], 2.5);
  const effect = new Tr2Effect();
  assert.equal(effect.GetVariableStore(), Tr2VariableStore.globalStore());
  effect.variableStore = store;
  assert.equal(effect.GetVariableStore(), store);
  effect.Destruct();
});
