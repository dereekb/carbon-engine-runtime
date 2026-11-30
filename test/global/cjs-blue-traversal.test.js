import assert from "node:assert/strict";
import test from "node:test";
import { be, meta, type } from "../../src/global/blueexposure/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { ResourceHandlerMode } from "../../src/global/consts/resourceHandlerMode.js";
import { BlueOS } from "../../src/blue/services/BlueOS.js";
import { CjsBlueTraversal } from "../../src/blue/services/CjsBlueTraversal.js";
import { CjsBlueTraversalPlan } from "../../src/blue/services/CjsBlueTraversalPlan.js";

const ALL = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

/** A record that can hold a resource: its class has KeepAlive. */
class TravRecord
{
  value = 0;
  KeepAlive() { TravRecord.renewed.push(this); }
  static renewed = [];
}
meta.decorateField(TravRecord, "value", meta.struct.INT32_1(0));
meta.struct.define({ size: 4 })(TravRecord);
meta.define({ name: "CjsTravRecord" })(TravRecord);

/** A record that cannot: no KeepAlive and no object. */
class TravPlainRecord
{
  value = 0;
}
meta.decorateField(TravPlainRecord, "value", meta.struct.INT32_1(0));
meta.struct.define({ size: 4 })(TravPlainRecord);
meta.define({ name: "CjsTravPlainRecord" })(TravPlainRecord);

/** A resource. */
class TravResource
{
  static resourceHandlerMode = ResourceHandlerMode.RESOURCE;
  KeepAlive() { TravResource.renewed.push(this); }
  static renewed = [];
}
meta.define({ name: "CjsTravResource" })(TravResource);

class TravNode
{
  child = null;
  embedded = null;
  items = [];
  weak = null;
  refWeak = null;
  records = [];
  plainRecords = [];
  resource = null;
  ours = null;
  constructor(name = "") { this.name = name; }
}
meta.decorateField(TravNode, "child", type.object.ref("CjsTravNode"));
meta.decorateField(TravNode, "embedded", type.object.embed("CjsTravNode"));
meta.decorateField(TravNode, "items", type.list("CjsTravNode"));
meta.decorateField(TravNode, "weak", type.object.weak("CjsTravNode"));
meta.decorateField(TravNode, "refWeak", type.object.ref.weak("CjsTravNode"));
meta.decorateField(TravNode, "records", type.structList("CjsTravRecord"));
meta.decorateField(TravNode, "plainRecords", type.structList("CjsTravPlainRecord"));
meta.decorateField(TravNode, "resource", type.object.ref("CjsTravResource"));
// Typed with no row: a CJS row.
meta.decorateField(TravNode, "ours", type.object.ref("CjsTravNode"));
meta.define(TravNode, {
  name: "CjsTravNode",
  members: [
    [ be.ATTR, "child", 3 ],
    [ be.ATTR, "embedded", 3 ],
    [ be.ATTR, "items", 3 ],
    [ be.ATTR, "weak", 3 ],
    [ be.ATTR, "refWeak", 3 ],
    [ be.ATTR, "records", 3 ],
    [ be.ATTR, "plainRecords", 3 ],
    [ be.ATTR, "resource", 3 ]
  ]
});

/** An unexposed subclass: its instances answer with TravNode's record. */
class TravSubNode extends TravNode {}

/**
 * A tree of `count` nodes, each holding the next through a list and every seventh node again through `child`, with a
 * cycle back to the root.
 */
function Chain(count)
{
  const nodes = [];
  for (let i = 0; i < count; i++) nodes.push(new TravNode("n" + i));
  for (let i = 0; i + 1 < count; i++)
  {
    nodes[i].items.push(nodes[i + 1]);
    if (i % 7 === 0) nodes[i].child = nodes[Math.min(count - 1, i + 3)];
  }
  nodes[count - 1].child = nodes[0];
  return nodes;
}

test("ClassInfo: an index per record, on the prototype, and the object rows by mask", () =>
{
  const info = ClassInfo.exposeToBlue(TravNode);
  assert.ok(info.index >= 0);
  assert.equal(TravNode[ClassInfo.indexKey], info.index);
  assert.equal(TravSubNode[ClassInfo.indexKey], info.index, "an unexposed subclass answers with its nearest record");
  assert.notEqual(ClassInfo.exposeToBlue(TravRecord).index, info.index);

  const blue = info.GetAllObjectMembers();
  assert.deepEqual(blue.objects.map(row => row.key), [ "child", "embedded", "weak", "refWeak", "resource" ]);
  assert.deepEqual(blue.lists.map(row => row.key), [ "items", "records", "plainRecords" ]);
  const all = info.GetAllObjectMembers(ALL);
  assert.deepEqual(all.objects.map(row => row.key), [ "child", "embedded", "weak", "refWeak", "resource", "ours" ]);
});

test("a resumable walk across many budget slices reaches every object exactly once", () =>
{
  const nodes = Chain(500);
  const reached = new Map();
  const plan = new CjsBlueTraversalPlan({
    mask: ALL,
    resumable: true,
    match: () => true,
    visit: object => { reached.set(object, (reached.get(object) ?? 0) + 1); }
  });

  // A fake clock: each read advances a millisecond, so a budget of 10 lets about ten objects through per slice.
  const monotonic = BlueOS.monotonic;
  let now = 0;
  BlueOS.monotonic = () => now++;
  try
  {
    const walk = new CjsBlueTraversal().CreateWalk();
    walk.Start(nodes[0], plan);
    let slices = 1;
    while (!walk.Run(10)) slices++;
    assert.ok(slices > 20, `took ${slices} slices`);
    assert.equal(walk.count, nodes.length);
    assert.equal(walk._seen.size, 0, "an ended walk holds nothing");
    assert.equal(walk._stack.length, 0);
  }
  finally
  {
    BlueOS.monotonic = monotonic;
  }
  assert.equal(reached.size, nodes.length);
  for (const count of reached.values()) assert.equal(count, 1);
});

test("a walk that is not resumable runs whole whatever its budget", () =>
{
  const nodes = Chain(200);
  const plan = new CjsBlueTraversalPlan({ mask: ALL, match: () => true, visit: () => {} });
  const monotonic = BlueOS.monotonic;
  let now = 0;
  BlueOS.monotonic = () => now++;
  try
  {
    const walk = new CjsBlueTraversal().CreateWalk();
    walk.Start(nodes[0], plan);
    assert.equal(walk.Run(1), true);
    assert.equal(walk.count, nodes.length);
  }
  finally
  {
    BlueOS.monotonic = monotonic;
  }
});

test("members a decorator marks not owned are not followed", () =>
{
  const traversal = new CjsBlueTraversal();
  const root = new TravNode("root");
  root.weak = new TravNode("weak");
  root.refWeak = new TravNode("refWeak");
  root.embedded = new TravSubNode("embedded");
  root.embedded.weak = root;
  const names = [];
  assert.equal(traversal.Traverse(root, object => { names.push(object.name); }, { mask: ALL }), 2);
  assert.deepEqual(names, [ "root", "embedded" ]);
});

test("Traverse reads Carbon's rows by default, ours on request, and false skips the children", () =>
{
  const traversal = new CjsBlueTraversal();
  const root = new TravNode("root");
  root.ours = new TravNode("ours");
  root.child = new TravNode("child");
  root.child.child = new TravNode("grandchild");
  const visited = [];
  const visit = (object, parent, row, index) =>
  {
    visited.push([ object.name, parent?.name ?? null, row?.name ?? null, index ]);
    return object.name !== "child";
  };

  assert.equal(traversal.Traverse(root, visit), 2);
  assert.deepEqual(visited, [ [ "root", null, null, -1 ], [ "child", "root", "child", -1 ] ]);

  visited.length = 0;
  assert.equal(traversal.Traverse(root, visit, { mask: ALL }), 3);
  assert.deepEqual(visited.map(entry => entry[0]).sort(), [ "child", "ours", "root" ]);
});

test("keep-alive reaches records that can hold a resource, once each, and leaves the others unread", () =>
{
  const traversal = new CjsBlueTraversal();
  const root = new TravNode("root");
  root.child = new TravNode("child");
  root.items.push(root.child, new TravNode("item"));
  root.records.push(new TravRecord(), new TravRecord());
  root.child.resource = new TravResource();
  root.items[1].resource = root.child.resource;
  root.plainRecords.push(new TravPlainRecord());
  // A struct list of records that cannot hold a resource is not entered, even when it holds something else.
  root.plainRecords.push(new TravResource());

  TravRecord.renewed.length = 0;
  TravResource.renewed.length = 0;
  assert.equal(traversal.KeepGraphAlive(root), 6);
  assert.deepEqual(TravRecord.renewed, root.records.slice());
  assert.deepEqual(TravResource.renewed, [ root.child.resource ]);

  assert.equal(traversal.keepAlivePlan.resumable, true);
});

test("GetResources collects each resource once; the claims plan visits everything and runs whole", () =>
{
  const traversal = new CjsBlueTraversal();
  const root = new TravNode("root");
  const a = new TravResource(), b = new TravResource();
  root.resource = a;
  root.child = new TravNode("child");
  root.child.resource = b;
  root.items.push(new TravNode("item"));
  root.items[0].resource = a;
  const out = [ "stale" ];
  assert.equal(traversal.GetResources(root, out), out);
  assert.deepEqual(new Set(out), new Set([ a, b ]));
  assert.equal(out.length, 2);

  const claimed = [];
  const claims = traversal.CreateClaimsPlan(object => { claimed.push(object); });
  assert.equal(claims.resumable, false);
  assert.equal(traversal.Walk(root, claims), 5);
  assert.equal(new Set(claimed).size, 5);
});

test("a merged walk serves each plan, visits each object once, and is resumable only if all its plans are", () =>
{
  const traversal = new CjsBlueTraversal();
  const claimed = [];
  const claims = traversal.CreateClaimsPlan(object => { claimed.push(object); });
  const merged = CjsBlueTraversalPlan.merge([ traversal.keepAlivePlan, claims ]);
  assert.equal(merged.resumable, false);
  assert.equal(CjsBlueTraversalPlan.merge([ traversal.keepAlivePlan, traversal.keepAlivePlan ]).resumable, true);
  assert.equal(merged.mask, ALL);

  const root = new TravNode("root");
  root.records.push(new TravRecord());
  root.child = new TravNode("child");
  root.child.resource = new TravResource();
  TravRecord.renewed.length = 0;
  TravResource.renewed.length = 0;
  assert.equal(traversal.Walk(root, merged), 4);
  assert.deepEqual(TravRecord.renewed, [ root.records[0] ]);
  assert.deepEqual(TravResource.renewed, [ root.child.resource ]);
  assert.equal(claimed.length, 4);
  assert.equal(new Set(claimed).size, 4);
});

test("a walk whose visit throws lets go of everything it holds", () =>
{
  const traversal = new CjsBlueTraversal();
  const nodes = Chain(20);
  assert.throws(() => traversal.Traverse(nodes[0], object => { if (object === nodes[10]) throw new Error("stop"); }, { mask: ALL }), /stop/);
  const walk = traversal._walks[0];
  assert.equal(walk._seen.size, 0);
  assert.equal(walk._stack.length, 0);
  assert.equal(traversal._depth, 0);
  // Nested whole walks use a walk each.
  let inner = 0;
  traversal.Traverse(nodes[0], object => { if (object === nodes[5]) inner = traversal.Traverse(nodes[15], () => {}, { mask: ALL }); }, { mask: ALL });
  assert.equal(inner, 20);
});

test("a new definition drops the compiled parts", () =>
{
  const traversal = new CjsBlueTraversal();
  const root = new TravNode("root");
  traversal.Traverse(root, () => {});
  const plan = traversal._plans[ClassInfo.RowMask.BLUE];
  assert.ok(plan._parts[ClassInfo.exposeToBlue(TravNode).index]);
  class Later {}
  meta.define({ name: "CjsTravLater" })(Later);
  traversal.Traverse(root, () => {});
  assert.equal(plan._revision, ClassInfo._revision);
});
