import assert from "node:assert/strict";
import test from "node:test";
import { type, meta, be } from "../../src/global/blueexposure/index.js";
import { IRoot } from "../../src/blue/exposure/IRoot.js";
import { IInitialize } from "../../src/blue/exposure/IInitialize.js";
import { INotify } from "../../src/blue/exposure/INotify.js";
import { ICustomPersist } from "../../src/blue/exposure/ICustomPersist.js";
import { GraphReader } from "../../src/blue/formats/graph/GraphReader.js";
import { GraphWriter } from "../../src/blue/formats/graph/GraphWriter.js";
import { YamlReader } from "../../src/blue/formats/yaml/YamlReader.js";
import { DictReader } from "../../src/blue/formats/graph/DictReader.js";
import { YamlWriter } from "../../src/blue/formats/yaml/YamlWriter.js";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { BlueList } from "../../src/blue/exposure/BlueList.js";
import { BlueStructureList } from "../../src/blue/exposure/BlueStructureList.js";
import { IListNotify } from "../../src/blue/exposure/IListNotify.js";
import { GRAPH_RESERVED_KEYS } from "../../src/global/blueexposure/graphTraits.js";

const events = [];
class Value extends IRoot
{
  first = 7;
  second = 9;
  child = null;
  other = null;
  items = [];
  _OnNotifyMember(name) { events.push([name, this.first, this.second, this.child]); }
}
meta.decorateField(Value, "first", type.int32);
meta.decorateField(Value, "second", type.int32);
meta.decorateField(Value, "child", type.object.ref("ValuesReaderTest"));
meta.decorateField(Value, "other", type.object.ref("ValuesReaderTest"));
meta.decorateField(Value, "items", type.list("ValuesReaderTest"));
be.define({ name: "ValuesReaderTest", interfaces: [ INotify ], members: [
  [be.ATTR, "first", be.PERSIST | be.NOTIFY],
  [be.ATTR, "second", be.PERSIST | be.NOTIFY],
  [be.ATTR, "child", be.PERSIST],
  [be.ATTR, "other", be.PERSIST],
  [be.ATTR, "items", be.PERSIST]
] })(Value);

test("reader writes supplied members and notifies in declaration order independently of keys", () =>
{
  events.length = 0;
  const result = new GraphReader().CreateObject({ second: 9, _type: "ValuesReaderTest", first: 7 });
  assert.equal(result.first, 7);
  assert.equal(result.second, 9);
  assert.deepEqual(events.map(event => event[0]), ["first", "second"]);
  assert.deepEqual(events.map(event => event.slice(0, 3)), [["first", 7, 9], ["second", 7, 9]]);
  assert.equal(result.child, null);
});

test("forward references include definitions nested inside endpoint-like members", () =>
{
  const root = new GraphReader().CreateObject({ _type: "ValuesReaderTest", _id: "root",
    child: { _ref: "nested" },
    other: { _type: "ValuesReaderTest", child: { _type: "ValuesReaderTest", _id: "nested" } },
    items: [{ _ref: "nested" }]
  });
  assert.equal(root.child, root.other.child);
  assert.equal(root.items[0], root.child);
  assert.throws(() => new GraphReader().CreateObject({ _type: "ValuesReaderTest", _id: "root", child: { _ref: "root" } }), /document root/);
  assert.throws(() => new GraphReader().CreateObject({ _type: "ValuesReaderTest", child: { _id: "child", child: { _ref: "child" } } }), /active definition/);
});

test("writer emits declared order, omits defaults, and retains first definitions plus aliases", () =>
{
  const writer = new GraphWriter(), root = new Value();
  root.first = 20;
  root.child = new Value();
  root.other = root.child;
  const values = writer.WriteObject(root);
  assert.deepEqual(Object.keys(values).filter(key => !key.startsWith("_")), ["first", "child", "other"]);
  assert.equal(values.second, undefined);
  assert.equal(values.child._type, "ValuesReaderTest");
  assert.equal(values.other._ref, values.child._id);
  const back = new GraphReader().CreateObject(values);
  assert.equal(back.child, back.other);
  assert.equal(writer.WriteObject(root, { skipDefaults: false }).second, 9);
  root.child.child = root;
  assert.throws(() => writer.WriteObject(root), /document root/);
});

test("overlapping scalar values match native Red construction and writing", () =>
{
  events.length = 0;
  const native = new YamlReader().CreateObjectFromString("type: ValuesReaderTest\nfirst: 17\nsecond: 22\n");
  const observed = events.map(event => event.slice(0, 3));
  events.length = 0;
  const graph = new GraphReader().CreateObject({ _type: "ValuesReaderTest", second: 22, first: 17 });
  assert.deepEqual(events.map(event => event.slice(0, 3)), observed);
  assert.deepEqual(observed, [["first", 17, 9], ["second", 17, 22]]);
  assert.equal(graph.constructor, native.constructor);
  assert.equal(new YamlWriter().WriteObjectToString(graph), new YamlWriter().WriteObjectToString(native));
});

test("invalid and unresolved data fail; reader instances can be reused after failure", () =>
{
  const reader = new GraphReader();
  assert.throws(() => reader.CreateObject({ _type: "ValuesReaderTest", first: "wrong" }), /Invalid value/);
  assert.throws(() => reader.CreateObject({ _type: "ValuesReaderTest", child: { _ref: "missing" } }), /Unresolved/);
  assert.throws(() => reader.CreateObject({ _type: "MissingValuesClass" }), /Unknown values class/);
  assert.equal(reader.CreateObject({ _type: "ValuesReaderTest" }).first, 7);
});

test("mapped Initialize suppresses NOTIFY even when initialization is disabled", () =>
{
  class Initialized extends IRoot
  {
    value = 4;
    Initialize() { events.push("initialize"); }
    _OnNotifyMember() { events.push("notify"); }
  }
  meta.decorateField(Initialized, "value", type.int32);
  be.define({ name: "ValuesInitializedTest", interfaces: [ IInitialize, INotify ], members: [
    [be.ATTR, "value", be.PERSIST | be.NOTIFY]
  ] })(Initialized);
  events.length = 0;
  const reader = new GraphReader();
  reader.CreateObject({ _type: "ValuesInitializedTest", value: 4 });
  assert.deepEqual(events, ["initialize"]);
  events.length = 0;
  reader.CreateObject({ _type: "ValuesInitializedTest", value: 4 }, null, { initialize: false });
  assert.deepEqual(events, []);
});

test("binary blocks are the base64 bytes native Red writes, through values, JSON and Red", () =>
{
  // Same owner contract as EveSOFDataDecalIndexBuffer: uint32 storage and byte-sized ICustomPersist calls.
  class Indices extends ICustomPersist
  {
    indices = new Uint32Array(0);
    releases = 0;
    AllocateReadBuffer(_name, size) { this.indices = new Uint32Array(size / 4); return new Uint8Array(this.indices.buffer); }
    SetBufferAndSize(_name, _buffer, size) { this.indices = this.indices.slice(0, size / 4); }
    GetWriteBufferAndSize() { return new Uint8Array(this.indices.buffer); }
    ReleaseWriteBuffer() { this.releases++; }
  }
  meta.decorateField(Indices, "indices", type.uint32Array);
  be.define({ name: "ValuesBinaryIndicesTest", inherit: [ ICustomPersist ], interfaces: [ ICustomPersist ], members: [
    [be.ATTR_BINARY, "indices"]
  ] })(Indices);
  const source = new Indices();
  source.indices = Uint32Array.of(0, 65536, 4294967295);
  const writer = new GraphWriter(), reader = new GraphReader();
  const values = writer.WriteObject(source);
  assert.equal(values.indices, "AAAAAAAAAQD/////");
  assert.match(new YamlWriter().WriteObjectToString(source), /indices: AAAAAAAAAQD\/\/\/\/\//);
  assert.equal(source.releases, 2);
  const restored = reader.CreateObjectFromString(writer.WriteObjectToString(source));
  assert.deepEqual(restored.indices, source.indices);
  const native = new YamlReader().CreateObjectFromString(new YamlWriter().WriteObjectToString(source));
  assert.deepEqual(native.indices, source.indices);
  const empty = new Indices();
  assert.equal(writer.WriteObject(empty).indices, undefined);
  assert.equal(empty.releases, 0);
  assert.doesNotMatch(new YamlWriter().WriteObjectToString(empty), /indices:/);
  assert.equal(empty.releases, 0);
  let fetches = 0;
  empty.GetWriteBufferAndSize = () => { fetches++; return new Uint8Array(0); };
  assert.equal(writer.WriteObject(empty).indices, undefined);
  assert.doesNotMatch(new YamlWriter().WriteObjectToString(empty), /indices:/);
  assert.equal(fetches, 2, "both writers fetch the empty buffer");
  assert.equal(empty.releases, 0);
  assert.throws(() => reader.CreateObject({ _type: "ValuesBinaryIndicesTest", indices: [0, 65536] }), /Expected a base64 string/);
});

test("embedded definitions retain constructor storage and aliases resolve to that storage", () =>
{
  class Owner extends IRoot { embedded = new Value(); alias = null; }
  meta.decorateField(Owner, "alias", type.object.ref("ValuesReaderTest"));
  meta.decorateField(Owner, "embedded", type.object.embed("ValuesReaderTest"));
  be.define({ name: "ValuesEmbeddedOwnerTest", members: [
    [be.ATTR, "alias", be.PERSIST], [be.ATTR, "embedded", be.PERSIST]
  ] })(Owner);
  let held;
  const result = new GraphReader().CreateObject({ _type: "ValuesEmbeddedOwnerTest",
    embedded: { _type: "ValuesReaderTest", _id: "embedded", first: 33 }, alias: { _ref: "embedded" }
  }, null, { onCreated: object => { if (object.constructor === Owner) held = object.embedded; } });
  assert.equal(result.embedded, held);
  assert.equal(result.alias, held);
  assert.equal(held.first, 33);
});

test("packed records use named layout converters, including full-width integers and vectors", () =>
{
  class Row { name = ""; value = ""; index = 0; vector = new Float32Array(4); }
  for (const [key, decorator] of Object.entries({ name: meta.struct.SHAREDSTRING_1(0), value: meta.struct.SHAREDSTRING_1(8),
    index: meta.struct.UINT32_1(16), vector: meta.struct.FLOAT32_4(20) })) meta.decorateField(Row, key, decorator);
  meta.struct.define({ size: 36 })(Row);
  meta.define({ name: "ValuesPackedRowTest" })(Row);
  class Packed extends IRoot { rows = new BlueStructureList(Row); }
  meta.decorateField(Packed, "rows", type.structList("ValuesPackedRowTest"));
  be.define({ name: "ValuesPackedTest", members: [[be.ATTR, "rows", be.PERSIST]] })(Packed);
  const input = { _type: "ValuesPackedTest", rows: [{ value: "REGULAR", name: "VARIATION", index: 4294967295, vector: [1, 2, 3, 4] }] };
  const reader = new GraphReader(), writer = new GraphWriter(), root = reader.CreateObject(input);
  assert.equal(root.rows[0].name, "VARIATION");
  assert.equal(root.rows[0].value, "REGULAR");
  assert.equal(root.rows[0].index, 4294967295);
  assert.deepEqual(root.rows[0].vector, Float32Array.of(1, 2, 3, 4));
  assert.deepEqual(reader.CreateObject(writer.WriteObject(root)).rows, root.rows);
  assert.throws(() => reader.CreateObject({ _type: "ValuesPackedTest", rows: [{ index: "invalid" }] }), /Invalid value for index/);
});

test("authored persisted containers use shared scalar conversion and native non-finite handling", () =>
{
  class Data { numbers = []; curves = new Map(); selected = new Set(); value = 0; }
  meta.decorateField(Data, "numbers", type.array("float64"));
  meta.decorateField(Data, "curves", type.map({ kind: "array", itemType: "float64" }));
  meta.decorateField(Data, "selected", type.set("ValuesReaderTest"));
  meta.decorateField(Data, "value", type.float64);
  meta.define({ name: "ValuesContainersTest", members: ["numbers", "curves", "selected", "value"].map(name => [meta.ATTR, name, meta.PERSIST]) })(Data);
  const options = { full: true };
  const reader = new GraphReader(), writer = new GraphWriter();
  const result = reader.CreateObject({ _type: "ValuesContainersTest", numbers: [1, Infinity],
    curves: { a: [2, NaN] }, selected: [{ _type: "ValuesReaderTest", first: 4 }], value: -Infinity }, null, options);
  assert.deepEqual(result.numbers, [1, 0]);
  assert.deepEqual(result.curves.get("a"), [2, 0]);
  assert.equal([...result.selected][0].first, 4);
  assert.equal(result.value, 0);
  assert.throws(() => reader.CreateObject({ _type: "ValuesContainersTest", value: "-Infinity" }), /Invalid value/, "a bag's float takes no text");
  const back = reader.CreateObjectFromString(writer.WriteObjectToString(result, options), null, options);
  assert.deepEqual(back.numbers, result.numbers);
  assert.deepEqual(back.curves, result.curves);
  assert.equal(back.value, result.value);

  // A Graph file is JSON: its non-finite floats are text, read back as numbers, then replaced by the reader's rule.
  const file = reader.CreateObjectFromString('{"_type":"ValuesContainersTest","numbers":[1,"Infinity"],"curves":{"a":[2,"NaN"]},"value":"-Infinity"}');
  assert.deepEqual(file.numbers, [1, 0]);
  assert.deepEqual(file.curves.get("a"), [2, 0]);
  assert.equal(file.value, 0);
  assert.throws(() => reader.CreateObjectFromString('{"_type":"ValuesContainersTest","value":"nan"}'), /Invalid value/);
});

test("a Graph file writes a non-finite float as text; values keep the number", () =>
{
  class Stored extends IRoot { single = 0; vector = new Float32Array(3); count = 0; }
  meta.decorateField(Stored, "single", type.float32);
  meta.decorateField(Stored, "vector", type.vec3);
  meta.decorateField(Stored, "count", type.int32);
  be.define({ name: "ValuesNonFiniteTest", members: ["single", "vector", "count"].map(name => [be.ATTR, name, be.PERSIST]) })(Stored);
  const source = new Stored();
  source.single = NaN;
  source.vector[1] = -Infinity;
  const writer = new GraphWriter(), options = { full: true, typeTags: false };
  assert.equal(writer.WriteObjectToString(source, options), '{"single":"NaN","vector":[0,"-Infinity",0],"count":0}');
  const values = writer.WriteObject(source, options);
  assert.ok(Number.isNaN(values.single), "the writer is back in values after a JSON write");
  assert.deepEqual(values.vector, [0, -Infinity, 0]);
  assert.equal(GraphWriter.stringifyJSON({ wide: 2n ** 60n }), '{"wide":"1152921504606846976"}');
  assert.deepEqual(GraphReader.parseJSON('{"a":[1]}'), { a: [1] });
});

test("full output makes no comparison instance and refuses legacy selection options", () =>
{
  let builds = 0;
  class Settings extends IRoot { constructor() { super(); builds++; } plain = 2; writable = 3; readOnly = 4; }
  for (const key of ["plain", "writable", "readOnly"]) meta.decorateField(Settings, key, type.int32);
  be.define({ name: "ValuesWriterOptionsTest", members: [[be.ATTR, "writable", be.PERSIST], [be.ATTR, "readOnly", be.READ]] })(Settings);
  const source = new Settings(), writer = new GraphWriter(), before = builds;
  const options = { full: true, typeTags: false };
  assert.deepEqual(writer.WriteObject(source, options), { writable: 3 });
  // Carbon creates one regardless (IRootWriter.cpp:25-30); with skipDefaults off nothing compares, so ours makes none.
  assert.equal(builds, before, "no comparison instance with skipDefaults off");
  assert.throws(() => writer.WriteObject(source, { ...options, roundTrip: true }), /caller migration/);
  assert.throws(() => writer.WriteObject(source, { ...options, persistOnly: false }), /caller migration/);
});

test("wrapped math values fill existing storage through inherited member dispatch", () =>
{
  class Wrapped extends IRoot { vector = Float32Array.of(0, 0, 0); }
  meta.decorateField(Wrapped, "vector", type.vec3.wrapped("TriVector"));
  be.define({ name: "ValuesWrappedTest", members: [[be.ATTR, "vector", be.PERSIST]] })(Wrapped);
  let held;
  const reader = new GraphReader();
  const value = reader.CreateObject({ _type: "ValuesWrappedTest", vector: [1, 2, 3] }, null,
    { onCreated: object => { held = object.vector; } });
  assert.equal(value.vector, held);
  assert.deepEqual(value.vector, Float32Array.of(1, 2, 3));
  assert.deepEqual(new GraphWriter().WriteObject(value).vector, [1, 2, 3]);
  assert.throws(() => reader.CreateObject({ _type: "ValuesWrappedTest", vector: [1, 2] }), /Expected 3/);
});

test("packed record population appends to constructor storage as native Red does", () =>
{
  class Row { value = 0; }
  meta.decorateField(Row, "value", meta.struct.UINT32_1(0));
  meta.struct.define({ size: 4 })(Row);
  meta.define({ name: "ValuesSeededRowTest" })(Row);
  class Root extends IRoot { rows = new BlueStructureList(Row); constructor() { super(); this.rows.Append(Object.assign(new Row(), { value: 9 })); } }
  meta.decorateField(Root, "rows", type.structList("ValuesSeededRowTest"));
  be.define({ name: "ValuesSeededRootTest", members: [[be.ATTR, "rows", be.PERSIST]] })(Root);
  const source = new Root();
  source.rows.Clear();
  source.rows.Append(Object.assign(new Row(), { value: 3 }));
  const native = new YamlReader().CreateObjectFromString(new YamlWriter().WriteObjectToString(source));
  const values = new GraphReader().CreateObject(new GraphWriter().WriteObject(source));
  assert.deepEqual(native.rows.map(row => row.value), [9, 3]);
  assert.deepEqual(values.rows, native.rows);
});

test("explicit Values doors delegate to Blue and reject unsupported legacy creation modes", () =>
{
  const result = CjsGraph.fromValues(Value, { second: 22, first: 17 });
  assert.equal(result.constructor, Value);
  assert.deepEqual(CjsGraph.getValues(result), new GraphWriter().WriteObject(result));
  assert.throws(() => CjsGraph.fromValues(Value, {}, { valuesMode: true }), /caller migration/);
  assert.throws(() => CjsGraph.fromValues(Value, {}, { importContext: {} }), /caller migration/);
});

test("pointer writes retain native temporary ownership for definitions, aliases and failures", () =>
{
  const calls = [];
  class Node extends IRoot
  {
    child = null;
    other = null;
    label = "default";
    Lock() { calls.push([this.label, "lock"]); }
    Unlock() { calls.push([this.label, "unlock"]); }
  }
  for (const key of ["child", "other"]) meta.decorateField(Node, key, type.object.ref("ValuesPointerScopeTest"));
  be.define({ name: "ValuesPointerScopeTest", inherit: [IRoot], members:
    ["child", "other"].map(key => [be.ATTR, key, be.PERSIST]) })(Node);
  const root = new Node(), child = new Node();
  root.label = "root"; child.label = "child";
  root.child = root.other = child;
  new YamlWriter().WriteObjectToString(root);
  const native = calls.splice(0);
  new GraphWriter().WriteObject(root);
  assert.deepEqual(calls.splice(0), native);
  assert.deepEqual(native.filter(call => call[0] === "child"),
    [["child", "lock"], ["child", "unlock"], ["child", "lock"], ["child", "unlock"]]);
  const failure = new Error("pointer failure");
  class NativeFailure extends YamlWriter { _WriteIRoot__Reference() { throw failure; } }
  class ValuesFailure extends GraphWriter { _WriteIRoot__Reference() { throw failure; } }
  const writer = new ValuesFailure();
  writer._options = {};
  assert.throws(() => new NativeFailure()._WriteIRoot__Pointer(child), error => error === failure);
  const nativeFailure = calls.splice(0);
  assert.throws(() => writer._WriteIRoot__Pointer(child), error => error === failure);
  assert.deepEqual(calls.splice(0), nativeFailure);
  assert.deepEqual(nativeFailure, [["child", "lock"], ["child", "unlock"]]);
});

test("dictionary population skips nulls and writes a persisted property back as native Red does", () =>
{
  class Owner extends IRoot
  {
    _items = new Map([["retained", new Value()]]);
    writes = 0;
    get items() { return this._items; }
    set items(value) { this.writes++; this._items = value; }
  }
  meta.decorateField(Owner, "items", type.map({ kind: "rootRef", className: "ValuesReaderTest" }));
  be.define({ name: "ValuesDictPropertyTest", members: [[be.PROP_PERSISTED, "items"]] })(Owner);
  const native = new YamlReader().CreateObjectFromString("type: ValuesDictPropertyTest\nitems: [retained, null, missing, null, added, {type: ValuesReaderTest, first: 21}]\n");
  const graph = new GraphReader().CreateObject({ _type: "ValuesDictPropertyTest",
    items: { retained: null, missing: null, added: { _type: "ValuesReaderTest", first: 21 } } });
  assert.deepEqual([...graph.items.keys()], [...native.items.keys()]);
  assert.equal(graph.items.get("retained").first, 7);
  assert.equal(graph.items.get("added").first, 21);
  assert.equal(graph.writes, native.writes);
  assert.equal(graph.writes, 1);
});

test("IList uses native Insert dispatch and leaves notifications detached after a read failure", () =>
{
  const calls = [];
  class Observer extends IListNotify { OnListModified(event) { calls.push(["notify", event]); } }
  const observer = new Observer();
  let latest;
  class Owner extends IRoot
  {
    items = new BlueList(Value, { className: "ValuesReaderTest" });
    constructor()
    {
      super(); latest = this; this.items.SetNotify(observer);
      const insert = this.items.Insert;
      this.items.Insert = function (index, value) { calls.push(["insert", index]); return insert.call(this, index, value); };
      this.items.Append = () => assert.fail("Red calls Insert, not Append");
    }
  }
  meta.decorateField(Owner, "items", type.list("ValuesReaderTest"));
  be.define({ name: "ValuesNativeListTest", members: [[be.ATTR, "items", be.PERSIST]] })(Owner);
  new YamlReader().CreateObjectFromString("type: ValuesNativeListTest\nitems: [null, {type: ValuesReaderTest, first: 21}]\n");
  const native = calls.splice(0);
  new GraphReader().CreateObject({ _type: "ValuesNativeListTest", items: [null, { _type: "ValuesReaderTest", first: 21 }] });
  assert.deepEqual(calls.splice(0), native);
  assert.ok(native.some(call => call[0] === "insert" && call[1] === -1));
  const original = Value.prototype.OnModified, failure = new Error("item callback failed");
  Value.prototype.OnModified = () => { throw failure; };
  try
  {
    assert.throws(() => new YamlReader().CreateObjectFromString("type: ValuesNativeListTest\nitems: [{type: ValuesReaderTest, first: 21}]\n"), error => error === failure);
    const nativeInfo = {}; latest.items.GetInfo(nativeInfo);
    assert.equal(nativeInfo.notify, null);
    assert.throws(() => new GraphReader().CreateObject({ _type: "ValuesNativeListTest", items: [{ _type: "ValuesReaderTest", first: 21 }] }), error => error === failure);
    const graphInfo = {}; latest.items.GetInfo(graphInfo);
    assert.equal(graphInfo.notify, nativeInfo.notify);
  }
  finally { Value.prototype.OnModified = original; }
});

test("an unknown member warns as Red does and is skipped; reserved keys are not members", t =>
{
  const warnings = [];
  t.mock.method(console, "warn", message => warnings.push(message));
  // Red's message; Red then reads the skipped value as the next name (CE-208), which a values bag cannot.
  new YamlReader().CreateObjectFromString("type: ValuesReaderTest\nfirst: 3\ninvalid: 2\n");
  const native = warnings.splice(0);
  assert.match(native[0], /Line \d+: Error handling attribute 'invalid' - skipping it$/);
  const object = new GraphReader().CreateObject({ _type: "ValuesReaderTest", invalid: 2, first: 3, _meta: {}, _guid: "g" });
  assert.equal(object.first, 3);
  assert.equal(object.invalid, undefined);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /:Error handling attribute 'invalid' - skipping it$/);
});

test("Initialize follows doInitialize alone, as Red: skipEvents does not stop it", () =>
{
  class Initialized extends IRoot
  {
    value = 0;
    Initialize() { events.push("initialize"); }
  }
  meta.decorateField(Initialized, "value", type.int32);
  be.define({ name: "ValuesSkipEventsInitializeTest", interfaces: [ IInitialize ], members: [ [be.ATTR, "value", be.PERSIST] ] })(Initialized);
  events.length = 0;
  new GraphReader().CreateObject({ _type: "ValuesSkipEventsInitializeTest", value: 1 }, null, { skipEvents: true });
  assert.deepEqual(events, ["initialize"]);
  events.length = 0;
  new GraphReader().CreateObject({ _type: "ValuesSkipEventsInitializeTest", value: 1 }, null, { skipEvents: true, skipInitialize: true });
  assert.deepEqual(events, []);
});

test("a non-finite scalar reaches a property's setter once, as 0, from every reader", () =>
{
  class Weighed extends IRoot
  {
    seen = [];
    _weight = 1;
    get weight() { return this._weight; }
    set weight(value) { this.seen.push(value); this._weight = value; }
  }
  meta.decorateField(Weighed, "weight", type.float32);
  be.define({ name: "ValuesSetterOnceTest", members: [[be.PROP_PERSISTED, "weight"]] })(Weighed);
  const reads = [
    new GraphReader().CreateObject({ _type: "ValuesSetterOnceTest", weight: NaN }),
    new GraphReader().CreateObjectFromString('{"_type":"ValuesSetterOnceTest","weight":"-Infinity"}'),
    new DictReader().CreateObject({ _type: "ValuesSetterOnceTest", weight: Infinity }),
    new YamlReader().CreateObjectFromString("type: ValuesSetterOnceTest\nweight: nan\n")
  ];
  for (const object of reads) assert.deepEqual(object.seen, [0]);
  assert.throws(() => new GraphReader().CreateObject({ _type: "ValuesSetterOnceTest", weight: "NaN" }), /Invalid value/, "values take no text");
  assert.throws(() => new DictReader().CreateObject({ _type: "ValuesSetterOnceTest", weight: "NaN" }), /Expected a float|Invalid value/);
  assert.deepEqual(new GraphReader().CreateObject({ _type: "ValuesSetterOnceTest", weight: 2.5 }).seen, [2.5]);
});

test("a double array and a values container's float items read as 0 from Graph and Dict alike", () =>
{
  class Wide extends IRoot { wide = new Float64Array(3); }
  meta.decorateField(Wide, "wide", type.vec3d);
  be.define({ name: "ValuesWideTest", members: [[be.ATTR, "wide", be.PERSIST]] })(Wide);
  assert.deepEqual(new GraphReader().CreateObjectFromString('{"_type":"ValuesWideTest","wide":[0,0,"-Infinity"]}').wide, Float64Array.of(0, 0, 0));
  assert.deepEqual(new GraphReader().CreateObject({ _type: "ValuesWideTest", wide: [ 0, NaN, 0 ] }).wide, Float64Array.of(0, 0, 0));
  assert.deepEqual(new DictReader().CreateObject({ _type: "ValuesWideTest", wide: [ 0, NaN, 0 ] }).wide, Float64Array.of(0, 0, 0));

  const bag = { _type: "ValuesContainersTest", numbers: [ 1, NaN ], curves: { a: [ 2, Infinity ] }, value: 3 };
  for (const read of [ new GraphReader().CreateObject(bag), new DictReader().CreateObject(bag) ])
  {
    assert.deepEqual(read.numbers, [ 1, 0 ]);
    assert.deepEqual(read.curves.get("a"), [ 2, 0 ]);
  }
  assert.ok(Number.isNaN(bag.numbers[1]), "the caller's bag is not changed");
});

test("a Graph file writes float64, vec3d and wrapped members' non-finite numbers as text", () =>
{
  class Mixed extends IRoot { twice = 0; wide = new Float64Array(3); vector = Float32Array.of(0, 0, 0); }
  meta.decorateField(Mixed, "twice", type.float64);
  meta.decorateField(Mixed, "wide", type.vec3d);
  meta.decorateField(Mixed, "vector", type.vec3.wrapped("TriVector"));
  be.define({ name: "ValuesMixedNonFiniteTest", members: ["twice", "wide", "vector"].map(name => [be.ATTR, name, be.PERSIST]) })(Mixed);
  const source = new Mixed();
  source.twice = Infinity;
  source.wide[0] = NaN;
  source.vector[2] = -Infinity;
  const writer = new GraphWriter(), options = { full: true, typeTags: false };
  assert.equal(writer.WriteObjectToString(source, options), '{"twice":"Infinity","wide":["NaN",0,0],"vector":[0,0,"-Infinity"]}');
  const values = writer.WriteObject(source, options);
  assert.equal(values.twice, Infinity);
  assert.deepEqual(values.wide, [ NaN, 0, 0 ]);
  assert.deepEqual(values.vector, [ 0, 0, -Infinity ]);
});

test("each door sets its own format, so a read or write after a JSON one, or after its early throw, is values", () =>
{
  const reader = new GraphReader(), writer = new GraphWriter();
  reader.CreateObjectFromString('{"_type":"ValuesContainersTest","value":"NaN"}');
  assert.throws(() => reader.CreateObject({ _type: "ValuesContainersTest", value: "NaN" }), /Invalid value/);
  assert.throws(() => reader.CreateObjectFromString("{}", null, { valuesMode: true }), /caller migration/);
  assert.throws(() => reader.CreateObject({ _type: "ValuesContainersTest", value: "-Infinity" }), /Invalid value/);

  class Single extends IRoot { single = NaN; }
  meta.decorateField(Single, "single", type.float32);
  be.define({ name: "ValuesDoorFormatTest", members: [[be.ATTR, "single", be.PERSIST]] })(Single);
  assert.throws(() => writer.WriteObjectToString(new Single(), { roundTrip: true }), /caller migration/);
  assert.ok(Number.isNaN(writer.WriteObject(new Single(), { full: true }).single));
});

test("no member may be declared with a reserved values key", () =>
{
  assert.deepEqual([ ...GRAPH_RESERVED_KEYS ], [ "_type", "_id", "_ref", "_meta", "_guid" ]);
  for (const name of GRAPH_RESERVED_KEYS)
  {
    class Reserved extends IRoot { [name] = 0; }
    meta.decorateField(Reserved, name, type.int32);
    assert.throws(() => be.define({ name: `ValuesReserved${name}Test`, members: [ [be.ATTR, name, be.PERSIST] ] })(Reserved),
      new RegExp(`member "${name}" is named with a values key the graph reserves`));
  }
});
