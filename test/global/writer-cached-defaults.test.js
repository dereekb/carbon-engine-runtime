import assert from "node:assert/strict";
import test from "node:test";
import { BlackWriter } from "../../npm/dist/blue/formats/black/BlackWriter.js";
import { YamlWriter } from "../../npm/dist/blue/index.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { CjsByteWriter } from "../../npm/dist/resource/format/CjsByteWriter.js";
import { be, meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";

// The writer compares each object with its class's cached default (ClassInfo.getDefaults), where Carbon's makes one
// per written object (IRootWriter.cpp:25-30), and makes none when it does not skip defaults.

function register(Constructor, fields)
{
  for (const [key, declaration] of Object.entries(fields)) meta.decorateField(Constructor, key, declaration);
  be.define({ name: Constructor.name, inherit: [ IRoot ],
    members: Object.keys(fields).map(key => [ be.ATTR, key, be.READWRITE | be.PERSIST ]) })(Constructor);
}

function writeBlack(root, writer = new BlackWriter())
{
  const out = new CjsByteWriter();
  writer.WriteObjectToStream(root, { Write(bytes, size) { out.bytes(bytes); return size; } });
  return out.toBytes();
}

/** A root holding `count` items of the given class. */
function rootOf(Item, Root, count)
{
  const root = new Root();
  for (let i = 0; i < count; i++) root.items.push(Object.assign(new Item(), { value: i % 2 }));
  return root;
}

test("one default per class across writes and writers, not one per object", () =>
{
  class CachedDefaultsLeaf extends IRoot { value = 1; }
  register(CachedDefaultsLeaf, { value: type.int32 });
  class CachedDefaultsItem extends IRoot
  {
    static made = 0;
    value = 0;
    leaf = new CachedDefaultsLeaf();

    constructor()
    {
      super();
      CachedDefaultsItem.made++;
    }
  }
  register(CachedDefaultsItem, { value: type.int32, leaf: type.object.embed("CachedDefaultsLeaf") });
  class CachedDefaultsRoot extends IRoot { items = []; }
  register(CachedDefaultsRoot, { items: type.array("rootRef") });

  const root = rootOf(CachedDefaultsItem, CachedDefaultsRoot, 100);
  let before = CachedDefaultsItem.made;
  writeBlack(root);
  assert.equal(CachedDefaultsItem.made - before, 1, "Black: one default for 100 items");

  before = CachedDefaultsItem.made;
  new YamlWriter().WriteObjectToString(root);
  assert.equal(CachedDefaultsItem.made - before, 0, "Red: the cached default again");

  const defaults = ClassInfo.getDefaults(CachedDefaultsItem);
  assert.equal(defaults.value, 0);
  assert.equal(defaults.leaf.value, 1, "the embedded default is read, never written");
});

test("a writer that does not skip defaults makes none", () =>
{
  class UncachedDefaultsItem extends IRoot
  {
    static made = 0;
    value = 0;

    constructor()
    {
      super();
      UncachedDefaultsItem.made++;
    }
  }
  register(UncachedDefaultsItem, { value: type.int32 });
  class UncachedDefaultsRoot extends IRoot { items = []; }
  register(UncachedDefaultsRoot, { items: type.array("rootRef") });

  const root = rootOf(UncachedDefaultsItem, UncachedDefaultsRoot, 10);
  const before = UncachedDefaultsItem.made;
  const black = new BlackWriter();
  black._skipDefaults = false;
  writeBlack(root, black);
  const red = new YamlWriter();
  red._skipDefaults = false;
  red.WriteObjectToString(root);
  assert.equal(UncachedDefaultsItem.made - before, 0);
});
