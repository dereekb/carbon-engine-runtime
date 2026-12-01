import assert from "node:assert/strict";
import test from "node:test";
import { EveSpaceScene } from "../../npm/dist/trinity/index.js";
import { EveTransform } from "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
import { BeClasses, createInstance, getClassRegistrations } from "../../npm/dist/global/blueexposure/registry.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { GraphWriter } from "../../npm/dist/blue/formats/graph/GraphWriter.js";
import { ImportAllDistModules } from "../support/allDistClasses.js";
import { clientResources } from "../support/clientResources.js";
import { readBlack } from "../support/blackReader.js";
import { ICjsGraphRoot } from "../../npm/dist/global/graph/ICjsGraphRoot.js";
import { meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";

// GraphUpdater's values out (graph-methods-review.md § 5, the port map's "Values out" row), reached for tests through
// BeClasses.Next_GetValues. The oracle is the Red-shaped GraphWriter (cppctamber, 2026-12-01). Values carry a binary
// block's bytes where GraphWriter writes Red's base64 and leaves an empty block out, and a graph root's `_guid`, which
// GraphWriter does not write; `asGraphWriter` makes those GraphWriter's form before comparing.

await ImportAllDistModules();

const { BLUE, BLUE_IMPOSTER } = ClassInfo.RowMask;

/** A graph root (ICjsGraphRoot) with a value, a pointer and a list, so its values carry guids. */
class GuidNode extends ICjsGraphRoot
{
  value = 0;
  child = null;
  items = [];
}
meta.decorateField(GuidNode, "value", type.int32);
meta.decorateField(GuidNode, "child", type.rootRef(GuidNode));
meta.decorateField(GuidNode, "items", type.list("GraphUpdaterGuidNode"));
meta.define(GuidNode, { name: "GraphUpdaterGuidNode", members: [
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "child", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "items", be.READWRITE | be.PERSIST ]
  ] });

/**
 * Values in GraphWriter's form: each binary block base64, an empty block left out, and no `_guid`.
 * @param {*} values Values from GetValues.
 * @returns {*} The same values, converted in place.
 */
function asGraphWriter(values)
{
  if (values === null || typeof values !== "object") return values;
  delete values._guid;
  for (const key of Object.keys(values))
  {
    const value = values[key];
    if (value instanceof Uint8Array)
    {
      if (value.byteLength === 0) delete values[key];
      else values[key] = Buffer.from(value).toString("base64");
    }
    else asGraphWriter(value);
  }
  return values;
}

/**
 * A new instance of a registered class with persisted rows, or null for a registration without rows or one that
 * makes no instance without its service (its factory throws).
 * @param {{name: string, type: Function}} registration The registration.
 * @returns {?object} The instance.
 */
function newInstance({ name, type })
{
  if (!ClassInfo.hasData(type) || ClassInfo.exposeToBlue(type).GetEntries(BLUE | BLUE_IMPOSTER).length === 0) return null;
  try
  {
    const object = createInstance(name);
    return object !== null && typeof object === "object" ? object : null;
  }
  catch
  {
    return null;
  }
}

/**
 * Two EveTransforms in a scene's objects, the second also the first's child: one object met twice.
 * @returns {{scene: EveSpaceScene, a: EveTransform, b: EveTransform}} The scene and its transforms.
 */
function sharedScene()
{
  const scene = new EveSpaceScene(), a = new EveTransform(), b = new EveTransform();
  a.name = "a";
  b.name = "b";
  scene.objects.Append(a);
  scene.objects.Append(b);
  a.children.Append(b);
  return { scene, a, b };
}

test("values are full: every persisted member with its default, and _type", () =>
{
  const values = BeClasses.Next_GetValues(new EveTransform());
  assert.equal(values._type, "EveTransform");
  assert.deepEqual(values.scaling, [ 1, 1, 1 ], "a member at its default is written");
  assert.equal(values.display, true);
  assert.deepEqual(values.children, []);
  assert.deepEqual(values, new GraphWriter().WriteObject(new EveTransform(), { skipDefaults: false }));
});

test("skipDefaults leaves out each member equal to the class's default", () =>
{
  const transform = new EveTransform();
  transform.name = "a";
  transform.scaling[1] = 2;
  assert.deepEqual(BeClasses.Next_GetValues(transform, { skipDefaults: true }), { _type: "EveTransform", name: "a", scaling: [ 1, 2, 1 ] });
  assert.deepEqual(BeClasses.Next_GetValues(transform, { skipDefaults: true }), new GraphWriter().WriteObject(transform));
});

test("an object met twice is written once, given _id, then as { _ref }", () =>
{
  const { scene } = sharedScene();
  const values = BeClasses.Next_GetValues(scene);
  const [ a, b ] = values.objects;
  assert.equal(a.name, "a");
  assert.equal(a.children[0].name, "b");
  assert.equal(a.children[0]._id, 0, "anchored when first aliased");
  assert.deepEqual(b, { _ref: 0 });
  assert.equal("_id" in a, false, "an object met once has no _id");
  assert.deepEqual(values, new GraphWriter().WriteObject(scene, { skipDefaults: false }));
  assert.deepEqual(BeClasses.Next_GetValues(scene, { skipDefaults: true }), new GraphWriter().WriteObject(scene));
});

test("an object list's graph-root items carry their guids, kept between asks; nothing else does; skipGUIDs leaves them out", () =>
{
  const root = new GuidNode(), child = new GuidNode(), a = new GuidNode(), b = new GuidNode();
  root.child = child;
  root.items.push(a, b);
  const values = BeClasses.Next_GetValues(root);
  assert.equal(values.items[0]._guid, ICjsGraphRoot.getGuid(a));
  assert.equal(values.items[1]._guid, b.GetGuid());
  assert.ok(values.items[0]._guid > 0 && values.items[0]._guid !== values.items[1]._guid);
  assert.equal("_guid" in values, false, "the root is no list item");
  assert.equal("_guid" in values.child, false, "nor is a pointer's object");
  assert.equal(child.__cjs, null, "and no state is made for it");
  assert.deepEqual(BeClasses.Next_GetValues(root), values, "the same guids on a second ask");

  const plain = { _type: "GraphUpdaterGuidNode", value: 0, child: null, items: [] };
  assert.deepEqual(BeClasses.Next_GetValues(root, { skipGUIDs: true }), { ...plain, child: plain, items: [ plain, plain ] });

  const scene = new EveSpaceScene();
  scene.objects.Append(new EveTransform());
  assert.equal("_guid" in BeClasses.Next_GetValues(scene).objects[0], false, "an IRoot is not a graph root");
});

test("the mask names the rows: Carbon's alone leave out our mapped rows", () =>
{
  let checked = 0;
  for (const registration of getClassRegistrations())
  {
    const object = newInstance(registration), name = registration.name;
    if (object === null) continue;
    const ours = ClassInfo.exposeToBlue(object.constructor).GetEntries(BLUE_IMPOSTER).filter(row => ClassInfo.exposeToBlue(object.constructor).GetEntry(row.name, BLUE | BLUE_IMPOSTER) === row);
    if (ours.length === 0) continue;
    const all = BeClasses.Next_GetValues(object), carbon = BeClasses.Next_GetValues(object, { mask: BLUE });
    for (const row of ours)
    {
      assert.equal(row.name in all, true, `${name}.${row.name} is written by default`);
      assert.equal(row.name in carbon, false, `${name}.${row.name} is not one of Carbon's rows`);
    }
    if (++checked === 10) break;
  }
  assert.equal(checked, 10);
});

test("every registered class's new instance gives GraphWriter's full values", () =>
{
  const differ = [];
  let count = 0;
  for (const registration of getClassRegistrations())
  {
    const object = newInstance(registration), name = registration.name;
    if (object === null) continue;
    count++;
    try
    {
      assert.deepEqual(asGraphWriter(BeClasses.Next_GetValues(object)), new GraphWriter().WriteObject(object, { skipDefaults: false }));
    }
    catch (error)
    {
      differ.push(`${name}: ${String(error.message).slice(0, 200)}`);
    }
  }
  assert.ok(count > 700, `${count} classes`);
  assert.deepEqual(differ, []);
});

test("shipped files give GraphWriter's values, full and skipping defaults", { timeout: 600000 }, async t =>
{
  const resources = await clientResources();
  if (resources.skip) return t.skip(resources.skip);

  const differ = [];
  let read = 0, aliased = 0;
  for (const path of resources.Sample(".black", 150))
  {
    let root;
    try
    {
      root = readBlack(await resources.Read(path), { initialize: false });
    }
    catch
    {
      continue;
    }
    read++;
    const full = BeClasses.Next_GetValues(root);
    if (JSON.stringify(full, (key, value) => typeof value === "bigint" ? 0 : value).includes("\"_ref\"")) aliased++;
    for (const [ values, expected ] of [
      [ full, new GraphWriter().WriteObject(root, { skipDefaults: false }) ],
      [ BeClasses.Next_GetValues(root, { skipDefaults: true }), new GraphWriter().WriteObject(root) ]
    ])
    {
      try
      {
        assert.deepEqual(asGraphWriter(values), expected);
      }
      catch (error)
      {
        differ.push(`${path}: ${String(error.message).slice(0, 200)}`);
      }
    }
  }
  assert.ok(read > 100, `${read} files read`);
  assert.ok(aliased > 0, "some files share objects");
  assert.deepEqual(differ, []);
});
