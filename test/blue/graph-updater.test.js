import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/blue.js";
import { EveSpaceScene } from "../../npm/dist/trinity/index.js";
import { EveTransform } from "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
import { BeClasses, createInstance, getClassRegistrations, getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { GraphWriter as LibraryGraphWriter } from "../../npm/dist/blue/formats/graph/GraphWriter.js";
import { ImportAllDistModules } from "../support/allDistClasses.js";
import { clientResources } from "../support/clientResources.js";
import { readBlack } from "../support/blackReader.js";
import { ICjsGraphRoot } from "../../npm/dist/global/graph/ICjsGraphRoot.js";
import { meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";
import { GraphReader as LibraryGraphReader } from "../../npm/dist/blue/formats/graph/GraphReader.js";
import { INotify } from "../../npm/dist/blue/exposure/INotify.js";
import { IInitialize } from "../../npm/dist/blue/exposure/IInitialize.js";
import { ICopierCustomAssignment } from "../../npm/dist/blue/exposure/ICopierCustomAssignment.js";
import { Copier } from "../../npm/dist/blue/exposure/Copier.js";
import { GraphUpdater } from "../../npm/dist/blue/exposure/GraphUpdater.js";
import { YamlReader as LibraryYamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";

// GraphUpdater's values out (graph-methods-review.md § 5, the port map's "Values out" row), reached for tests through
// blue.classes.graph.GetValues. These are npm/dist library comparisons, not the fresh next/blue oracle. See
// next/test/graph-updater-fresh-readers.test.js for explicit fresh constructor identities and overlap checks. Values
// carry binary bytes and graph-root `_guid`; the library writer uses base64 and omits empty blocks and guids.
// `asGraphWriter` adapts those documented representation differences for these library comparisons only.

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
 * The library GraphWriter's values in the shape values have: each member under its JavaScript
 * key, not its exposed name; two names on one member once; the elements Carbon names one by one (`ATTR_INDEX` rows)
 * folded into the whole array, unless a row of the whole member persists. GraphWriter writes only the elements Carbon
 * names, where values carry the whole array, so a folded array starts as the matching values' and takes the named
 * elements over it.
 * @param {*} values The library GraphWriter's values.
 * @param {*} mine The matching GetValues values, for the elements Carbon does not name.
 * @returns {*} The values keyed by JavaScript key.
 */
function byKey(values, mine)
{
  if (values === null || typeof values !== "object" || ArrayBuffer.isView(values)) return values;
  if (Array.isArray(values)) return values.map((value, i) => byKey(value, mine?.[i]));
  if (!Object.hasOwn(values, "_type")) return Object.fromEntries(Object.entries(values).map(([ key, value ]) => [ key, byKey(value, mine?.[key]) ]));

  const info = ClassInfo.exposeToBlue(getRegisteredConstructor(values._type)), mask = BLUE | BLUE_IMPOSTER;
  const out = {}, elements = [];
  for (const [ name, value ] of Object.entries(values))
  {
    const row = name.startsWith("_") ? null : info.GetEntry(name, mask);
    if (row === null) out[name] = byKey(value, mine?.[name]);
    else if (row.index >= 0) elements.push([ row, value ]);
    else if (!Object.hasOwn(out, row.key)) out[row.key] = byKey(value, mine?.[row.key]);
  }
  const whole = new Set(Object.keys(out));
  for (const [ row, value ] of elements)
  {
    if (whole.has(row.key)) continue;
    out[row.key] ??= Array.isArray(mine?.[row.key]) ? mine[row.key].slice() : [];
    out[row.key][row.index] = byKey(value, mine?.[row.key]?.[row.index]);
  }
  return out;
}

/**
 * Values in the library GraphWriter's form: each binary block base64, an empty block left out, and no `_guid`.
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
  const values = blue.classes.graph.GetValues(new EveTransform());
  assert.equal(values._type, "EveTransform");
  assert.deepEqual(values.scaling, [ 1, 1, 1 ], "a member at its default is written");
  assert.equal(values.display, true);
  assert.deepEqual(values.children, []);
  assert.deepEqual(values, byKey(new LibraryGraphWriter().WriteObject(new EveTransform(), { skipDefaults: false })));
});

test("skipDefaults leaves out each member equal to the class's default", () =>
{
  const transform = new EveTransform();
  transform.name = "a";
  transform.scaling[1] = 2;
  assert.deepEqual(blue.classes.graph.GetValues(transform, { skipDefaults: true }), { _type: "EveTransform", name: "a", scaling: [ 1, 2, 1 ] });
  assert.deepEqual(blue.classes.graph.GetValues(transform, { skipDefaults: true }), byKey(new LibraryGraphWriter().WriteObject(transform)));
});

test("an object met twice is written once, given _id, then as { _ref }", () =>
{
  const { scene } = sharedScene();
  const values = blue.classes.graph.GetValues(scene);
  const [ a, b ] = values.objects;
  assert.equal(a.name, "a");
  assert.equal(a.children[0].name, "b");
  assert.equal(a.children[0]._id, 0, "anchored when first aliased");
  assert.deepEqual(b, { _ref: 0 });
  assert.equal("_id" in a, false, "an object met once has no _id");
  assert.deepEqual(asGraphWriter(values), byKey(new LibraryGraphWriter().WriteObject(scene, { skipDefaults: false })));
  assert.deepEqual(asGraphWriter(blue.classes.graph.GetValues(scene, { skipDefaults: true })), byKey(new LibraryGraphWriter().WriteObject(scene)));
});

test("an object list's graph-root items carry their guids, kept between asks; nothing else does; skipGUIDs leaves them out", () =>
{
  const root = new GuidNode(), child = new GuidNode(), a = new GuidNode(), b = new GuidNode();
  root.child = child;
  root.items.push(a, b);
  const values = blue.classes.graph.GetValues(root);
  assert.equal(values.items[0]._guid, ICjsGraphRoot.getGuid(a));
  assert.equal(values.items[1]._guid, b.GetGuid());
  assert.ok(values.items[0]._guid > 0 && values.items[0]._guid !== values.items[1]._guid);
  assert.equal("_guid" in values, false, "the root is no list item");
  assert.equal("_guid" in values.child, false, "nor is a pointer's object");
  assert.equal(child.__cjs, null, "and no state is made for it");
  assert.deepEqual(blue.classes.graph.GetValues(root), values, "the same guids on a second ask");

  const plain = { _type: "GraphUpdaterGuidNode", value: 0, child: null, items: [] };
  assert.deepEqual(blue.classes.graph.GetValues(root, { skipGUIDs: true }), { ...plain, child: plain, items: [ plain, plain ] });

  const scene = new EveSpaceScene(), transform = new EveTransform();
  scene.objects.Append(transform);
  assert.equal(blue.classes.graph.GetValues(scene).objects[0]._guid, transform.GetGuid(), "an IRoot is a graph root");
});

test("a scene's objects reordered are matched by guid", () =>
{
  const scene = new EveSpaceScene(), a = new EveTransform(), b = new EveTransform();
  a.name = "a";
  b.name = "b";
  scene.objects.Append(a);
  scene.objects.Append(b);
  const values = blue.classes.graph.GetValues(scene);
  values.objects.reverse();
  assert.deepEqual([ ...blue.classes.graph.SetValues(scene, values) ], [ [ scene, [ "objects" ] ] ]);
  assert.deepEqual([ scene.objects[0], scene.objects[1] ], [ b, a ], "the same objects, reordered");
  assert.equal(blue.classes.graph.SetValues(scene, values), false);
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
    const all = blue.classes.graph.GetValues(object), carbon = blue.classes.graph.GetValues(object, { mask: BLUE });
    for (const row of ours)
    {
      assert.equal(row.name in all, true, `${name}.${row.name} is written by default`);
      assert.equal(row.name in carbon, false, `${name}.${row.name} is not one of Carbon's rows`);
    }
    if (++checked === 10) break;
  }
  assert.equal(checked, 10);
});

test("every registered class's new instance gives the library GraphWriter's full values", () =>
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
      const values = asGraphWriter(blue.classes.graph.GetValues(object));
      assert.deepEqual(values, byKey(new LibraryGraphWriter().WriteObject(object, { skipDefaults: false }), values));
    }
    catch (error)
    {
      differ.push(`${name}: ${String(error.message).slice(0, 200)}`);
    }
  }
  assert.ok(count > 700, `${count} classes`);
  assert.deepEqual(differ, []);
});

test("shipped files give the library GraphWriter's values, full and skipping defaults", { timeout: 600000 }, async t =>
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
    const full = blue.classes.graph.GetValues(root);
    if (JSON.stringify(full, (key, value) => typeof value === "bigint" ? 0 : value).includes("\"_ref\"")) aliased++;
    for (const [ values, written ] of [
      [ full, new LibraryGraphWriter().WriteObject(root, { skipDefaults: false }) ],
      [ blue.classes.graph.GetValues(root, { skipDefaults: true }), new LibraryGraphWriter().WriteObject(root) ]
    ])
    {
      try
      {
        const mine = asGraphWriter(values);
        assert.deepEqual(mine, byKey(written, mine));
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

// ---- Values in: Update (the port map's "Values in" row), reached through blue.classes.graph.SetValues.

/** Values without `_guid`, which a new object cannot share with the one written. */
function withoutGuids(values)
{
  return JSON.parse(JSON.stringify(values, (key, value) => key === "_guid" ? undefined : typeof value === "bigint" ? `${value}n` : ArrayBuffer.isView(value) ? Array.from(value) : value));
}

/** A class mapping INotify that counts what it is told; `a` has NOTIFY, `b` does not. */
class NotifyNode
{
  a = 0;
  b = 0;
  modified = [];
  OnModified(name) { this.modified.push(name); return true; }
}
meta.decorateField(NotifyNode, "a", type.int32);
meta.decorateField(NotifyNode, "b", type.int32);
meta.define(NotifyNode, { name: "GraphUpdaterNotifyNode", interfaces: [ INotify ], members: [
    [ be.ATTR, "a", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "b", be.READWRITE | be.PERSIST ]
  ] });

/** A class mapping INotify and IInitialize, counting its Initialize calls. */
class InitializeNode extends NotifyNode
{
  initialized = 0;
  Initialize() { this.initialized++; return true; }
}
meta.define(InitializeNode, { name: "GraphUpdaterInitializeNode", chainTo: NotifyNode, interfaces: [ INotify, IInitialize ] });

/** A class holding an InitializeNode, for one Update makes. */
class InitializeHolder
{
  child = null;
}
meta.decorateField(InitializeHolder, "child", type.rootRef(InitializeNode));
meta.define(InitializeHolder, { name: "GraphUpdaterInitializeHolder", members: [
    [ be.ATTR, "child", be.READWRITE | be.PERSIST ]
  ] });

/**
 * Members whose new instance holds a value its own type refuses, so values out cannot come back in: class defects,
 * not GraphUpdater's.
 */
const REFUSED = new Map([
  [ "TriTextureRes", "type: a LONG member that starts null" ],
  [ "CjsCharacterModifier", "weight: a DOUBLE member that starts null" ],
  [ "paperDoll.AvatarPartMetaData", "soundTag: a member that starts null, which its type refuses" ],
  [ "CjsCharacterSceneCharacter", "animation_lipsync_audio_delay: a row of type INVALID, written as \"Error\"" ]
]);

/**
 * Classes whose OnModified changes another persisted member, so a new object told of its values differs from the
 * source, which was not told: Carbon's attribute set does the same (BluePyWrap.cpp:937-952).
 */
const TOLD = new Map([ "AttributeMap", "Cycling", "Random", "Threshold" ].map(kind =>
  [ `EveProceduralMethod${kind}Parameter`, "OnModified('child') sets the child's auto-load blocker (loadChildAutomatically false)" ]));

test("Update takes values out back into a new object of every registered class", () =>
{
  const differ = [];
  let count = 0;
  for (const registration of getClassRegistrations())
  {
    const object = newInstance(registration), name = registration.name;
    if (object === null || REFUSED.has(name) || TOLD.has(name)) continue;
    // Update is told to initialize nothing (skipInitialize), so the source and the new object are each initialized by
    // the test, the new one after its values are in, as a loader would. A class whose Initialize cannot run without its services is left out.
    const initializes = BeClasses.QueryThisInterface(object, IInitialize, object.constructor, 1) !== null;
    if (initializes)
    {
      try
      {
        object.Initialize();
      }
      catch
      {
        continue;
      }
    }
    count++;
    try
    {
      const values = blue.classes.graph.GetValues(object), fresh = createInstance(name);
      blue.classes.graph.SetValues(fresh, values, { skipInitialize: true });
      if (initializes) fresh.Initialize();
      assert.deepEqual(withoutGuids(blue.classes.graph.GetValues(fresh)), withoutGuids(values));
    }
    catch (error)
    {
      differ.push(`${name}: ${String(error.message).slice(0, 200)}`);
    }
  }
  assert.ok(count > 700, `${count} classes`);
  assert.deepEqual(differ, []);
});

test("shipped files: values out, then Update a new object or FromValues, then values out again give the same values; Update leaves a library GraphReader-read object as it was", { timeout: 600000 }, async t =>
{
  const resources = await clientResources();
  if (resources.skip) return t.skip(resources.skip);

  const differ = [];
  let read = 0, unchanged = 0;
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
    const values = blue.classes.graph.GetValues(root);
    try
    {
      const fresh = createInstance(values._type);
      blue.classes.graph.SetValues(fresh, values, { skipInitialize: true });
      assert.deepEqual(withoutGuids(blue.classes.graph.GetValues(fresh)), withoutGuids(values), "round trip");
      assert.deepEqual(withoutGuids(blue.classes.graph.GetValues(blue.classes.graph.ClassFrom(root.constructor, values, { skipInitialize: true }))), withoutGuids(values), "fromValues");

      const read = new LibraryGraphReader().CreateObject(new LibraryGraphWriter().WriteObject(root, { skipDefaults: false }));
      const before = withoutGuids(blue.classes.graph.GetValues(read));
      // A file carries no guids (skipGUIDs), so its lists match the read object's items by place.
      if (blue.classes.graph.SetValues(read, blue.classes.graph.GetValues(root, { skipGUIDs: true })) === false) unchanged++;
      assert.deepEqual(withoutGuids(blue.classes.graph.GetValues(read)), before, "library GraphReader's object");
    }
    catch (error)
    {
      differ.push(`${path}: ${String(error.message).slice(0, 300)}`);
    }
  }
  assert.ok(read > 100, `${read} files read`);
  assert.deepEqual(differ, []);
  t.diagnostic(`${unchanged} of ${read} library GraphReader objects unchanged by Update`);
});

test("a partial patch touches only the members it names", () =>
{
  const transform = new EveTransform();
  transform.name = "before";
  const before = blue.classes.graph.GetValues(transform);
  const changes = blue.classes.graph.SetValues(transform, { name: "after", display: true });
  assert.deepEqual([ ...changes ], [ [ transform, [ "name" ] ] ], "display was already true");
  assert.deepEqual(blue.classes.graph.GetValues(transform), { ...before, name: "after" });
  assert.equal(blue.classes.graph.SetValues(transform, { name: "after" }), false, "nothing changed");
});

test("object lists match items by guid, record an order change once, and make an item whose guid matches nothing", () =>
{
  const root = new GuidNode(), a = new GuidNode(), b = new GuidNode();
  a.value = 1;
  b.value = 2;
  root.items.push(a, b);
  const values = blue.classes.graph.GetValues(root);
  values.items.reverse();
  values.items[0].value = 20;

  assert.deepEqual([ ...blue.classes.graph.SetValues(root, values) ], [ [ b, [ "value" ] ], [ root, [ "items" ] ] ]);
  assert.deepEqual(root.items, [ b, a ], "the same objects, reordered");
  assert.equal(b.value, 20);
  assert.equal(blue.classes.graph.SetValues(root, values), false, "the order is recorded only when it changes");

  // Staged guids: an item whose guid matches nothing is made from _type; a guid given twice matches once.
  values.items[1]._guid = -1;
  blue.classes.graph.SetValues(root, values);
  assert.equal(root.items[0], b);
  assert.notEqual(root.items[1], a);
  assert.equal(root.items[1].value, 1);
  const kept = root.items[1];
  kept.GetGuid();
  kept.__cjs.guid = b.GetGuid();
  const twice = blue.classes.graph.GetValues(root);
  blue.classes.graph.SetValues(root, twice);
  assert.equal(root.items[0], b, "the first of a guid given twice matches");
  assert.notEqual(root.items[1], kept, "the second is made");
});

test("a list without identity matches its items by place", () =>
{
  const { scene, a, b } = sharedScene();
  const values = blue.classes.graph.GetValues(scene, { skipGUIDs: true });
  values.objects[0].name = "first";
  values.objects[1] = { _type: "EveTransform", name: "second" };
  assert.deepEqual([ ...blue.classes.graph.SetValues(scene, values) ], [ [ a, [ "name" ] ], [ b, [ "name" ] ] ]);
  assert.deepEqual([ scene.objects[0], scene.objects[1] ], [ a, b ]);
});

test("null releases an object; skipWrite writes nothing", () =>
{
  const root = new GuidNode(), child = new GuidNode();
  root.child = child;
  assert.deepEqual([ ...blue.classes.graph.SetValues(root, { child: null, value: 3 }, { skipWrite: true }) ], [ [ root, [ "value", "child" ] ] ]);
  assert.equal(root.child, child);
  assert.equal(root.value, 0);

  assert.deepEqual([ ...blue.classes.graph.SetValues(root, { child: null }) ], [ [ root, [ "child" ] ] ]);
  assert.equal(root.child, null);
});

test("a live object hears OnModified once per changed NOTIFY member and is never initialized", () =>
{
  const notify = new NotifyNode();
  blue.classes.graph.SetValues(notify, { a: 1, b: 0 });
  assert.deepEqual(notify.modified, [ "a" ]);
  assert.deepEqual([ ...blue.classes.graph.SetValues(notify, { a: 2, b: 2 }) ], [ [ notify, [ "a", "b" ] ] ]);
  assert.deepEqual(notify.modified, [ "a", "a" ], "b changed but has no NOTIFY");
  blue.classes.graph.SetValues(notify, { a: 5 }, { skipWrite: true });
  assert.deepEqual(notify.modified, [ "a", "a" ], "skipWrite tells nothing");

  const initializing = new InitializeNode();
  blue.classes.graph.SetValues(initializing, { a: 1, b: 1 });
  assert.deepEqual(initializing.modified, [ "a" ], "an object that initializes is told as any other");
  assert.equal(initializing.initialized, 0);
});

test("an object Update makes hears nothing and is initialized once its members are set, unless skipInitialize", () =>
{
  const holder = new InitializeHolder(), values = { child: { _type: "GraphUpdaterInitializeNode", a: 1 } };
  blue.classes.graph.SetValues(holder, values);
  assert.equal(holder.child.a, 1);
  assert.deepEqual(holder.child.modified, []);
  assert.equal(holder.child.initialized, 1);

  holder.child = null;
  blue.classes.graph.SetValues(holder, values, { skipInitialize: true });
  assert.equal(holder.child.initialized, 0);
});

// ---- FromValues, reached through blue.classes.graph.ClassFrom.

test("ClassFrom makes the known class and sets its members, initialized unless skipInitialize", () =>
{
  const transform = new EveTransform();
  transform.name = "made";
  transform.scaling[0] = 3;
  const values = blue.classes.graph.GetValues(transform);
  const made = blue.classes.graph.ClassFrom(EveTransform, values, { skipInitialize: true });
  assert.equal(made.constructor, EveTransform);
  assert.notEqual(made, transform);
  assert.deepEqual(withoutGuids(blue.classes.graph.GetValues(made)), withoutGuids(values));

  const plain = blue.classes.graph.ClassFrom(InitializeNode, { _type: "GraphUpdaterInitializeNode", a: 1 });
  assert.equal(plain.a, 1);
  assert.equal(plain.initialized, 1);
  assert.deepEqual(plain.modified, [], "a new object hears nothing");
  assert.equal(blue.classes.graph.ClassFrom(InitializeNode, { _type: "GraphUpdaterInitializeNode" }, { skipInitialize: true }).initialized, 0);
  assert.throws(() => blue.classes.graph.ClassFrom(InitializeNode, { _type: "GraphUpdaterNoSuchClass" }), /ClassFrom: values of GraphUpdaterNoSuchClass cannot make a GraphUpdaterInitializeNode/);
  assert.throws(() => blue.classes.graph.ClassFrom(InitializeHolder, { child: { _type: "GraphUpdaterNoSuchClass" } }), /no registered class/);
});

// ---- CopyTo and CloneTo, reached through blue.classes.graph.Copy and Clone. The comparison is the maintained library Copier
// (blue/exposure/Copier.js). Two differences are known and normalized by `asCopier`: a binary block, which Carbon's
// Copier skips (CE-298) and ours copies through ICustomPersist, a departure approved by cppctamber 2026-12-02; and a
// float member holding a number float32 cannot, which the Copier copies as stored and values store as a float.

/**
 * Values as the Copier's copy gives them: binary blocks left out, numbers compared as float32, guids left out.
 * @param {*} values Values from GetValues.
 * @returns {*} Plain values.
 */
function asCopier(values)
{
  return JSON.parse(JSON.stringify(values, (key, value) =>
    key === "_guid" || value instanceof Uint8Array ? undefined
      : typeof value === "bigint" ? `${value}n`
        : ArrayBuffer.isView(value) ? Array.from(value)
          : typeof value === "number" ? Math.fround(value) : value));
}

/** A class mapping ICopierCustomAssignment, which records the source it is assigned from. */
class AssignNode
{
  value = 0;
  assignedFrom = null;
  AssignTo(other) { other.assignedFrom = this; return true; }
}
meta.decorateField(AssignNode, "value", type.int32);
meta.define(AssignNode, { name: "GraphUpdaterAssignNode", interfaces: [ ICopierCustomAssignment ], members: [
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
  ] });

/**
 * Clones an object with ours and with the Copier, and the values of each copy; null when the Copier cannot copy it.
 * @param {object} source The object.
 * @returns {?{ours: object, copier: object}} The two copies' values, as `asCopier` gives them.
 */
function bothClones(source)
{
  let theirs;
  try
  {
    theirs = Copier.convertOptionsToCarbon({ allowedOrigins: ClassInfo.valuesOrigins }).CloneTo(source);
  }
  catch
  {
    return null;
  }
  const ours = blue.classes.graph.Clone(source);
  // A failed copy is null on both sides (Copier.cpp:207-210).
  return {
    ours: ours === null ? null : asCopier(blue.classes.graph.GetValues(ours)),
    copier: theirs === null ? null : asCopier(blue.classes.graph.GetValues(theirs))
  };
}

test("CloneTo gives the Copier's copy for every registered class's new instance", () =>
{
  const differ = [];
  let count = 0;
  for (const registration of getClassRegistrations())
  {
    const object = newInstance(registration), name = registration.name;
    if (object === null || REFUSED.has(name)) continue;
    try
    {
      const clones = bothClones(object);
      if (clones === null) continue;
      count++;
      assert.deepEqual(clones.ours, clones.copier);
    }
    catch (error)
    {
      differ.push(`${name}: ${String(error.message).slice(0, 200)}`);
    }
  }
  assert.ok(count > 700, `${count} classes`);
  assert.deepEqual(differ, []);
});

test("shipped files: CloneTo gives the Copier's copy", { timeout: 600000 }, async t =>
{
  const resources = await clientResources();
  if (resources.skip) return t.skip(resources.skip);

  const differ = [];
  let read = 0;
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
    try
    {
      const clones = bothClones(root);
      assert.deepEqual(clones.ours, clones.copier);
    }
    catch (error)
    {
      differ.push(`${path}: ${String(error.message).slice(0, 300)}`);
    }
  }
  assert.ok(read > 100, `${read} files read`);
  assert.deepEqual(differ, []);
});

test("a clone copies every object it meets once, keeping the topology, with guids of its own", () =>
{
  const { scene, a, b } = sharedScene();
  const clone = blue.classes.graph.Clone(scene);
  const [ ca, cb ] = clone.objects;
  assert.notEqual(clone, scene);
  assert.ok(ca !== a && cb !== b, "live objects are copied, not referenced");
  assert.equal(ca.children[0], cb, "an object met twice is copied once");
  assert.deepEqual([ ca.name, cb.name ], [ "a", "b" ]);
  assert.notEqual(ca.GetGuid(), a.GetGuid());
  assert.notEqual(blue.classes.graph.GetValues(clone).objects[0]._guid, blue.classes.graph.GetValues(scene).objects[0]._guid);
});

test("CopyTo fills a destination of the source's class, and refuses another", () =>
{
  const source = new EveTransform(), dest = new EveTransform();
  source.name = "source";
  source.children.Append(new EveTransform());
  assert.equal(blue.classes.graph.Copy(dest, source), dest);
  assert.equal(dest.name, "source");
  assert.ok(dest.children[0] !== source.children[0] && dest.children[0].constructor === EveTransform);
  assert.throws(() => blue.classes.graph.Copy(new EveSpaceScene(), source), /cannot go into/);
});

test("a graph copy tells changed NOTIFY members and retains initialization and custom assignment", () =>
{
  const notify = new NotifyNode();
  notify.a = 1;
  notify.b = 2;
  assert.deepEqual(blue.classes.graph.Clone(notify).modified, [ "a" ], "graph copies select NOTIFY members like updates");

  const initializing = new InitializeNode();
  initializing.a = 1;
  const copy = blue.classes.graph.Clone(initializing);
  assert.deepEqual(copy.modified, []);
  assert.equal(copy.initialized, 1);

  const assigned = new AssignNode();
  assert.equal(blue.classes.graph.Clone(assigned).assignedFrom, assigned);
});

test("a binary block goes in and out through ICustomPersist, and a clone keeps it, where Carbon's Copier drops it (CE-298)", () =>
{
  const buffer = createInstance("EveSOFDataDecalIndexBuffer"), bytes = new Uint8Array([ 1, 0, 0, 0, 2, 0, 0, 0 ]);
  assert.deepEqual([ ...blue.classes.graph.SetValues(buffer, { indexBuffer: bytes }) ], [ [ buffer, [ "indexBuffer" ] ] ]);
  assert.deepEqual(blue.classes.graph.GetValues(buffer).indexBuffer, bytes);
  assert.deepEqual(blue.classes.graph.GetValues(blue.classes.graph.Clone(buffer)).indexBuffer, bytes);
});

/** A class whose Initialize always fails. */
class FailingNode
{
  Initialize() { return false; }
}
meta.define(FailingNode, { name: "GraphUpdaterFailingNode", interfaces: [ IInitialize ] });

/** A class holding any object. */
class FailHolder
{
  child = null;
}
meta.decorateField(FailHolder, "child", type.rootRef("IRoot"));
meta.define(FailHolder, { name: "GraphUpdaterFailHolder", members: [
    [ be.ATTR, "child", be.READWRITE | be.PERSIST ]
  ] });

test("a copy fails when an Initialize answers false, up through every nested copy, on ours and the Copier alike", () =>
{
  const animation = createInstance("Tr2GrannyAnimation");
  assert.equal(animation.Initialize(), false, "no resource");
  assert.equal(blue.classes.graph.Clone(createInstance("Tr2GrannyAnimation")), null);
  assert.equal(Copier.convertOptionsToCarbon({ allowedOrigins: ClassInfo.valuesOrigins }).CloneTo(createInstance("Tr2GrannyAnimation")), null);

  const holder = new FailHolder();
  holder.child = new FailingNode();
  assert.equal(blue.classes.graph.Clone(holder), null, "a nested failure fails the clone");
  holder.child = null;
  assert.notEqual(blue.classes.graph.Clone(holder), null);
});

/** A class whose NOTIFY row's JavaScript key differs from its exposed name. */
class DampingNode
{
  dampingRatio = 1;
  modified = [];
  OnModified(name) { this.modified.push(name); return true; }
}
meta.decorateField(DampingNode, "dampingRatio", type.float32);
meta.define(DampingNode, { name: "GraphUpdaterDampingNode", interfaces: [ INotify ], members: [
    [ be.ATTR, "damping", be.READWRITE | be.PERSIST | be.NOTIFY, "dampingRatio" ]
  ] });

test("OnModified gets the member's JavaScript key from Update, a Copier copy and a library Red read", () =>
{
  const patched = new DampingNode();
  blue.classes.graph.SetValues(patched, { dampingRatio: 2 });
  assert.deepEqual(patched.modified, [ "dampingRatio" ]);

  const source = new DampingNode(), copied = new DampingNode();
  source.dampingRatio = 3;
  new Copier().CopyTo(source, copied);
  assert.deepEqual(copied.modified, [ "dampingRatio" ]);

  const read = new LibraryYamlReader().CreateObjectFromString("type: GraphUpdaterDampingNode\ndamping: 4\n");
  assert.equal(read.dampingRatio, 4);
  assert.deepEqual(read.modified, [ "dampingRatio" ]);
});

/** A class whose OnModified refuses every change. */
class RefusingNode
{
  a = 0;
  b = 0;
  modified = [];
  OnModified(name) { this.modified.push(name); return false; }
}
meta.decorateField(RefusingNode, "a", type.int32);
meta.decorateField(RefusingNode, "b", type.int32);
meta.define(RefusingNode, { name: "GraphUpdaterRefusingNode", interfaces: [ INotify ], members: [
    [ be.ATTR, "a", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "b", be.READWRITE | be.PERSIST ]
  ] });

test("an OnModified that answers false fails the update, which answers false", () =>
{
  const refusing = new RefusingNode();
  assert.equal(blue.classes.graph.SetValues(refusing, { a: 1, b: 2 }), false);
  assert.equal(refusing.a, 1, "the members are stored before the object is told");
  assert.equal(refusing.b, 2);
  assert.deepEqual(refusing.modified, [ "a" ], "b has no NOTIFY");
});

test("values are keyed by JavaScript key: a JSON file, another object's values and a plain object are one input", () =>
{
  const other = new DampingNode();
  other.dampingRatio = 2;
  const values = blue.classes.graph.GetValues(other);
  assert.deepEqual(values, { _type: "GraphUpdaterDampingNode", dampingRatio: 2 }, "the member under its key, not its exposed name");

  for (const input of [ JSON.parse("{ \"dampingRatio\": 2 }"), values, { dampingRatio: 2 } ])
  {
    const object = new DampingNode();
    assert.deepEqual([ ...blue.classes.graph.SetValues(object, input) ], [ [ object, [ "dampingRatio" ] ] ]);
    assert.equal(object.dampingRatio, 2);
    assert.deepEqual(object.modified, [ "dampingRatio" ]);
  }
  assert.equal(blue.classes.graph.SetValues(new DampingNode(), { damping: 2 }), false, "an exposed name is not a values key");
});

test("an array whose elements Carbon names one by one is one member in values, the whole array under its key", () =>
{
  const set = createInstance("EveSOFDataFactionColorSet");
  const info = ClassInfo.exposeToBlue(set.constructor);
  const element = info.GetEntry("Primary");
  assert.ok(element.index >= 0, "Primary names one element");
  const values = blue.classes.graph.GetValues(set);
  assert.equal("Primary" in values, false);
  assert.equal(values[element.key].length, set[element.key].length);

  values[element.key][element.index] = [ 0.25, 0.5, 0.75, 1 ];
  const copy = createInstance("EveSOFDataFactionColorSet");
  assert.deepEqual([ ...blue.classes.graph.SetValues(copy, values) ], [ [ copy, [ element.key ] ] ]);
  assert.deepEqual(Array.from(copy[element.key][element.index]), [ 0.25, 0.5, 0.75, 1 ]);
  assert.deepEqual(blue.classes.graph.GetValues(copy), values);
});

/** A class whose NOTIFY members' hook reads both members, and one member without NOTIFY. */
class HookNode
{
  a = 0;
  b = 0;
  quiet = 0;
  seen = [];
  OnModified(name) { this.seen.push([ name, this.a, this.b ]); return true; }
}
meta.decorateField(HookNode, "a", type.int32);
meta.decorateField(HookNode, "b", type.int32);
meta.decorateField(HookNode, "quiet", type.int32);
meta.define(HookNode, { name: "GraphUpdaterHookNode", interfaces: [ INotify ], members: [
    [ be.ATTR, "a", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "b", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "quiet", be.READWRITE | be.PERSIST ]
  ] });

test("obsolete Next wrappers are absent", () =>
{
  for (const name of [ "Next_GetValues", "Next_Update", "Next_FromValues", "Next_CopyTo", "Next_CloneTo" ])
  {
    assert.equal(name in BeClasses, false, name);
  }
});

test("obsolete CommitValues doors are absent", () =>
{
  assert.equal("CommitValues" in ICjsGraphRoot.prototype, false);
  assert.equal("Next_CommitValues" in BeClasses, false);
  assert.equal("CommitValues" in GraphUpdater.prototype, false);
});

test("Update stores every member before notifying, so a hook sees the final state", () =>
{
  const node = new HookNode();
  blue.classes.graph.SetValues(node, { a: 1, b: 2, quiet: 3 });
  assert.deepEqual(node.seen, [ [ "a", 1, 2 ], [ "b", 1, 2 ] ]);
});

test("graph copy notifies after all values are set and stops on a false answer", () =>
{
  const source = new HookNode();
  source.a = 1;
  source.b = 2;
  source.quiet = 3;
  const copy = blue.classes.graph.Clone(source);
  assert.equal(copy.quiet, 3);
  assert.deepEqual(copy.seen, [ [ "a", 1, 2 ], [ "b", 1, 2 ] ]);
  const refused = new HookNode();
  refused.OnModified = name => { refused.seen.push(name); return false; };
  assert.equal(blue.classes.graph.Copy(refused, source), null);
  assert.deepEqual(refused.seen, [ "a" ]);
  assert.equal(refused.b, 2, "values were stored before the first notification");
});
