import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { be, meta, type } from "../../src/global/blueexposure/index.js";

// ClassInfo.GetEntries(mask): the one door to a class's rows, by kind (graph-methods-review.md § 1b, decision on
// rows). GetEntry(name, mask): the persisted row of a name among them, as Carbon's FindEntry finds one
// (IRootReader.cpp:304-320).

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

test("GetEntries gives the class's rows, then its parent's, a name once from the nearest class, by mask", () =>
{
  const info = ClassInfo.exposeToBlue(GetEntriesChild);
  assert.deepEqual(label(info.GetEntries()), [
    "GetEntriesChild.carbon", "GetEntriesChild.shared", "GetEntriesChild.readOnly",
    "GetEntriesBase.baseOnly", "GetEntriesBase.masked"
  ], "Carbon's rows by default; the nearest replaces the base's by name");

  assert.deepEqual(label(info.GetEntries(BLUE | BLUE_IMPOSTER)), [
    "GetEntriesChild.carbon", "GetEntriesChild.shared", "GetEntriesChild.readOnly", "GetEntriesChild.readOnly",
    "GetEntriesChild.ours", "GetEntriesChild.masked", "GetEntriesBase.baseOnly"
  ], "ours too: our row of a name replaces the base's Carbon row, and a class's own rows of one name stay together");

  assert.deepEqual(label(info.GetEntries(CJS)), [ "GetEntriesChild.typed" ], "the typed field no row maps");
  assert.deepEqual(label(info.GetEntries(BLUE_IMPOSTER)), [ "GetEntriesChild.readOnly", "GetEntriesChild.ours", "GetEntriesChild.masked" ]);
});

test("GetEntries keeps one list per mask until a definition changes", () =>
{
  class GetEntriesCached { value = 0; }
  meta.decorateField(GetEntriesCached, "value", type.int32);
  meta.define(GetEntriesCached, { name: "GetEntriesCached", members: [ [ be.ATTR, "value", be.READWRITE | be.PERSIST ] ] });
  const info = ClassInfo.exposeToBlue(GetEntriesCached);

  const rows = info.GetEntries();
  assert.equal(info.GetEntries(), rows, "kept");
  assert.notEqual(info.GetEntries(BLUE | BLUE_IMPOSTER), rows, "one list per mask");
  const found = info.GetEntry("value");

  class GetEntriesOther {}
  meta.define(GetEntriesOther, { name: "GetEntriesOther" });
  assert.notEqual(info.GetEntries(), rows, "a definition drops it");
  assert.deepEqual(info.GetEntries(), rows);
  assert.equal(info.GetEntry("value"), found, "the name lookup is made again from the same rows");
});

test("GetEntry finds a name's persisted row among the mask's rows", () =>
{
  const info = ClassInfo.exposeToBlue(GetEntriesChild);
  assert.equal(label([ info.GetEntry("shared") ])[0], "GetEntriesChild.shared");
  assert.equal(label([ info.GetEntry("baseOnly") ])[0], "GetEntriesBase.baseOnly");
  assert.equal(info.GetEntry("ours"), null, "our row is not one of Carbon's");
  assert.equal(info.GetEntry("readOnly"), null, "Carbon's row without Carbon's PERSIST");
  assert.equal(info.GetEntry("missing"), null);

  assert.equal(info.GetEntry("ours", BLUE | BLUE_IMPOSTER).origin, ClassInfo.Origin.BLUE_IMPOSTER);
  assert.equal(label([ info.GetEntry("masked", BLUE | BLUE_IMPOSTER) ])[0], "GetEntriesChild.masked");
  assert.equal(info.GetEntry("masked").origin, ClassInfo.Origin.BLUE, "Carbon's mask finds the base's Carbon row under ours");
  const readOnly = info.GetEntry("readOnly", BLUE | BLUE_IMPOSTER);
  assert.equal(readOnly.origin, ClassInfo.Origin.BLUE_IMPOSTER, "the name's persisted row is ours, Carbon's is READ");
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
  assert.equal(info.GetAllObjectMembers(BLUE)[0], info.GetEntry("child", BLUE));
  assert.equal(info.GetAllObjectMembers(BLUE | BLUE_IMPOSTER)[0].key, "ours");
});

test("GetAllObjectMembers keeps nonpersistent properties with the selected owner's precedence", () =>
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
    "ObjectPropertiesChild.pair", "ObjectPropertiesBase.kept", "ObjectPropertiesChild.pair",
    "ObjectPropertiesBase.shadowed", "ObjectPropertiesBase.inherited"
  ]);
  assert.deepEqual(label(info.GetAllObjectMembers(BLUE | BLUE_IMPOSTER)), [
    "ObjectPropertiesChild.pair", "ObjectPropertiesChild.shadowed", "ObjectPropertiesBase.kept",
    "ObjectPropertiesChild.pair", "ObjectPropertiesBase.inherited"
  ]);
});
