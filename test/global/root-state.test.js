import assert from "node:assert/strict";
import test from "node:test";
import { IRoot, BlueList } from "../../src/blue/index.js";
import { meta } from "../../src/global/blueexposure/index.js";
import { BlueStructureList } from "../../src/blue/exposure/BlueStructureList.js";
import { BlackReader } from "../../src/blue/formats/black/BlackReader.js";
import { YamlReader } from "../../src/blue/formats/yaml/YamlReader.js";
import { CjsBlueDesMan } from "../../src/blue/exposure/CjsBlueDesMan.js";
import { CjsGraph, CjsGraphState } from "../../src/global/graph/index.js";

class StateRecord { value = 0; }
meta.decorateField(StateRecord, "value", meta.struct.INT32_1(0));
meta.struct.define({ size: 4 })(StateRecord);
meta.define({ name: "RootStateRecord" })(StateRecord);

class StateRoot extends IRoot {}
meta.define({ name: "RootStateRoot" })(StateRoot);

for (const [name, create] of [
  ["IRoot", () => new StateRoot()],
  ["BlueList", () => new BlueList(IRoot)],
  ["BlueStructureList", () => new BlueStructureList(StateRecord)],
  ["BlackReader", () => new BlackReader()],
  ["YamlReader", () => new YamlReader()]
])
{
  test(`${name} declares lazy state and reads pending/ended independently of the legacy graph`, t =>
  {
    const object = create();
    assert.equal(Object.hasOwn(object, "__cjs"), true);
    assert.equal(object.__cjs, null);
    t.mock.method(CjsGraph, "isDestructed", () => { throw new Error("legacy state query"); });
    assert.equal(object.IsDestructed(), false);
    assert.equal(object.IsPendingDestruct(), false);
    assert.equal(object.__cjs, null, "queries do not allocate state");

    const id = object.GetGuid(), state = object.__cjs;
    assert.ok(id > 0);
    for (const [value, pending, ended] of [
      [CjsGraphState.State.ACTIVE, false, false],
      [CjsGraphState.State.PENDING, true, false],
      [CjsGraphState.State.INDESTRUCTIBLE, false, false],
      [CjsGraphState.State.DESTRUCTED, false, true]
    ])
    {
      state.state = value;
      assert.equal(object.IsPendingDestruct(), pending);
      assert.equal(object.IsDestructed(), ended);
      assert.equal(object.__cjs, state);
      assert.equal(object.GetGuid(), id);
    }
  });
}

test("root state queries observe the manager's pending, claim and ending transitions", () =>
{
  const manager = new CjsBlueDesMan(), parent = new StateRoot(), child = new StateRoot();
  manager.Destruct(parent, child);
  assert.equal(child.IsPendingDestruct(), true);
  assert.equal(child.IsDestructed(), false);
  const state = child.__cjs;
  manager.Claim(child);
  assert.equal(child.IsPendingDestruct(), false);
  manager.Destruct(parent, child);
  manager.BeginClaimsWalk();
  manager.EndClaimsWalk();
  manager.ProcessPendingDeletes();
  assert.equal(child.__cjs, state);
  assert.equal(child.IsPendingDestruct(), false);
  assert.equal(child.IsDestructed(), true);
});
