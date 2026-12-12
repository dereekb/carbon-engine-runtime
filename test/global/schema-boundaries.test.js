import assert from "node:assert/strict";
import test from "node:test";
import { BlueList } from "../../npm/dist/blue/exposure/BlueList.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { meta, type, be } from "../../npm/dist/global/blueexposure/index.js";
import { bindListMember } from "../support/listMembers.js";

const ALL = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;
let sequence = 0;
const unique = name => `Boundary${name}${++sequence}`;
const rows = Class => ClassInfo.exposeToBlue(Class).GetAllObjectMembers(ALL);

test("boundaries marks ref and object BlueList aliases and physical storage without changing types or order", () =>
{
  class Holder extends IRoot { target = null; other = null; items = new BlueList(); hidden = null; constructor() { super(); bindListMember(this.items, Holder, "items"); } }
  for (const key of ["target", "other", "hidden"]) meta.decorateField(Holder, key, type.object.ref("IRoot"));
  meta.decorateField(Holder, "items", type.list("IRoot"));
  be.define({ name: unique("Holder"), boundaries: ["target", "items", "hidden"], members: [
    [be.ATTR, "items", be.PERSIST], [be.ATTR_INDEX, "first", be.PERSIST, 0, "items"],
    [be.ATTR, "alias", be.PERSIST, "target"], [be.ATTR, "target", be.PERSIST], [be.ATTR, "other", be.PERSIST]
  ] })(Holder);
  const info = ClassInfo.exposeToBlue(Holder), entries = rows(Holder);
  const other = entries.find(row => row.key === "other");
  assert.equal(other.boundaries, false);
  for (const entry of entries.filter(row => row.key !== "other")) assert.equal(entry.boundaries, true, entry.name);
  for (const entry of entries.filter(row => row.key === "target"))
  {
    assert.equal(entry.type, other.type);
    assert.equal(entry.variable, other.variable);
    assert.equal(entry.notOwned, undefined);
  }
  const list = entries.find(row => row.name === "items");
  assert.equal(list.collection, "list");
  assert.equal(list.iid, "IList");
  assert.equal(list.item, null);
  assert.deepEqual(info.storageMembers.map(row => row.key), ["target", "other", "hidden", "items"]);
  assert.deepEqual(info.storageMembers.map(row => row.boundaries), [true, false, true, true]);
  assert.equal(info._typedFields.find(row => row.key === "hidden").boundaries, true);
});

test("inherited and remapped boundaries retain their own-level declaration", () =>
{
  class Base extends IRoot { target = null; items = new BlueList(); constructor() { super(); bindListMember(this.items, Base, "items"); } }
  meta.decorateField(Base, "target", type.object.ref("IRoot"));
  meta.decorateField(Base, "items", type.list("IRoot"));
  be.define({ name: unique("Base"), boundaries: ["target", "items"], members: [
    [be.ATTR, "target", be.PERSIST], [be.ATTR, "items", be.PERSIST]
  ] })(Base);
  class Derived extends Base {}
  be.define({ name: unique("Derived"), chainTo: Base })(Derived);
  assert.ok(rows(Derived).every(row => row.boundaries));
  class Remapped extends Base {}
  be.define({ name: unique("Remapped"), chainTo: Base, members: [
    [be.ATTR, "alias", be.PERSIST, "target"], [be.ATTR_INDEX, "first", be.PERSIST, 0, "items"]
  ] })(Remapped);
  assert.equal(rows(Remapped).find(row => row.name === "alias").boundaries, true);
  assert.equal(rows(Remapped).find(row => row.name === "first").boundaries, true);
  class Redeclared extends Base {}
  meta.decorateField(Redeclared, "target", type.object.ref("IRoot"));
  be.define({ name: unique("Redeclared"), chainTo: Base, members: [[be.ATTR, "target", be.PERSIST]] })(Redeclared);
  assert.equal(rows(Redeclared).find(row => row.key === "target").boundaries, false);
  assert.equal(rows(Base).find(row => row.key === "target").boundaries, true);
  class NoOwn extends Base {}
  assert.throws(() => be.define({name: unique("NoOwn"), chainTo: Base, boundaries: ["target"]})(NoOwn), /own object BlueList or ref/);
});

test("boundaries uses JS keys, rejects malformed declarations and leaves no failed registration", () =>
{
  for (const boundaries of [["alias"], ["missing"], ["target", "target"], [4], [""], null, "target"])
  {
    class Invalid extends IRoot { target = null; }
    meta.decorateField(Invalid, "target", type.object.ref("IRoot"));
    assert.throws(() => be.define({name: unique("Invalid"), boundaries, members: [
      [be.ATTR, "alias", be.PERSIST, "target"]
    ]})(Invalid), /boundaries/);
    assert.equal(ClassInfo.getData(Invalid), null);
  }
  class Empty extends IRoot {}
  be.define({name: unique("Empty"), boundaries: []})(Empty);
  assert.deepEqual(ClassInfo.exposeToBlue(Empty).storageMembers, []);
});

test("boundaries rejects non-reference fields without changing existing notOwned behavior", () =>
{
  for (const decorator of [type.float32, type.object.ref.array("IRoot"), type.structList("BoundaryRecord"), type.object.embed("IRoot"), type.object.weak("IRoot"),
    type.object.embed.array("IRoot"), type.object.weak.array("IRoot"), type.float32.array()])
  {
    class Invalid extends IRoot { target = null; }
    meta.decorateField(Invalid, "target", decorator);
    assert.throws(() => be.define({name: unique("InvalidType"), boundaries: ["target"]})(Invalid), /boundaries.*ref/);
    assert.equal(ClassInfo.getData(Invalid), null);
  }
  class Holder extends IRoot { target = null; borrowed = null; }
  for (const key of ["target", "borrowed"]) meta.decorateField(Holder, key, type.object.ref("IRoot"));
  be.define({name: unique("Separate"), boundaries: ["target"], notOwned: ["borrowed"]})(Holder);
  const info = ClassInfo.exposeToBlue(Holder);
  assert.equal(info.storageMembers[0].boundaries, true);
  assert.equal(info.storageMembers[0].notOwned, undefined);
  assert.equal(info.storageMembers[1].boundaries, false);
  assert.equal(info.storageMembers[1].notOwned, true);
});

test("actual scene and effect-child owners flag only their selected BlueList storage", async () =>
{
  const { EveSpaceScene } = await import("../../npm/dist/trinity/eve/scene/EveSpaceScene.js");
  const { EveSpaceObject2 } = await import("../../npm/dist/trinity/eve/spaceObject/EveSpaceObject2.js");
  for (const [Class, key, unflagged] of [
    [EveSpaceScene, "objects", "uiObjects"],
    [EveSpaceObject2, "effectChildren", "children"]
  ])
  {
    const info = ClassInfo.exposeToBlue(Class);
    const exposed = info.memberTable.find(row => row.key === key);
    const stored = info.storageMembers.find(row => row.key === key);
    for (const row of [exposed, stored])
    {
      assert.equal(row.boundaries, true, `${info.classId}.${key}`);
      assert.equal(row.edgeKind, "ref");
      assert.equal(row.collection, "list");
      assert.equal(row.iid, "IList");
    }
    assert.equal(info.memberTable.find(row => row.key === unflagged).boundaries, false);
  }
});
