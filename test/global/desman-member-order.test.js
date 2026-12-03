import assert from "node:assert/strict";
import test from "node:test";
import { meta, type } from "../../src/global/blueexposure/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { ICjsGraphRoot } from "../../src/global/graph/ICjsGraphRoot.js";

class OrderedStorage extends ICjsGraphRoot
{
  first = null;
  hidden = null;
  last = null;
  borrowed = null;
}
for (const key of ["first", "hidden", "last", "borrowed"])
  meta.decorateField(OrderedStorage, key, type.object.ref(ICjsGraphRoot));
meta.define({ name: "DesManOrderedStorage", notOwned: ["borrowed"], members: [
  [meta.ATTR, "lastAlias", meta.READWRITE, "last"],
  [meta.ATTR, "firstAlias", meta.READWRITE, "first"],
  [meta.ATTR, "lastAgain", meta.READWRITE, "last"]
] })(OrderedStorage);

test("destruction retains typed storage order independently of aliases and exposure order", () =>
{
  const info = ClassInfo.exposeToBlue(OrderedStorage);
  assert.deepEqual(info.memberTable.map(row => row.name), ["lastAlias", "firstAlias", "lastAgain"]);
  assert.deepEqual(info.storageMembers.map(row => row.key), ["first", "hidden", "last", "borrowed"]);
  assert.equal(info.storageMembers[3].notOwned, true);
  assert.ok(info.storageMembers.every(row => row.owner === info && row.index === -1));
  const level = info.compiled.teardown.levels.find(level => level.owner === info);
  assert.deepEqual(level.members.map(row => row.key), ["borrowed", "last", "hidden", "first"]);
});

class StorageBase extends ICjsGraphRoot { baseChild = null; _Destructor() {} }
meta.decorateField(StorageBase, "baseChild", type.object.ref(ICjsGraphRoot));
meta.define({ name: "DesManStorageBase" })(StorageBase);
class StorageOther extends ICjsGraphRoot { otherChild = null; _Destructor() {} }
meta.decorateField(StorageOther, "otherChild", type.object.ref(ICjsGraphRoot));
meta.define({ name: "DesManStorageOther" })(StorageOther);
class StorageDerived extends StorageBase { ownChild = null; _Destructor() {} }
meta.decorateField(StorageDerived, "ownChild", type.object.ref(ICjsGraphRoot));
meta.define({ name: "DesManStorageDerived", inherit: [StorageBase, StorageOther] })(StorageDerived);

test("each destructor level retains only its own members before the next base", () =>
{
  const info = ClassInfo.exposeToBlue(StorageDerived);
  const levels = info.compiled.teardown.levels.filter(level => level.members.length);
  assert.deepEqual(levels.map(level => level.owner.ctor), [StorageDerived, StorageOther, StorageBase]);
  assert.deepEqual(levels.map(level => level.members.map(row => row.key)), [["ownChild"], ["otherChild"], ["baseChild"]]);
  assert.deepEqual(levels.map(level => level.destructor), [StorageDerived.prototype._Destructor,
    StorageOther.prototype._Destructor, StorageBase.prototype._Destructor]);
});

class PlainStorage { child = null; }
meta.decorateField(PlainStorage, "child", type.object.ref(ICjsGraphRoot));
meta.define({ name: "DesManPlainStorage" })(PlainStorage);
test("a non-root class's own storage requires member release without a destructor body", () =>
{
  const info = ClassInfo.exposeToBlue(PlainStorage);
  assert.equal(info.compiled.teardown.levels.length, 1);
  const level = info.compiled.teardown.levels[0];
  assert.equal(level.owner, info);
  assert.equal(level.destructor, null);
  assert.deepEqual(level.members.map(row => row.key), ["child"]);
});
