import assert from "node:assert/strict";
import test from "node:test";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import { BlueList, LIST_NOINSERT, LIST_NOREMOVE, LIST_NOSWAP, LIST_READONLY, IList } from "../../npm/dist/blue/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { type } from "../../npm/dist/global/blueexposure/index.js";

// A list declared once, by its member row: `type.list` tells each new BlueList its owner's class and key as the
// owner is made, and the list finds its row from them.

const blueUrl = new URL("../../npm/dist/blue/index.js", import.meta.url).href;
const beUrl = new URL("../../npm/dist/global/blueexposure/be.js", import.meta.url).href;
const schemaUrl = new URL("../../npm/dist/global/blueexposure/index.js", import.meta.url).href;

/** Compiles decorated source as the build does (2023-11 decorators) and imports it. */
function load(source)
{
  const header = `import { IRoot, BlueList, LIST_NOREMOVE, LIST_NOSWAP } from ${JSON.stringify(blueUrl)};
import { exposure as be } from ${JSON.stringify(beUrl)}; import { type } from ${JSON.stringify(schemaUrl)};\n`;
  const code = transformSync(header + source, { configFile: false, babelrc: false, plugins: [ [ decoratorsPlugin, { version: "2023-11" } ] ] }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

const { ListMemberLeaf, ListMemberOwner, ListMemberDerived, ListMemberUnchained } = await load(`
  @be.define({ name: "ListMemberLeaf", inherit: [ IRoot ], chainTo: IRoot, members: [] })
  export class ListMemberLeaf extends IRoot {}

  @be.define({ name: "ListMemberOwner", inherit: [ IRoot ], chainTo: IRoot,
    members: [ [ be.ATTR, "shown", be.READ | be.PERSIST, "items" ] ] })
  export class ListMemberOwner extends IRoot
  {
    @type.list("ListMemberLeaf", LIST_NOREMOVE | LIST_NOSWAP)
    items = new BlueList(ListMemberLeaf, { className: "ListMemberLeaf" });

    @type.list("ListMemberLeaf")
    _hidden = new BlueList(ListMemberLeaf, { className: "ListMemberLeaf" });

    @type.list("ListMemberLeaf")
    plain = [];
  }

  @be.define({ name: "ListMemberDerived", inherit: [ ListMemberOwner ], chainTo: ListMemberOwner, members: [] })
  export class ListMemberDerived extends ListMemberOwner {}

  @be.define({ name: "ListMemberUnchained", inherit: [ ListMemberOwner ], members: [] })
  export class ListMemberUnchained extends ListMemberOwner {}
`);

test("Carbon's LISTOPS names are exported beside BlueList", () =>
{
  assert.deepEqual([ LIST_NOINSERT, LIST_NOREMOVE, LIST_NOSWAP, LIST_READONLY ], [ 0x1, 0x2, 0x4, 0x7 ]);
  assert.equal(LIST_READONLY, IList.LISTOPS.LIST_READONLY);
});

test("a declared list is told its owner's class and key, and finds its exposed row", () =>
{
  const owner = new ListMemberOwner();
  const row = owner.items._GetRow();

  assert.equal(owner.items._ownerClass, ListMemberOwner);
  assert.equal(row.key, "items");
  assert.equal(row.name, "shown");
  assert.equal(row.origin, ClassInfo.Origin.BLUE);
  assert.equal(row.listOps, LIST_NOREMOVE | LIST_NOSWAP);
  assert.equal(owner.items._GetRow(), row, "found once");
});

test("a list member with no exposure finds its unexposed (CJS) row; listOps default to 0", () =>
{
  const row = new ListMemberOwner()._hidden._GetRow();

  assert.equal(row.key, "_hidden");
  assert.equal(row.origin, ClassInfo.Origin.CJS);
  assert.equal(row.listOps, 0);
});

test("a derived owner tells its lists the class that declares them", () =>
{
  const owner = new ListMemberDerived();

  assert.equal(owner.items._ownerClass, ListMemberOwner);
  assert.equal(owner.items._GetRow().key, "items");
});

test("a list declared by a class the owner's define does not chain to still finds its row", () =>
{
  const owner = new ListMemberUnchained();

  assert.equal(owner.items._ownerClass, ListMemberOwner);
  assert.equal(owner.items._GetRow().name, "shown");
  assert.equal(owner._hidden._GetRow().origin, ClassInfo.Origin.CJS);
});

test("a list member held as a plain array takes nothing", () =>
{
  assert.equal(new ListMemberOwner().plain.constructor, Array);
});

test("a declaration applied after the fact has no initializer, so its list is not told", () =>
{
  class Later
  {
    items = new BlueList(ListMemberLeaf, { className: "ListMemberLeaf" });
  }
  assert.equal(type.list("ListMemberLeaf")(Later.prototype, "items"), undefined);
  assert.equal(new Later().items._ownerClass, null);
});
