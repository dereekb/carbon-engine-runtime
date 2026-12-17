import assert from "node:assert/strict";
import test from "node:test";
import { BlueList, IList } from "../../npm/dist/blue/index.js";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";
import { IBlueStructureList } from "../../npm/dist/blue/exposure/interfaces/IBlueStructureList.js";

for (const [Type, Base] of [
  [BlueList, IList],
  [BlueStructureList, IBlueStructureList]
])
{
  test(`${Type.name} explicitly delegates the inherited graph doors through its native interface`, t =>
  {
    const receiver = Object.create(Type.prototype);
    const values = { value: 17 }, options = { marker: true }, result = {};
    const visit = () => false;
    for (const [name, args] of [
      ["GetValues", [options]],
      ["SetValues", [values, options]],
      ["Traverse", [visit, options]],
      ["IsPendingDestruct", []]
    ])
    {
      assert.equal(Object.hasOwn(Type.prototype, name), true, name);
      const delegate = t.mock.method(Base.prototype, name, function (...actual)
      {
        assert.equal(this, receiver);
        assert.deepEqual(actual, args);
        return result;
      });
      assert.equal(Type.prototype[name].call(receiver, ...args), result);
      assert.equal(delegate.mock.callCount(), 1);
      delegate.mock.restore();
    }
    assert.equal("CommitValues" in receiver, false);
  });
}
