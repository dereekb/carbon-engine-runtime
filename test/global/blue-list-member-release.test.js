import assert from "node:assert/strict";
import test from "node:test";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import { blue, IListNotify } from "../../npm/dist/blue/index.js";

// A list a member has told (type.list) releases each item it lets go through that member's row: an owned member's
// item waits for claims, a boundary member's ends at once. DestructChild and the owner's ending take back only an
// item still waiting, and release it with their own context.

const blueUrl = new URL("../../npm/dist/blue/index.js", import.meta.url).href;
const beUrl = new URL("../../npm/dist/global/blueexposure/be.js", import.meta.url).href;
const schemaUrl = new URL("../../npm/dist/global/blueexposure/index.js", import.meta.url).href;
const graphUrl = new URL("../../npm/dist/global/graph/index.js", import.meta.url).href;

/** Compiles decorated source as the build does (2023-11 decorators) and imports it. */
function load(source)
{
  const header = `import { BlueList, IRoot } from ${JSON.stringify(blueUrl)}; import { ICjsGraphRoot } from ${JSON.stringify(graphUrl)};
import { exposure as be } from ${JSON.stringify(beUrl)}; import { meta, type } from ${JSON.stringify(schemaUrl)};\n`;
  const code = transformSync(header + source, { configFile: false, babelrc: false, plugins: [ [ decoratorsPlugin, { version: "2023-11" } ] ] }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

const { ReleaseLeaf, ReleaseOwner } = await load(`
  @be.define({ name: "ListReleaseLeaf" })
  export class ReleaseLeaf extends IRoot
  {
    ends = 0;
    refuse = false;
    OnDestruct(options) { this.ends++; this.options = options; return this.refuse ? false : super.OnDestruct(options); }
  }

  @meta.define({ name: "ListReleaseOwner", boundaries: [ "roots" ] })
  export class ReleaseOwner extends ICjsGraphRoot
  {
    @type.list("IRoot")
    items = new BlueList(IRoot);

    @type.list("IRoot")
    roots = new BlueList(IRoot);
  }
`);

const manager = blue.desMan;
const entryOf = object => manager._pending.find(entry => entry.object === object);

test("an owned member's list queues the item it lets go; a boundary member's ends it at once", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const owner = new ReleaseOwner(), item = new ReleaseLeaf(), root = new ReleaseLeaf();
  owner.items.Append(item);
  owner.roots.Append(root);

  owner.items.Remove(0);
  owner.roots.Remove(0);

  assert.equal(item.IsPendingDestruct(), true);
  assert.equal(entryOf(item).options, null);
  assert.equal(root.IsDestructed(), true);
  assert.equal(root.ends, 1);
});

test("Clear and Replace release through the row too", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const owner = new ReleaseOwner(), [ a, b, c ] = [ new ReleaseLeaf(), new ReleaseLeaf(), new ReleaseLeaf() ];
  owner.roots.Append(a);
  owner.roots.Append(b);

  owner.roots.Replace(0, c);
  assert.equal(a.IsDestructed(), true);
  assert.equal(c.IsDestructed(), false);

  owner.roots.Clear();
  assert.equal(b.IsDestructed(), true);
  assert.equal(c.IsDestructed(), true);
});

test("a throwing observer undoes nothing: the item stays erased and the throw leaves before its release", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const owner = new ReleaseOwner(), item = new ReleaseLeaf();
  owner.items.Append(item);
  const observer = new IListNotify();
  observer.OnListModified = () => { throw new Error("list notify failed"); };
  owner.items.SetNotify(observer);

  assert.throws(() => owner.items.Remove(0), /list notify failed/);
  assert.equal(owner.items.length, 0);
  assert.equal(item.IsPendingDestruct(), false);
});

test("DestructChild re-releases a waiting item with its own options", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const owner = new ReleaseOwner(), item = new ReleaseLeaf();
  owner.items.Append(item);
  const options = { parent: owner, member: "items", child: item };

  assert.equal(manager.DestructChild(options), true);
  assert.equal(item.IsPendingDestruct(), true);
  assert.equal(entryOf(item).options, options);
  assert.equal(manager._pending.filter(entry => entry.object === item).length, 1);
});

test("DestructChild on a boundary member ends the item once, and a refusing item is asked once", () =>
{
  const owner = new ReleaseOwner(), root = new ReleaseLeaf(), refusing = new ReleaseLeaf();
  refusing.refuse = true;
  owner.roots.Append(root);
  owner.roots.Append(refusing);

  assert.equal(manager.DestructChild({ parent: owner, member: "roots", child: root }), true);
  assert.equal(manager.DestructChild({ parent: owner, member: "roots", child: refusing }), true);

  assert.equal(root.IsDestructed(), true);
  assert.equal(root.ends, 1);
  assert.equal(refusing.ends, 1);
  assert.equal(refusing.IsDestructed(), false);
  assert.equal(refusing.IsPendingDestruct(), false);
  assert.equal(owner.roots.length, 0);
});

test("ending the owner ends its boundary member's items and queues its owned member's", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const owner = new ReleaseOwner(), item = new ReleaseLeaf(), root = new ReleaseLeaf();
  owner.items.Append(item);
  owner.roots.Append(root);

  manager.FinalDelete(owner);

  assert.equal(root.IsDestructed(), true);
  assert.equal(root.ends, 1);
  assert.equal(item.IsPendingDestruct(), true);
});
