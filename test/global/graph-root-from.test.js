import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot, IInitialize, ClassInfo } from "../../src/blue/index.js";
import { meta, be, type } from "../../src/global/blueexposure/index.js";

class FromRoot extends IRoot
{
  value = 2;
  initialized = 0;

  Initialize()
  {
    this.initialized++;
  }
}
meta.decorateField(FromRoot, "value", type.float32);
be.define({
  name: "GraphFromRoot",
  inherit: [ IRoot ],
  chainTo: IRoot,
  interfaces: [ IInitialize ],
  members: [ [ be.ATTR, "value", be.READWRITE | be.PERSIST ] ]
})(FromRoot);

class FromChild extends FromRoot {}
be.define({ name: "GraphFromChild", inherit: [ FromRoot ], chainTo: FromRoot })(FromChild);

test("inherited from uses the concrete class and initializes through the graph service", () =>
{
  const values = { value: 7 };
  const object = FromChild.from(values);
  assert.equal(object.constructor, FromChild);
  assert.equal(object.value, 7);
  assert.equal(object.initialized, 1);
  assert.deepEqual(values, { value: 7 });
  assert.equal(FromChild.from({}).value, 2);
  assert.equal(FromChild.from({}, { skipInitialize: true }).initialized, 0);
});

test("from forwards the JSON target to the shared values service", () =>
{
  const values = JSON.parse(JSON.stringify(blue.classes.graph.GetValues(
    Object.assign(new FromChild(), { value: Infinity }), { target: "json" }
  )));
  const object = FromChild.from(values, { target: "json" });
  assert.equal(object.constructor, FromChild);
  assert.equal(object.value, Infinity);
  assert.equal(object.initialized, 1);
});

test("from preserves service target and exact-class refusals", () =>
{
  for (const target of [ "red", "black", "unknown" ])
  {
    assert.throws(() => FromChild.from({}, { target }), /ClassFrom: no .* target/);
  }
  assert.throws(() => FromRoot.from({ _type: "GraphFromChild" }), /ClassFrom: values of GraphFromChild cannot make a GraphFromRoot/);
  assert.equal(FromChild.from({ _type: "GraphFromChild" }).constructor, FromChild);
});

test("from uses the registry's existing graph instance and passes options unchanged", () =>
{
  const graph = blue.classes.graph;
  const original = graph.ClassFrom;
  const values = { value: 3 };
  const options = { mask: ClassInfo.RowMask.BLUE, skipInitialize: true };
  const result = {};
  let calls = 0;
  graph.ClassFrom = function(clazz, input, passedOptions)
  {
    calls++;
    assert.equal(this, graph);
    assert.equal(clazz, FromChild);
    assert.equal(input, values);
    assert.equal(passedOptions, options);
    return result;
  };
  try
  {
    assert.equal(FromChild.from(values, options), result);
    assert.equal(calls, 1);
  }
  finally
  {
    graph.ClassFrom = original;
  }
});
