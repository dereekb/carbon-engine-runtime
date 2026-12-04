import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/blue.js";
import { Copier } from "../../npm/dist/blue/exposure/Copier.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import { be, meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { GraphReader as LibraryGraphReader } from "../../npm/dist/blue/formats/graph/GraphReader.js";
import { GraphWriter as LibraryGraphWriter } from "../../npm/dist/blue/formats/graph/GraphWriter.js";
import { YamlReader as LibraryYamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { YamlWriter as LibraryYamlWriter } from "../../npm/dist/blue/formats/yaml/YamlWriter.js";
import { GraphReader } from "../blue/GraphReader.js";
import { GraphWriter } from "../blue/GraphWriter.js";
import { YamlReader } from "../blue/YamlReader.js";
import { YamlWriter } from "../blue/YamlWriter.js";
import { install } from "../blue/install.js";

// A bounded overlap with the fresh Red-derived formats, not the library comparisons in
// test/blue/graph-updater.test.js. Deliberately no GUIDs, binary blocks, indexed/renamed rows,
// custom callbacks or cycles: those contracts need their own tests, not normalization here.
class OracleNode extends IRoot
{
  name = "";
  value = 0;
  enabled = false;
  child = null;
  other = null;
}
meta.decorateField(OracleNode, "name", type.string);
meta.decorateField(OracleNode, "value", type.int32);
meta.decorateField(OracleNode, "enabled", type.boolean);
meta.decorateField(OracleNode, "child", type.rootRef(OracleNode));
meta.decorateField(OracleNode, "other", type.rootRef(OracleNode));
be.define({ name: "GraphUpdaterFreshOracleNode", members: [
  [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
  [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
  [ be.ATTR, "enabled", be.READWRITE | be.PERSIST ],
  [ be.ATTR, "child", be.READWRITE | be.PERSIST ],
  [ be.ATTR, "other", be.READWRITE | be.PERSIST ]
] })(OracleNode);

/** Installs and verifies the actual constructors exercised by this test. */
function fresh(t)
{
  const classes = [
    [ "GraphReader", GraphReader, LibraryGraphReader ],
    [ "GraphWriter", GraphWriter, LibraryGraphWriter ],
    [ "YamlReader", YamlReader, LibraryYamlReader ],
    [ "YamlWriter", YamlWriter, LibraryYamlWriter ]
  ];
  for (const [ name, replacement, library ] of classes)
  {
    assert.notEqual(library, replacement, `${name}: importing npm/dist does not select next/blue`);
    assert.equal(BeClasses.CreateInstance(name).constructor, library);
  }
  const restore = install();
  t.after(() =>
  {
    restore();
    for (const [ name, , library ] of classes) assert.equal(BeClasses.CreateInstance(name).constructor, library);
  });
  for (const [ name, replacement ] of classes) assert.equal(BeClasses.CreateInstance(name).constructor, replacement);
}

/** An acyclic graph with one shared pointer and one distinct child. */
function fixture()
{
  const root = new OracleNode(), shared = new OracleNode(), leaf = new OracleNode();
  root.name = "root";
  root.value = 17;
  root.enabled = true;
  shared.name = "shared";
  shared.value = -3;
  leaf.name = "leaf";
  leaf.value = 8;
  root.child = shared;
  root.other = shared;
  shared.child = leaf;
  return root;
}

/** Checks concrete values and identity without rewriting serialized representations. */
function assertGraph(actual, source)
{
  assert.equal(actual.constructor, OracleNode);
  assert.notEqual(actual, source);
  assert.equal(actual.name, "root");
  assert.equal(actual.value, 17);
  assert.equal(actual.enabled, true);
  assert.equal(actual.child.constructor, OracleNode);
  assert.equal(actual.child, actual.other);
  assert.notEqual(actual.child, source.child);
  assert.equal(actual.child.name, "shared");
  assert.equal(actual.child.value, -3);
  assert.equal(actual.child.enabled, false);
  assert.equal(actual.child.other, null);
  assert.equal(actual.child.child.constructor, OracleNode);
  assert.notEqual(actual.child.child, actual.child);
  assert.notEqual(actual.child.child, source.child.child);
  assert.equal(actual.child.child.name, "leaf");
  assert.equal(actual.child.child.value, 8);
  assert.equal(actual.child.child.child, null);
  assert.equal(actual.child.child.other, null);
}

test("GetValues matches fresh GraphWriter on persisted scalar values and defaults", t =>
{
  fresh(t);
  const source = new OracleNode();
  source.name = "scalar";
  source.value = -7;
  for (const skipDefaults of [ false, true ])
  {
    const writer = BeClasses.CreateInstance("GraphWriter");
    writer._skipDefaults = skipDefaults;
    assert.deepEqual(blue.classes.graph.GetValues(source, { skipDefaults }), JSON.parse(writer.WriteObjectToString(source)));
  }
});

test("fresh Graph and Red readers preserve the same values and shared topology as FromValues", t =>
{
  fresh(t);
  const source = fixture();
  // YamlWriter.cpp:322-382 records a definition once and emits an alias at the repeated pointer.
  for (const format of [ "Graph", "Yaml" ])
  {
    const writer = BeClasses.CreateInstance(`${format}Writer`);
    writer._skipDefaults = false;
    const reader = BeClasses.CreateInstance(`${format}Reader`);
    assertGraph(reader.CreateObjectFromString(writer.WriteObjectToString(source)), source);
  }
  assertGraph(blue.classes.graph.ClassFrom(OracleNode, blue.classes.graph.GetValues(source)), source);
});

test("CopyTo and CloneTo preserve the fresh-writer graph and Copier shared identity", t =>
{
  fresh(t);
  const source = fixture();
  const writer = BeClasses.CreateInstance("GraphWriter");
  writer._skipDefaults = false;
  const expected = writer.WriteObjectToString(source);
  const target = new OracleNode();
  // Copier.cpp:36-132 uses one pointer map for a copy, including repeated references.
  const copies = [ new Copier().CloneTo(source), blue.classes.graph.Clone(source), blue.classes.graph.Copy(target, source) ];
  assert.equal(copies[2], target);
  for (const copy of copies)
  {
    assertGraph(copy, source);
    assert.equal(writer.WriteObjectToString(copy), expected);
  }
});
