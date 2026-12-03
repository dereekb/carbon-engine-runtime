import assert from "node:assert/strict";
import test from "node:test";
import { IRoot } from "../../src/blue/exposure/IRoot.js";
import { GraphUpdater } from "../../src/blue/exposure/GraphUpdater.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";
import { memberFacts, type } from "../../src/global/blueexposure/type.js";
import { meta } from "../../src/global/blueexposure/meta.js";
import { be } from "../../src/global/blueexposure/index.js";

function row(kind, item = "float32")
{
  const facts = kind === "map" ? { kind, valueType: item } : { kind, itemType: item };
  return VarEntry.create__TypedMember(Object, "value", { role: "member", ...memberFacts(facts, "value") });
}

for (const kind of [ "array", "list", "map" ])
{
  test(`${kind}: JSON nonfinite elements use the item converter in both directions`, () =>
  {
    const entry = row(kind);
    const values = kind === "map" ? new Map([["a", NaN], ["b", Infinity], ["c", -Infinity], ["nil", null]]) : [NaN, Infinity, -Infinity, null];
    const json = kind === "map" ? { a: "NaN", b: "Infinity", c: "-Infinity", nil: null } : ["NaN", "Infinity", "-Infinity", null];
    const holder = { value: kind === "map" ? new Map() : [] }, storage = holder.value;
    assert.equal(entry.variable.ConvertFromJSON(entry, holder, "value", JSON.parse(JSON.stringify(json))), true);
    assert.equal(holder.value, storage);
    assert.deepEqual(holder.value, values);
    assert.deepEqual(JSON.parse(JSON.stringify(entry.variable.ConvertToJSON(entry, holder.value))), json);
    const bad = kind === "map" ? { a: "nan" } : ["nan"];
    assert.equal(entry.variable.ConvertFromJSON(entry, holder, "value", bad), false);
    assert.equal(entry.variable.ConvertFromValues(entry, { value: null }, "value", json), false);
    assert.equal(entry.variable.ConvertFromCarbon(entry, { value: null }, "value", json), false);
    const native = { value: null };
    assert.equal(entry.variable.ConvertFromValues(entry, native, "value", values), true);
    assert.deepEqual(native.value, values);
  });

  test(`${kind}: vector items retain storage and strings retain nonfinite-looking text`, () =>
  {
    const entry = row(kind, "vec3"), vector = new Float32Array(3);
    const holder = { value: kind === "map" ? new Map([["v", vector]]) : [vector] };
    const json = kind === "map" ? { v: ["NaN", 2, "Infinity"] } : [["NaN", 2, "Infinity"]];
    assert.equal(entry.variable.ConvertFromJSON(entry, holder, "value", json), true);
    assert.equal(kind === "map" ? holder.value.get("v") : holder.value[0], vector);
    assert.deepEqual(Array.from(vector), [NaN, 2, Infinity]);
    assert.deepEqual(entry.variable.ConvertToJSON(entry, holder.value), json);
    const strings = row(kind, "string"), text = kind === "map" ? { a: "NaN" } : ["NaN"];
    assert.equal(strings.variable.ConvertFromJSON(strings, holder, "value", text), true);
    assert.deepEqual(strings.variable.ConvertToJSON(strings, holder.value), text);
  });
}

class ContainerRoot extends IRoot
{
  array = [];
  list = [];
  map = new Map();
}
for (const key of [ "array", "list", "map" ]) meta.decorateField(ContainerRoot, key, type[key]("float32"));
be.define({ name: "JSONContainerRoot", members: [
  [be.ATTR, "array", be.PERSIST], [be.ATTR, "list", be.PERSIST], [be.ATTR, "map", be.PERSIST]
] })(ContainerRoot);

test("GraphUpdater JSON creation/update restores containers from actual stringified output", () =>
{
  const source = new ContainerRoot();
  source.array = [NaN, Infinity];
  source.list = [-Infinity, null];
  source.map.set("v", NaN);
  const json = JSON.parse(JSON.stringify(new GraphUpdater().GetValues(source, { target: "json" })));
  const copy = new GraphUpdater().FromValues(json, { target: "json", skipInitialize: true });
  assert.deepEqual(copy.array, source.array);
  assert.deepEqual(copy.list, source.list);
  assert.deepEqual(copy.map, source.map);
  assert.ok(new GraphUpdater().Update(copy, { array: ["-Infinity"] }, { target: "json" }));
  assert.deepEqual(copy.array, [-Infinity]);
});

test("nested containers dispatch JSON at every level", () =>
{
  const entry = row("array", { kind: "list", itemType: "float32" }), holder = { value: null };
  const json = [["NaN", "Infinity"], null, ["-Infinity"]];
  assert.equal(entry.variable.ConvertFromJSON(entry, holder, "value", json), true);
  assert.deepEqual(holder.value, [[NaN, Infinity], null, [-Infinity]]);
  assert.deepEqual(entry.variable.ConvertToJSON(entry, holder.value), json);
});
