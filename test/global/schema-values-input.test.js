import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

import { type, meta, be } from "../../src/global/blueexposure/index.js";
import { getRegisteredClassName } from "../../src/global/blueexposure/className.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { blue } from "../../src/blue/index.js";

// The top-level values rule: from/set exist for
// hydration and dehydration, so what arrives at the top is a plain values
// object. A live object there used to be read as a bag, building a new object
// that aliased the original's children. null still means "no values".

class ValuesInputChild
{
  value = 0;
}
meta.decorateField(ValuesInputChild, "value", type.float32);
meta.define(ValuesInputChild, { name: "ValuesInputChild", members: [
    [ be.ATTR, "value", 19 ]
  ] });

class ValuesInputParent
{
  label = "";
  child = null;
}
meta.decorateField(ValuesInputParent, "label", type.string);
meta.decorateField(ValuesInputParent, "child", type.rootRef("ValuesInputChild"));
meta.define(ValuesInputParent, { name: "ValuesInputParent", members: [
    [ be.ATTR, "label", 19 ],
    [ be.ATTR, "child", 19 ]
  ] });

const NOT_VALUES = [
  [ "a live instance", () => blue.classes.graph.ClassFrom(ValuesInputParent, { label: "x" }) ],
  [ "an array", () => [ { label: "x" } ] ],
  [ "a string", () => "label" ]
];

test("a plain values object is accepted at every top-level entry point", () =>
{
  const model = blue.classes.graph.ClassFrom(ValuesInputParent, { label: "a", child: { value: 2 } });
  assert.equal(model.label, "a");
  assert.equal(model.child.value, 2);

  assert.equal(blue.classes.graph.SetValues(model, { label: "b" }), true);
  assert.equal(blue.classes.graph.SetValues(model, { label: "c" }), true);
  assert.equal(blue.classes.graph.ClassFrom(ValuesInputParent, { _type: "ValuesInputParent", label: "d" }).label, "d");
});

test("a plain values object from another realm is still values", () =>
{
  // Graphene's panels build the bag in the editor window and hand it to the
  // runtime in its renderer iframe.
  const model = blue.classes.graph.ClassFrom(ValuesInputParent, { label: "a" });
  const foreign = runInNewContext("({ label: \"from another realm\" })");

  assert.notEqual(Object.getPrototypeOf(foreign), Object.prototype);
  assert.equal(blue.classes.graph.SetValues(model, foreign), true);
  assert.equal(model.label, "from another realm");
  assert.equal(blue.classes.graph.ClassFrom(ValuesInputParent, runInNewContext("({ label: \"built\" })")).label, "built");
  // A null-prototype data dictionary (a Black/Red payload) is a plain values bag.
  assert.equal(blue.classes.graph.SetValues(model, Object.assign(Object.create(null), { label: "no prototype" })), true);
  assert.equal(blue.classes.graph.ClassFrom(ValuesInputParent, Object.assign(Object.create(null), { label: "bare" })).label, "bare");
  assert.throws(() => blue.classes.graph.SetValues(model, runInNewContext("new (class Live { label = \"x\"; })()")),
    { name: "TypeError", message: /values must be a plain object/ });
});

for (const [ description, make ] of NOT_VALUES)
{
  test(`${description} is refused at the top level`, () =>
  {
    const target = blue.classes.graph.ClassFrom(ValuesInputParent, { label: "target" });

    assert.throws(() => blue.classes.graph.ClassFrom(ValuesInputParent, make()), { name: "TypeError", message: /ClassFrom: values must be a plain object/ });
    assert.throws(() => blue.classes.graph.SetValues(target, make()), { name: "TypeError", message: /SetValues: values must be a plain object/ });
    assert.equal(target.label, "target", "a refused call changes nothing");
  });
}

test("from(X) on a live model is refused instead of half-aliasing its graph", () =>
{
  const X = blue.classes.graph.ClassFrom(ValuesInputParent, { label: "x", child: { value: 7 } });
  assert.throws(() => blue.classes.graph.ClassFrom(X.constructor, X), /ClassFrom: values must be a plain object/);
});

test("null still means no values", () =>
{
  const model = CjsGraph.from(getRegisteredClassName(ValuesInputParent), { label: "kept" });

  assert.equal(CjsGraph.set(model, null), false);
  assert.equal(model.label, "kept");

  assert.equal(CjsGraph.from(getRegisteredClassName(ValuesInputParent), null).label, "", "a default instance");
  assert.equal(CjsGraph.from("ValuesInputParent", null).label, "");
});

test("set takes a live source's values or plain ones, and keeps the target", () =>
{
  const source = blue.classes.graph.ClassFrom(ValuesInputParent, { label: "from-live" });
  const target = blue.classes.graph.ClassFrom(ValuesInputParent, { label: "before" });

  assert.equal(blue.classes.graph.SetValues(target, blue.classes.graph.GetValues(source)), true);
  assert.equal(target.label, "from-live");
  assert.notEqual(target, source, "a value copy into the existing target");

  blue.classes.graph.SetValues(target, { label: "from-plain" });
  assert.equal(target.label, "from-plain");
});

test("a live object met below the root is copied, not referenced", () =>
{
  // Values copy what they meet; shared topology is kept by the id map (_id, then { _ref }), not by live references.
  const child = blue.classes.graph.ClassFrom(ValuesInputChild, { value: 3 });
  const parent = blue.classes.graph.ClassFrom(ValuesInputParent, { child });
  assert.notEqual(parent.child, child);
  assert.equal(parent.child.value, 3);
});
