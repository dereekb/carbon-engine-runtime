import assert from "node:assert/strict";
import test from "node:test";
import { GraphUpdater } from "../../src/blue/exposure/GraphUpdater.js";
import { IRoot } from "../../src/blue/exposure/IRoot.js";
import { BlueList } from "../../src/blue/exposure/BlueList.js";
import { IList } from "../../src/blue/exposure/IList.js";
import { ICopierCustomAssignment } from "../../src/blue/exposure/ICopierCustomAssignment.js";
import { type, meta, be } from "../../src/global/blueexposure/index.js";

class Node extends IRoot
{
  value = 0;
  children = new NodeList();
}
meta.decorateField(Node, "value", type.int32);
meta.decorateField(Node, "children", type.list("UpdaterRegressionNode"));
be.define({ name: "UpdaterRegressionNode", members: [
  [be.ATTR, "value", be.PERSIST],
  [be.ATTR, "children", be.PERSIST]
] })(Node);

class NodeList extends BlueList
{
  constructor() { super(Node, { className: "UpdaterRegressionNode" }); }
}
meta.define(NodeList, { name: "UpdaterRegressionNodeList", interfaces: [IList, ICopierCustomAssignment] });

test("reordering a shared list resolves an alias before its nested definition", () =>
{
  const updater = new GraphUpdater(), root = new Node(), a = new Node(), b = new Node();
  a.value = 1;
  b.value = 2;
  a.children.Append(b);
  root.children.Append(a);
  root.children.Append(b);
  const values = updater.GetValues(root);
  assert.deepEqual(values.children[1], { _ref: 0 });
  values.children.reverse();
  assert.ok(updater.Update(root, values));
  assert.deepEqual(Array.from(root.children), [b, a]);
  assert.equal(a.children[0], b);
  assert.equal(updater.Update(root, values), false);
});

test("forward aliases create one object and unresolved aliases do not silently release pointers", () =>
{
  const updater = new GraphUpdater();
  const values = { _type: "UpdaterRegressionNode", children: [
    { _ref: 1 }, { _type: "UpdaterRegressionNode", _id: 1, value: 7 }
  ] };
  const made = updater.FromValues(values);
  assert.equal(made.children.length, 2);
  assert.equal(made.children[0], made.children[1]);
  assert.equal(made.children[0].value, 7);
  assert.throws(() => updater.FromValues({ _ref: 1 }), /no definition/);
  assert.equal(updater.FromValues(values).children[0].value, 7, "a later call has its own definitions");
  const clone = updater.CloneTo(made);
  assert.equal(clone.children[0], clone.children[1]);
  assert.notEqual(clone.children[0], made.children[0]);
});

test("recursive custom list assignment keeps one copy of each source until the outer CopyTo completes", () =>
{
  const updater = new GraphUpdater(), source = new NodeList(), dest = new NodeList(), item = new Node();
  item.value = 9;
  source.Append(item);
  source.Append(item);
  assert.equal(updater.CopyTo(source, dest), dest);
  assert.equal(dest.length, 2);
  assert.equal(dest[0], dest[1]);
  assert.notEqual(dest[0], item);
  assert.equal(dest[0].value, 9);
  const first = dest[0];
  assert.equal(updater.CopyTo(source, dest), dest);
  assert.equal(dest[0], dest[1]);
  assert.notEqual(dest[0], first, "a completed outer call releases its memo");
});
