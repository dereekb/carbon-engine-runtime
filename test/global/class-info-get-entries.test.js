import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { be, meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { VarEntry } from "../../npm/dist/global/blueexposure/VarEntry.js";
import { Tr2Sprite2dLayer } from "../../npm/dist/trinity/sprite2d/Tr2Sprite2dLayer.js";

// ClassInfo.GetEntries(editFlags, rowMask): the one door to a class's rows, walked as Carbon walks them
// (blueexposure/BlueMemberIterator.cpp:18-176): the class's table, then each parent's, each in declaration order,
// every row kept. GetEntry(name, editFlags, rowMask): the first row of a name in that order that passes the same
// tests; GetEntry(name, PERSIST) is Carbon's FindEntry (blue/src/IRootReader.cpp:304-321).

const { BLUE, BLUE_IMPOSTER, CJS } = ClassInfo.RowMask;

class GetEntriesBase { shared = 0; baseOnly = 0; masked = 0; }
meta.decorateField(GetEntriesBase, "shared", type.int32);
meta.decorateField(GetEntriesBase, "baseOnly", type.int32);
meta.decorateField(GetEntriesBase, "masked", type.int32);
meta.define(GetEntriesBase, { name: "GetEntriesBase", members: [
    [ be.ATTR, "shared", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "baseOnly", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "masked", be.READWRITE | be.PERSIST ]
  ] });

class GetEntriesChild extends GetEntriesBase { carbon = 0; ours = 0; readOnly = 0; typed = 0; }
meta.decorateField(GetEntriesChild, "carbon", type.int32);
meta.decorateField(GetEntriesChild, "ours", type.int32);
meta.decorateField(GetEntriesChild, "readOnly", type.int32);
meta.decorateField(GetEntriesChild, "typed", type.int32);
meta.define(GetEntriesChild, { name: "GetEntriesChild", chainTo: GetEntriesBase, members: [
    [ be.ATTR, "carbon", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shared", be.READWRITE | be.PERSIST, "carbon" ],
    [ be.ATTR, "readOnly", be.READ ],
    [ meta.ATTR, "ours", meta.PERSIST ],
    [ meta.ATTR, "masked", meta.PERSIST, "ours" ],
    [ meta.ATTR, "readOnly", meta.PERSIST ]
  ] });

/**
 * Each row as its name and the class that declares it.
 * @param {object[]} rows The rows.
 * @returns {string[]} "Class.name" per row.
 */
const label = rows => rows.map(row => `${row.owner.classId}.${row.name}`);

test("GetEntries walks the class's table, then its parent's, every row in declaration order, by origin", () =>
{
  const info = ClassInfo.exposeToBlue(GetEntriesChild);
  assert.deepEqual(label(info.GetEntries()), [
    "GetEntriesChild.carbon", "GetEntriesChild.shared", "GetEntriesChild.readOnly",
    "GetEntriesBase.shared", "GetEntriesBase.baseOnly", "GetEntriesBase.masked"
  ], "Carbon's rows by default; a name the parent repeats is visited again");

  assert.deepEqual(label(info.GetEntries(ClassInfo.allEditFlags, BLUE | BLUE_IMPOSTER)), [
    "GetEntriesChild.carbon", "GetEntriesChild.shared", "GetEntriesChild.readOnly",
    "GetEntriesChild.ours", "GetEntriesChild.masked", "GetEntriesChild.readOnly",
    "GetEntriesBase.shared", "GetEntriesBase.baseOnly", "GetEntriesBase.masked"
  ], "ours too, where the bag declares them; nothing is regrouped");

  assert.deepEqual(label(info.GetEntries(ClassInfo.allEditFlags, CJS)), [ "GetEntriesChild.typed" ], "the typed field no row maps");
  assert.deepEqual(label(info.GetEntries(ClassInfo.allEditFlags, BLUE_IMPOSTER)), [ "GetEntriesChild.ours", "GetEntriesChild.masked", "GetEntriesChild.readOnly" ]);
});

test("GetEntries keeps a row carrying any of the edit flags; every bit is no flag test", () =>
{
  const info = ClassInfo.exposeToBlue(GetEntriesChild);
  assert.deepEqual(label(info.GetEntries(EDITFLAGS.PERSIST)), [
    "GetEntriesChild.carbon", "GetEntriesChild.shared", "GetEntriesBase.shared", "GetEntriesBase.baseOnly", "GetEntriesBase.masked"
  ], "Carbon's READ row does not persist");
  assert.deepEqual(label(info.GetEntries(EDITFLAGS.READ)), label(info.GetEntries()), "every Carbon row here reads");
  assert.deepEqual(label(info.GetEntries(EDITFLAGS.PERSIST | EDITFLAGS.RPERSIST, BLUE | BLUE_IMPOSTER)), [
    "GetEntriesChild.carbon", "GetEntriesChild.shared", "GetEntriesChild.ours", "GetEntriesChild.masked",
    "GetEntriesChild.readOnly", "GetEntriesBase.shared", "GetEntriesBase.baseOnly", "GetEntriesBase.masked"
  ], "reading's flags");

  // A CJS row has no edit flags (VarEntry.create__TypedMember): a flag test leaves it out, every bit keeps it.
  assert.equal(info.GetEntries(ClassInfo.allEditFlags, CJS)[0].editFlags, 0);
  assert.deepEqual(info.GetEntries(EDITFLAGS.PERSIST, CJS), []);
});

test("GetEntries and GetEntry pick from one list of every row, kept until a built record changes", () =>
{
  class GetEntriesCached { value = 0; }
  meta.decorateField(GetEntriesCached, "value", type.int32);
  meta.define(GetEntriesCached, { name: "GetEntriesCached", members: [ [ be.ATTR, "value", be.READWRITE | be.PERSIST ] ] });
  const info = ClassInfo.exposeToBlue(GetEntriesCached);
  assert.equal(info._rows, null, "made on the first ask");

  assert.equal(info.GetEntry("value", EDITFLAGS.PERSIST).key, "value");
  const rows = info._rows;
  assert.deepEqual(label(rows), [ "GetEntriesCached.value" ], "every row, unfiltered");
  assert.deepEqual(info.GetEntries(EDITFLAGS.PERSIST, BLUE | BLUE_IMPOSTER), rows);
  assert.equal(info._rows, rows, "every ask picks from the same list");
  const persisted = info.GetEntries(EDITFLAGS.PERSIST);
  assert.equal(info.GetEntries(EDITFLAGS.PERSIST), persisted, "an answer is kept and returned again");
  assert.equal(info.GetEntries(), info.GetEntries());
  assert.notEqual(info.GetEntries(), persisted, "one answer per (editFlags, rowMask)");

  class GetEntriesOther {}
  meta.define(GetEntriesOther, { name: "GetEntriesOther" });
  assert.equal(info.GetEntries(EDITFLAGS.PERSIST), persisted, "a class defined before its first build changes no built record's answers");
  assert.equal(info._rows, rows, "nor its rows");
  assert.equal(info.GetEntry("value", EDITFLAGS.PERSIST).key, "value");

  ClassInfo.setData(GetEntriesCached, {});
  assert.notEqual(info.GetEntries(EDITFLAGS.PERSIST), persisted, "its own change makes its answers again on the next read");
  assert.notEqual(info._rows, rows, "and its rows");
  assert.equal(info.GetEntry("value", EDITFLAGS.PERSIST).key, "value");
});

test("a parent's definition drops its child's list, and the child sees the parent's new row", () =>
{
  class RedefParent { a = 0; b = 0; }
  meta.decorateField(RedefParent, "a", type.int32);
  meta.define(RedefParent, { name: "GetEntriesRedefParent", members: [ [ be.ATTR, "a", be.READWRITE | be.PERSIST ] ] });
  class RedefChild extends RedefParent { c = 0; }
  meta.decorateField(RedefChild, "c", type.int32);
  meta.define(RedefChild, { name: "GetEntriesRedefChild", chainTo: RedefParent, members: [ [ be.ATTR, "c", be.READWRITE | be.PERSIST ] ] });
  const parent = ClassInfo.exposeToBlue(RedefParent), child = ClassInfo.exposeToBlue(RedefChild);
  assert.deepEqual(label(child.GetEntries()), [ "GetEntriesRedefChild.c", "GetEntriesRedefParent.a" ]);
  assert.equal(child.GetEntry("b"), null);

  const b = Object.assign(new VarEntry(), {
    name: "b", key: "b", origin: ClassInfo.Origin.BLUE, editFlags: EDITFLAGS.READWRITE | EDITFLAGS.PERSIST, owner: parent
  });
  ClassInfo.setData(RedefParent, { memberTable: [ ...parent.memberTable, b ] });
  assert.deepEqual(label(child.GetEntries()), [ "GetEntriesRedefChild.c", "GetEntriesRedefParent.a", "GetEntriesRedefParent.b" ]);
  assert.equal(child.GetEntry("b", EDITFLAGS.PERSIST), b);
});

test("GetEntry finds the first row of a name in walk order that passes the flags and mask", () =>
{
  const info = ClassInfo.exposeToBlue(GetEntriesChild);
  assert.equal(label([ info.GetEntry("shared", EDITFLAGS.PERSIST) ])[0], "GetEntriesChild.shared");
  assert.equal(label([ info.GetEntry("baseOnly", EDITFLAGS.PERSIST) ])[0], "GetEntriesBase.baseOnly");
  assert.equal(info.GetEntry("ours", EDITFLAGS.PERSIST), null, "our row is not one of Carbon's");
  assert.equal(info.GetEntry("readOnly", EDITFLAGS.PERSIST), null, "Carbon's row without Carbon's PERSIST");
  assert.equal(info.GetEntry("readOnly").editFlags, EDITFLAGS.READ, "every flag by default: Carbon's READ row");
  assert.equal(info.GetEntry("missing"), null);

  assert.equal(info.GetEntry("ours", EDITFLAGS.PERSIST, BLUE | BLUE_IMPOSTER).origin, ClassInfo.Origin.BLUE_IMPOSTER);
  assert.equal(label([ info.GetEntry("masked", EDITFLAGS.PERSIST, BLUE | BLUE_IMPOSTER) ])[0], "GetEntriesChild.masked");
  assert.equal(info.GetEntry("masked", EDITFLAGS.PERSIST).origin, ClassInfo.Origin.BLUE, "Carbon's mask finds the base's Carbon row under ours");
  const readOnly = info.GetEntry("readOnly", EDITFLAGS.PERSIST, BLUE | BLUE_IMPOSTER);
  assert.equal(readOnly.origin, ClassInfo.Origin.BLUE_IMPOSTER, "the name's persisted row is ours, Carbon's is READ");
});

test("a parent's PERSIST row under a nearer row of its name that does not persist is still found (ClientBall)", () =>
{
  // destiny/src/Ball_Blue.cpp:56-64 (Ball.maxAngularVelocity READWRITE|NOTIFY|PERSIST on mMaxAngVel) and :578-583
  // (ClientBall.maxAngularVelocity READWRITE on mMaxAngularVelocity): writer, reader and Copier use Ball's row.
  class BallFixture { maxAngVel = 0; }
  meta.decorateField(BallFixture, "maxAngVel", type.float32);
  meta.define(BallFixture, { name: "GetEntriesBallFixture", members: [
      [ be.ATTR, "maxAngularVelocity", be.READWRITE | be.NOTIFY | be.PERSIST, "maxAngVel" ]
    ] });
  class ClientBallFixture extends BallFixture { maxAngularVelocity = 0; }
  meta.decorateField(ClientBallFixture, "maxAngularVelocity", type.float32);
  meta.define(ClientBallFixture, { name: "GetEntriesClientBallFixture", chainTo: BallFixture, members: [
      [ be.ATTR, "maxAngularVelocity", be.READWRITE ]
    ] });

  const info = ClassInfo.exposeToBlue(ClientBallFixture);
  assert.deepEqual(label(info.GetEntries()), [ "GetEntriesClientBallFixture.maxAngularVelocity", "GetEntriesBallFixture.maxAngularVelocity" ]);
  assert.deepEqual(label(info.GetEntries(EDITFLAGS.PERSIST)), [ "GetEntriesBallFixture.maxAngularVelocity" ]);
  assert.equal(info.GetEntry("maxAngularVelocity", EDITFLAGS.PERSIST).key, "maxAngVel");
  assert.equal(info.GetEntry("maxAngularVelocity").key, "maxAngularVelocity", "every flag by default: ClientBall's row");
  assert.deepEqual(info.GetNotifyKeys(), [ "maxAngVel" ], "Ball's NOTIFY row is not hidden by ClientBall's quiet row");
});

test("a name the parent repeats is visited at both levels (Tr2Sprite2dLayer.children)", () =>
{
  // Tr2Sprite2dLayer_Blue.cpp:51-55 (READ|PERSIST) and the container's children row (READ), one m_children.
  const rows = ClassInfo.exposeToBlue(Tr2Sprite2dLayer).GetEntries().filter(row => row.name === "children");
  assert.deepEqual(label(rows), [ "Tr2Sprite2dLayer.children", "Tr2Sprite2dContainerBase.children" ]);
  assert.deepEqual(rows.map(row => row.key), [ "children", "children" ]);
  const persisted = ClassInfo.exposeToBlue(Tr2Sprite2dLayer).GetEntries(EDITFLAGS.PERSIST).filter(row => row.name === "children");
  assert.deepEqual(label(persisted), [ "Tr2Sprite2dLayer.children" ]);
});

test("a repeated name keeps the parent's row after the child's, as PyGetTypeInfo writes its dict (AudListener.ID)", () =>
{
  // TypeInfo.cpp:108-160 writes each row into a dict in walk order, so the farthest row of a name is the one kept.
  class ListenerBaseFixture { ID = 0; }
  meta.decorateField(ListenerBaseFixture, "ID", type.uint32);
  meta.define(ListenerBaseFixture, { name: "GetEntriesListenerBaseFixture", members: [ [ be.ATTR, "ID", be.READ ] ] });
  class ListenerFixture extends ListenerBaseFixture {}
  meta.define(ListenerFixture, { name: "GetEntriesListenerFixture", chainTo: ListenerBaseFixture, members: [ [ be.ATTR, "ID", be.READ ] ] });

  const rows = ClassInfo.exposeToBlue(ListenerFixture).GetEntries();
  assert.deepEqual(label(rows), [ "GetEntriesListenerFixture.ID", "GetEntriesListenerBaseFixture.ID" ]);
  const typeInfo = {};
  for (const row of rows) typeInfo[row.name] = row.owner.classId;
  assert.deepEqual(typeInfo, { ID: "GetEntriesListenerBaseFixture" });
});

test("GetAllObjectMembers selects the mask before a nearer row hides a base reference", () =>
{
  class ObjectRowsBase { child = null; }
  meta.decorateField(ObjectRowsBase, "child", type.object.ref("ObjectRowsBase"));
  meta.define(ObjectRowsBase, { name: "ObjectRowsBase", members: [
      [ be.ATTR, "child", be.READWRITE | be.PERSIST ]
    ] });

  class ObjectRowsChild extends ObjectRowsBase { ours = null; }
  meta.decorateField(ObjectRowsChild, "ours", type.object.ref("ObjectRowsBase"));
  meta.define(ObjectRowsChild, { name: "ObjectRowsChild", chainTo: ObjectRowsBase, members: [
      [ meta.ATTR, "child", meta.PERSIST, "ours" ]
    ] });

  const info = ClassInfo.exposeToBlue(ObjectRowsChild);
  assert.deepEqual(label(info.GetAllObjectMembers(BLUE)), [ "ObjectRowsBase.child" ]);
  assert.deepEqual(label(info.GetAllObjectMembers(BLUE | BLUE_IMPOSTER)), [ "ObjectRowsChild.child" ]);
  assert.equal(info.GetAllObjectMembers(BLUE)[0], info.GetEntry("child", EDITFLAGS.PERSIST, BLUE));
  assert.equal(info.GetAllObjectMembers(BLUE | BLUE_IMPOSTER)[0].key, "ours");
});

test("GetAllObjectMembers keeps nonpersistent properties, in walk order, with the nearest owner's precedence", () =>
{
  class ObjectPropertiesBase
  {
    kept = null;
    get shadowed() { return null; }
    get inherited() { return null; }
  }
  for (const key of [ "kept", "shadowed", "inherited" ])
    meta.decorateField(ObjectPropertiesBase, key, type.object.ref("ObjectPropertiesBase"));
  meta.define(ObjectPropertiesBase, { name: "ObjectPropertiesBase", members: [
      [ be.ATTR, "kept", be.READWRITE | be.PERSIST ],
      [ be.PROP_RO, "shadowed" ],
      [ be.PROP_RO, "inherited" ]
    ] });

  class ObjectPropertiesChild extends ObjectPropertiesBase
  {
    ours = null;
    get pair() { return null; }
  }
  meta.decorateField(ObjectPropertiesChild, "ours", type.object.ref("ObjectPropertiesBase"));
  meta.decorateField(ObjectPropertiesChild, "pair", type.object.ref("ObjectPropertiesBase"));
  meta.define(ObjectPropertiesChild, { name: "ObjectPropertiesChild", chainTo: ObjectPropertiesBase, members: [
      [ be.ATTR, "pair", be.READWRITE | be.PERSIST, "ours" ],
      [ be.PROP_RO, "pair" ],
      [ meta.ATTR, "shadowed", meta.PERSIST, "ours" ]
    ] });

  const info = ClassInfo.exposeToBlue(ObjectPropertiesChild);
  assert.deepEqual(label(info.GetAllObjectMembers(BLUE)), [
    "ObjectPropertiesChild.pair", "ObjectPropertiesChild.pair", "ObjectPropertiesBase.kept",
    "ObjectPropertiesBase.shadowed", "ObjectPropertiesBase.inherited"
  ]);
  assert.deepEqual(label(info.GetAllObjectMembers(BLUE | BLUE_IMPOSTER)), [
    "ObjectPropertiesChild.pair", "ObjectPropertiesChild.pair", "ObjectPropertiesChild.shadowed",
    "ObjectPropertiesBase.kept", "ObjectPropertiesBase.inherited"
  ]);
});

test("a record makes its rows again on its next read after a built record changes; a new class changes none", () =>
{
  class CacheParent { first = null; }
  meta.decorateField(CacheParent, "first", type.object.ref("CjsCacheParent"));
  meta.define(CacheParent, { name: "CjsCacheParent", members: [ [ be.ATTR, "first", 3 ] ] });
  class CacheChild extends CacheParent {}
  meta.define(CacheChild, { name: "CjsCacheChild", chainTo: CacheParent });
  const child = ClassInfo.exposeToBlue(CacheChild);
  assert.deepEqual(child.GetEntries().map(row => row.key), [ "first" ]);
  assert.equal(child.GetEntry("first").key, "first");

  const revision = ClassInfo._revision;
  class CacheLater {}
  meta.define({ name: "CjsCacheLater" })(CacheLater);
  assert.equal(ClassInfo._revision, revision, "a class defined before its first build changes no built record");
  assert.deepEqual(child.GetEntries().map(row => row.key), [ "first" ]);

  ClassInfo.setData(CacheParent, { memberTable: [] });
  assert.equal(ClassInfo._revision, revision + 1, "a built record's change moves the revision");
  assert.deepEqual(child.GetEntries().map(row => row.key), [], "the subclass makes its rows again on its next read");
  assert.equal(child.GetEntry("first"), null);
});
