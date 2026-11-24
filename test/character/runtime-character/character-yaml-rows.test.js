import assert from "node:assert/strict";
import test from "node:test";
import { meta, type } from "../../../npm/dist/global/blueexposure/index.js";
import { normalizeCharacterYamlValues } from "../../../npm/dist/character/formats/yaml.js";

class CharacterYamlRowItem
{
    index = 0;
    label = "";
    tint = new Float32Array(4);
}
meta.decorateField(CharacterYamlRowItem, "index", type.int32);
meta.decorateField(CharacterYamlRowItem, "label", type.string);
meta.decorateField(CharacterYamlRowItem, "tint", type.vec4);
meta.define(CharacterYamlRowItem, { name: "CharacterYamlRowItem", members: [
    [meta.ATTR, "index", meta.PERSIST], [meta.ATTR, "label", meta.PERSIST], [meta.ATTR, "tint", meta.PERSIST]
] });

class CharacterYamlRowOwner
{
    items = [];
    byName = {};
    selected = null;
}
meta.decorateField(CharacterYamlRowOwner, "items", type.list(CharacterYamlRowItem));
meta.decorateField(CharacterYamlRowOwner, "byName", type.map(CharacterYamlRowItem));
meta.decorateField(CharacterYamlRowOwner, "selected", type.object.ref(CharacterYamlRowItem));
meta.define(CharacterYamlRowOwner, { name: "CharacterYamlRowOwner", members: [
    [meta.ATTR, "items", meta.PERSIST], [meta.ATTR, "byName", meta.PERSIST], [meta.ATTR, "selected", meta.PERSIST]
] });

const forms = {
    CharacterYamlRowOwner: { items: { keyed: "index" } },
    CharacterYamlRowItem: { colors: ["tint"] }
};

test("character YAML normalizes keyed records and nested list, map and reference values", () =>
{
    const record = { label: null, colors: [[0.25, 0.5, 0.75]] };
    const source = { items: { "12": record }, byName: { selected: record }, selected: record };
    const before = structuredClone(source);
    const values = normalizeCharacterYamlValues(CharacterYamlRowOwner, source, forms);
    const expected = { label: "", tint: [0.25, 0.5, 0.75, 1] };
    assert.deepEqual(values.items, [{ ...expected, index: 12 }]);
    assert.deepEqual(values.byName, { selected: expected });
    assert.deepEqual(values.selected, expected);
    assert.deepEqual(source, before, "source values are not rewritten in place");
});

test("character YAML preserves references and refuses noncanonical integer keys", () =>
{
    const reference = { _ref: "selected" };
    const values = normalizeCharacterYamlValues(CharacterYamlRowOwner, { items: null, selected: reference, byName: null }, {});
    assert.deepEqual(values.items, []);
    assert.equal(values.selected, reference);
    assert.equal(values.byName, null);
    assert.throws(() => normalizeCharacterYamlValues(CharacterYamlRowOwner, { items: { "02": {} } }, forms), /keyed by a whole number/);
});
