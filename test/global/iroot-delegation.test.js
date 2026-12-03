import assert from "node:assert/strict";
import test from "node:test";
import { BlueList, IList } from "../../src/blue/index.js";
import { BlueStructureList } from "../../src/blue/exposure/BlueStructureList.js";
import { IBlueStructureList } from "../../src/blue/exposure/IBlueStructureList.js";
import { IBlueObjectBuilder } from "../../src/blue/interfaces/IBlueObjectBuilder.js";
import { BlackReader } from "../../src/blue/formats/black/BlackReader.js";
import { YamlReader } from "../../src/blue/formats/yaml/YamlReader.js";

for (const [Type, Base] of [
  [BlueList, IList],
  [BlueStructureList, IBlueStructureList],
  [BlackReader, IBlueObjectBuilder],
  [YamlReader, IBlueObjectBuilder]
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
