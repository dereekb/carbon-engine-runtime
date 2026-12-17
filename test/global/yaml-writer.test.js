import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { parse } from "yaml";
import { be, meta, type } from "../../npm/dist/blue/exposure/index.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { blue, YamlWriter, BeObjectMetadata } from "../../npm/dist/blue/index.js";
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { ICustomPersist } from "../../npm/dist/blue/exposure/interfaces/ICustomPersist.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { BlueList } from "../../npm/dist/blue/exposure/BlueList.js";
import { bindListMember } from "../support/listMembers.js";


let serial = 0;
/**
 * Defines a test class: each field typed with its decorator and mapped by a READWRITE | PERSIST Carbon row, with the
 * rest of its bag.
 *
 * @param {Function} Constructor The class.
 * @param {Object<string, Function>} fields Each field's type decorator.
 * @param {object} [extra] More of the bag (interfaces, chainTo, or members that replace the fields' rows).
 * @returns {Function} The class.
 */
function register(Constructor, fields, extra = {})
{
  const members = [];
  for (const [ key, declared ] of Object.entries(fields))
  {
    meta.decorateField(Constructor, key, declared);
    members.push([ be.ATTR, key, be.READWRITE | be.PERSIST ]);
  }
  meta.define(Constructor, { name: "YamlWriterTest" + ++serial, members, ...extra });
  return Constructor;
}
const write = value => new YamlWriter().WriteObjectToString(value);

test("type first, persisted members only, defaults omitted with native tolerances", () => {
  class Root extends IRoot { a = 0; b = 0; integer = 0; hidden = 7; }
  register(Root, { a: type.float32, b: type.float64, integer: type.int32 });
  const root = new Root();
  root.a = 0.0000005;
  root.b = 0.0000000000005;
  root.integer = 8;
  assert.equal(write(root), `type: ${getRegisteredClassName(Root)}\ninteger: 8\n`);
});

test("registered factory defaults preserve YAML values and are not initialized", () => {
  let factoryCalls = 0, initialized = 0;
  class Root extends IRoot { value = 1; Initialize() { initialized++; } }
  register(Root, { value: type.int32 }, { interfaces: [ IInitialize ] });
  const name = getRegisteredClassName(Root), saved = blue.classes.GetClassRegistration(name);
  const root = new Root();
  try
  {
    blue.classes.UnregisterClasses([{ name }]);
    blue.classes.RegisterClasses([{ ...saved, createFn: () => {
      factoryCalls++;
      return Object.assign(new Root(), { value: 7 });
    } }]);
    const text = write(root);
    assert.equal(factoryCalls, 1);
    assert.equal(initialized, 0, "comparison defaults are not initialized");
    assert.equal(parse(text).value, 1, "a constructor default differing from the factory default must be written");
    assert.equal(new YamlReader().CreateObjectFromString(text).value, 1);
    const beforeWrite = initialized;
    assert.equal(write(Object.assign(new Root(), { value: 7 })), `type: ${name}\n`);
    assert.equal(initialized, beforeWrite);
  }
  finally
  {
    blue.classes.UnregisterClasses([{ name }]);
    blue.classes.RegisterClasses([saved]);
  }
  assert.equal(write(root), `type: ${name}\n`, "restoring registration restores ordinary constructor defaults");
});



test("native float precision, ties, negative zero, decimal integers and bool", () => {
  class Root extends IRoot { f = 1; d = 1; n = 1; i = 0; u = 0; big = 0n; ubig = 0n; yes = false; flags = 0; }
  register(Root, { f: type.float32, d: type.float64, n: type.float32, i: type.int32, u: type.uint32,
    big: type.int64, ubig: type.uint64, yes: type.boolean, flags: type.int32 });
  const root = Object.assign(new Root(), {
    f: 0.00390625, d: 1.12345678901234, n: -0, i: -2147483648, u: 4294967295,
    big: -9223372036854775808n, ubig: 18446744073709551615n, yes: true, flags: 13
  });
  const text = write(root);
  for (const line of ["f: 0.0039062", "d: 1.123456789012", "n: -0.0", "i: -2147483648",
    "u: 4294967295", "big: -9223372036854775808", "ubig: 18446744073709551615", "yes: 1", "flags: 13"])
  {
    assert.ok(text.includes(line + "\n"), line + " in " + text);
  }
  assert.equal(parse(text, { intAsBigInt: true }).ubig, root.ubig);
});

test("strings are double quoted, escaped, null-terminated and wide null remains null", () => {
  class Root extends IRoot { narrow = ""; wide = "default"; nil = "default"; }
  register(Root, { narrow: type.string, wide: type.wstring, nil: type.wstring });
  const root = Object.assign(new Root(), { narrow: 'yes: "value"\nnext\0ignored', wide: "Takahē 🐦", nil: null });
  const text = write(root);
  assert.match(text, /narrow: "yes: \\"value\\"\\nnext"/);
  assert.match(text, /\\u0113/);
  assert.match(text, /\\U0001F426/);
  assert.equal(parse(text).wide, root.wide);
  assert.equal(parse(text).nil, null);
});

test("wide strings stop at the native C-string boundary after their Unicode prefix", () =>
{
    class Root extends IRoot
    {
        wide = "";
    }
    register(Root, { wide: type.wstring });
    const root = new Root();
    root.wide = "Takahē 🐦\0ignored";
    const text = write(root);
    assert.equal(parse(text).wide, "Takahē 🐦");
    assert.match(text, /\\u0113/);
    assert.match(text, /\\U0001F426/);
});

test("second sight anchors preserve sharing and cycles; fresh writes restart IDs", () => {
  class Leaf extends IRoot { value = 0; parent = null; }
  class Root extends IRoot { left = null; right = null; items = new BlueList(); constructor() { super(); bindListMember(this.items, Root, "items"); } }
  register(Leaf, { value: type.int32, parent: type.rootRef() });
  register(Root, { left: type.rootRef(), right: type.rootRef(), items: type.list("IRoot") });
  const root = new Root(), leaf = new Leaf();
  leaf.value = 9; leaf.parent = root;
  root.left = leaf; root.right = leaf; root.items.Append(leaf);
  const writer = new YamlWriter(), text = writer.WriteObjectToString(root);
  assert.match(text, /&ID0/);
  assert.match(text, /&ID1/);
  const raw = parse(text);
  assert.equal(raw.left, raw.right);
  assert.equal(raw.left.parent, raw);
  assert.equal(raw.items[0], raw.left);
  assert.equal(writer.WriteObjectToString(root), text);
  // Carbon emits ancestor aliases but registers anchors only after reading members.
  assert.throws(() => new YamlReader().CreateObjectFromString(text), /hasn't been previously defined/);
  leaf.parent = null;
  const restored = new YamlReader().CreateObjectFromString(write(root));
  assert.equal(restored.left, restored.right);
  assert.equal(restored.items[0], restored.left);
  assert.equal(restored.items.length, 1);
});

test("metadata output preserves the actual store and reader restoration", () => {
  class Root extends IRoot {}
  register(Root, {});
  const root = new Root();
  BeObjectMetadata.Set(root, "typeID", "42");
  BeObjectMetadata.Set(root, "nodePosition", "1,2");
  BeObjectMetadata.Set(root, "privatePath", "private-authoring-location");
  const text = write(root);
  assert.deepEqual(parse(text).__bluemetadata__, { typeID: "42", nodePosition: "1,2", privatePath: "private-authoring-location" });
  assert.equal(BeObjectMetadata.Get(root, "privatePath"), "private-authoring-location");
  const restored = new YamlReader().CreateObjectFromString(text);
  assert.equal(BeObjectMetadata.Get(restored, "typeID"), "42");
  assert.equal(BeObjectMetadata.Get(restored, "privatePath"), "private-authoring-location");
});

test("float vectors and matrix storage are flat flow sequences without changing inputs", () => {
  class Root extends IRoot { vector = new Float32Array(3); matrix = new Float32Array(16); }
  register(Root, { vector: type.vec3,
    matrix: type.mat4 });
  const root = new Root();
  root.vector.set([0.25, 0.5, 1]);
  root.matrix[0] = 1;
  const text = write(root);
  assert.match(text, /vector: \[0\.25, 0\.5, 1\.0\]/);
  assert.equal(parse(text).matrix.length, 16);
  assert.deepEqual(root.vector, new Float32Array([0.25, 0.5, 1]));
});

test("structure lists retain definition codes, offsets, order and typed rows", () => {
  class Row { time = 0; value = 0; }
  meta.decorateField(Row, "time", meta.struct.FLOAT32_1(0));
  meta.decorateField(Row, "value", meta.struct.UINT32_1(4));
  meta.struct.define({ size: 8 })(Row);
  meta.define(Row, { name: "YamlWriterStructRow" });
  class Root extends IRoot { rows = new BlueStructureList(Row); }
  register(Root, { rows: type.structList("YamlWriterStructRow") });
  const root = new Root();
  root.rows.push(Object.assign(new Row(), { time: 0.25, value: 4294967295 }));
  const raw = parse(write(root));
  assert.deepEqual(raw.rows.structure, [["time", 4, 0], ["value", 10, 4]]);
  assert.deepEqual(raw.rows.items, [[0.25, 4294967295]]);
});

test("mapped binary persistence writes and releases buffers without native ancestry", () => {
  class Root extends IRoot
  {
    binary = Uint8Array.of(1, 2, 3);
    releases = 0;
    GetWriteBufferAndSize(name) { assert.equal(name, "binary"); return this.binary; }
    ReleaseWriteBuffer(buffer) { assert.equal(buffer, this.binary); this.releases++; }
  }
  meta.decorateField(Root, "binary", type.uint8Array);
  register(Root, {}, { interfaces: [ ICustomPersist ], members: [
    [ be.ATTR_BINARY, "binary" ]
  ] });
  const root = new Root();
  assert.equal(BeClasses.DynamicCast(root, ICustomPersist), null, "interface exposure does not imply a native base");
  assert.equal(parse(write(root)).binary, "AQID");
  assert.equal(root.releases, 1);
  root.binary = new Uint8Array(0);
  assert.equal(parse(write(root)).binary, undefined);
  assert.equal(root.releases, 1, "Carbon does not release empty buffers");
  root.binary = Uint8Array.of(1);
  assert.throws(() => write(root), /one-byte binary/);
  assert.equal(root.releases, 2, "a failed nonempty block still releases its buffer");
  root.binary = Uint8Array.of(1, 2);
  assert.equal(parse(write(root)).binary, "AQI=");
  assert.equal(root.releases, 3);
});

test("binary persistence follows an explicit exposure chain", () => {
  class Parent extends IRoot
  {
    binary = Uint8Array.of(4, 5, 6);
    releases = 0;
    GetWriteBufferAndSize() { return this.binary; }
    ReleaseWriteBuffer(buffer) { assert.equal(buffer, this.binary); this.releases++; }
  }
  register(Parent, {}, { interfaces: [ ICustomPersist ] });
  class Child extends Parent {}
  meta.decorateField(Child, "binary", type.uint8Array);
  register(Child, {}, { chainTo: Parent, members: [
    [ be.ATTR_BINARY, "binary" ]
  ] });
  const child = new Child();
  assert.equal(parse(write(child)).binary, "BAUG");
  assert.equal(child.releases, 1);
});

test("standalone binary writes initialize canonical QI without loading domain services", () => {
  const writerURL = new URL("../../npm/dist/blue/formats/yaml/YamlWriter.js", import.meta.url).href;
  const schemaURL = new URL("../../npm/dist/blue/exposure/index.js", import.meta.url).href;
  const persistURL = new URL("../../npm/dist/blue/exposure/interfaces/ICustomPersist.js", import.meta.url).href;
  const rootURL = new URL("../../npm/dist/blue/exposure/IRoot.js", import.meta.url).href;
  const probe = spawnSync(process.execPath, ["--input-type=module", "--eval", `
    import assert from "node:assert/strict";
    import { registerHooks } from "node:module";
    registerHooks({ load(url, context, nextLoad) {
      if (/\\/(?:src|dist)\\/(?:audio|character|trinity|trinityal|sof)\\//.test(url)) throw new Error("Unexpected domain import: " + url);
      return nextLoad(url, context);
    } });
    for (const name of ["fetch", "setTimeout", "setInterval", "requestAnimationFrame"]) {
      globalThis[name] = () => { throw new Error("Unexpected startup: " + name); };
    }
    const { YamlWriter } = await import(process.argv[1]);
    const { be, meta, type } = await import(process.argv[2]);
    const { ICustomPersist } = await import(process.argv[3]);
    const { IRoot } = await import(process.argv[4]);
    for (const native of [false, true]) {
      class Root extends (native ? ICustomPersist : IRoot) {
        bytes = Uint8Array.of(1, 2, 3);
        releases = 0;
        GetWriteBufferAndSize() { return this.bytes; }
        ReleaseWriteBuffer(buffer) { assert.equal(buffer, this.bytes); this.releases++; }
      }
      meta.decorateField(Root, "bytes", type.uint8Array);
      meta.define(Root, { name: "StandaloneBinaryWriter" + native, interfaces: [ ICustomPersist ], members: [
        [ be.ATTR_BINARY, "bytes" ]
      ] });
      const value = new Root();
      assert.match(new YamlWriter().WriteObjectToString(value), /bytes: AQID/);
      assert.equal(value.releases, 1);
    }
  `, writerURL, schemaURL, persistURL, rootURL], { encoding: "utf8" });
  assert.equal(probe.status, 0, probe.stderr || probe.stdout);
});

test("binary blocks release nonempty buffers, reproduce empty and one-byte quirks", () => {
  class Root extends IRoot {}
  register(Root, {});
  class BinaryWriter extends YamlWriter {
    bytes = new Uint8Array([1, 2, 3]);
    releases = 0;
    _WriteMembers() {
      this._WriteBinaryBlock({
        GetWriteBufferAndSize: () => this.bytes,
        ReleaseWriteBuffer: buffer => { assert.equal(buffer, this.bytes); ++this.releases; }
      }, "binary");
    }
  }
  const writer = new BinaryWriter();
  assert.equal(parse(writer.WriteObjectToString(new Root())).binary, "AQID");
  assert.equal(writer.releases, 1);
  writer.bytes = new Uint8Array(0);
  assert.equal(parse(writer.WriteObjectToString(new Root())).binary, undefined);
  assert.equal(writer.releases, 1);
  writer.bytes = new Uint8Array([1]);
  assert.throws(() => writer.WriteObjectToString(new Root()), /one-byte binary/);
  assert.equal(writer.releases, 2);
  writer.bytes = new Uint8Array([1, 2]);
  assert.equal(parse(writer.WriteObjectToString(new Root())).binary, "AQI=");
});

test("stream entry writes UTF-8 bytes through Carbon's Write contract", () => {
  class Root extends IRoot { name = ""; }
  register(Root, { name: type.string });
  const root = Object.assign(new Root(), { name: "stream" });
  let output;
  new YamlWriter().WriteObjectToStream(root, { Write(bytes, size) {
    assert.equal(bytes.byteLength, size); output = new TextDecoder().decode(bytes); return size;
  } });
  assert.equal(output, write(root));
});

test("embedded defaults use the parent's instance", () => {
  class Child extends IRoot { value = 0; }
  register(Child, { value: type.int32 });
  class Root extends IRoot { child = Object.assign(new Child(), { value: 3 }); }
  register(Root, { child: type.object.embed(getRegisteredClassName(Child)) });
  const root = new Root();
  assert.deepEqual(parse(write(root)).child, { type: getRegisteredClassName(Child) });
});


test("native matrix and percent-g helpers retain their distinct sequence shapes", () => {
  class Root extends IRoot {}
  register(Root, {});
  class HelperWriter extends YamlWriter {
    _WriteMembers() {
      this._WriteMemberName("matrix");
      this._WriteFloatMatrix(new Float32Array([1, 2, 3, 4]), 2, 2);
      this._WriteMemberName("packed");
      this._WriteFloatSequence(new Float32Array([0.00001, 1000000, 1.25, -0, 0.0009765625]), 5);
      this._WriteMemberName("byte");
      this._WriteInt8(255);
      this._WriteMemberName("short");
      this._WriteInt16(65535);
    }
  }
  const text = new HelperWriter().WriteObjectToString(new Root());
  assert.deepEqual(parse(text).matrix, [[1, 2], [3, 4]]);
  assert.match(text, /packed: \[1e-05, 1e\+06, 1\.25, -0, 0\.000976562\]/);
  assert.equal(parse(text).byte, -1);
  assert.equal(parse(text).short, -1);
});

test("native NaN-array default and short-stream-write quirks remain observable", () => {
  class Root extends IRoot { value = new Float32Array(2); }
  register(Root, { value: type.vec2 });
  const root = new Root();
  root.value[0] = NaN;
  assert.equal(parse(write(root)).value, undefined, "BlueVariable's >= test treats a NaN difference as equal");
  assert.doesNotThrow(() => new YamlWriter().WriteObjectToStream(root, { Write() { return 0; } }));
});
