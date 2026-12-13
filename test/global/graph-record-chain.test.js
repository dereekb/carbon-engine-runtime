import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import { meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
import { blue } from "../../npm/dist/blue/index.js";
import { CjsBlueTraversalPlan } from "../../npm/dist/blue/services/CjsBlueTraversalPlan.js";

const ALL = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

for (const late of [ false ])
{
  test("explicit record chains admit a table-less parent registered before its child", () =>
  {
    class Base {}
    class Child extends Base {}
    class Root { items = []; }
    const baseName = `RecordChainBase${late}`, childName = `RecordChainChild${late}`;
    meta.define(baseName)(Base);
    meta.define({ name: childName, chainTo: Base })(Child);
    meta.decorateField(Root, "items", type.object.embed.array(Base));
    meta.define({
      name: `RecordChainRoot${late}`,
      members: [
        [ meta.ATTR, "items", meta.READWRITE | meta.PERSIST ]
      ]
    })(Root);
    const childInfo = ClassInfo.exposeToBlue(Child);
    const match = info => info === childInfo;
    const baseInfo = ClassInfo.exposeToBlue(Base);
    assert.equal(ClassInfo.exposeToBlue(Child), childInfo);
    assert.deepEqual([...baseInfo.compiled.interfaces], []);
    assert.equal(childInfo.compiled.interfaces.has(baseName), false);
    assert.equal(childInfo.parentClassInfo, baseInfo);
    const root = new Root();
    root.items.push(new Child());
    assert.equal(blue.traversal.Traverse(root, () => {}), 2);
    assert.deepEqual(Select(root, match), root.items);
    assert.deepEqual(Full(root, match), root.items);
    const read = blue.classes.graph.ClassFrom(Root, { items: [ { _type: childName } ] });
    assert.equal(Object.getPrototypeOf(read.items[0]), Child.prototype);
    assert.equal(new BlueClasses().QueryThisInterface(root.items[0], Base, Child, BlueClasses.BLUEQIOPT.BEQI_SILENT), null);
    assert.equal(childInfo.compiled.interfaces.has(baseName), false, "record admission does not publish a QI fact");
  });
}

test("native ancestry alone remains inadmissible even when the declared record has no self IID", () =>
{
  class Base {}
  class Native extends Base {}
  class Root { child = null; }
  meta.define({ name: "RecordChainNativeBase" })(Base);
  meta.define({ name: "RecordChainNativeOnly" })(Native);
  meta.decorateField(Root, "child", type.object.ref("RecordChainNativeBase"));
  meta.define({
    name: "RecordChainNativeRoot",
    members: [
      [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
  const root = new Root();
  root.child = new Native();
  assert.equal(BeClasses.DynamicCast(root.child, Base), root.child);
  assert.throws(() => blue.traversal.Traverse(root, () => {}), /not assignable/);
  const match = info => info.ctor === Native;
  // The plan walk prunes no branch, so it meets the member that refuses its object as the full walk does.
  assert.throws(() => Select(root, match), /not assignable/);
  assert.throws(() => Full(root, match), /not assignable/);
});

/** The objects a plan matches, through a plan walk. */
function Select(root, match)
{
  const found = [];
  blue.traversal.Walk(root, new CjsBlueTraversalPlan({ mask: ALL, match, visit: object => { found.push(object); } }));
  return found;
}

/** The objects a plan matches, by a full traverse over every row: what the plan walk must equal. */
function Full(root, match)
{
  const found = [];
  blue.traversal.Traverse(root, object => { if (match(ClassInfo.exposeToBlue(object.constructor))) found.push(object); });
  return found;
}
