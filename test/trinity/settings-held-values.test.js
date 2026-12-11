import test from "node:test";
import assert from "node:assert/strict";
import { CjsSettings } from "../../npm/dist/blue/services/CjsSettings.js";
import { TriSettings } from "../../npm/dist/trinity/core/TriSettings.js";

function record(owner, name = "heldSetting")
{
  return { name, owner, key: "value", carbon: false, category: "debugging", backend: null,
    user: false, applies: "always", enum: null, values: null, default: owner.value, sequence: 0 };
}

test("a value supplied before registration reaches its owner without changing the default", () =>
{
  const settings = new CjsSettings();
  settings.SetValue("heldSetting", 7);
  const owner = { value: 1 };
  settings.RegisterSettingInfo(record(owner));
  assert.equal(owner.value, 7);
  assert.equal(settings.GetValue("heldSetting"), 7);
  assert.equal(settings.GetDefault("heldSetting"), 1);
});

test("held false, zero and empty string are applied", () =>
{
  for (const [ initial, supplied ] of [ [ true, false ], [ 1, 0 ], [ "initial", "" ] ])
  {
    const settings = new CjsSettings();
    settings.SetValue("heldSetting", supplied);
    const owner = { value: initial };
    settings.RegisterSettingInfo(record(owner));
    assert.equal(owner.value, supplied);
    assert.equal(settings.GetDefault("heldSetting"), initial);
  }
});

test("the latest supplied value is held independently by each settings owner", () =>
{
  const first = new CjsSettings();
  const second = new CjsSettings();
  first.SetValue("heldSetting", 2);
  first.SetValue("heldSetting", 3);
  second.SetValue("heldSetting", 4);
  const a = { value: 1 };
  const b = { value: 1 };
  first.RegisterSettingInfo(record(a));
  second.RegisterSettingInfo(record(b));
  assert.equal(a.value, 3);
  assert.equal(b.value, 4);
});

test("successful application consumes the held write rather than replaying it on registration", () =>
{
  const settings = new CjsSettings();
  settings.SetValue("heldSetting", 2);
  const owner = { value: 1 };
  settings.RegisterSettingInfo(record(owner));
  settings.SetValue("heldSetting", 3);
  const replacement = { value: 4 };
  settings.RegisterSettingInfo(record(replacement));
  assert.equal(owner.value, 3);
  assert.equal(replacement.value, 4);
  assert.equal(settings.GetValue("heldSetting"), 4);
});

test("held values use the registered setting's existing type check", () =>
{
  const settings = new CjsSettings();
  settings.SetValue("heldSetting", "wrong type");
  const owner = { value: 1 };
  assert.throws(() => settings.RegisterSettingInfo(record(owner)), TypeError);
  assert.equal(owner.value, 1);
});

test("held null and undefined do not invent a reset or numeric coercion", () =>
{
  for (const value of [ null, undefined ])
  {
    const settings = new CjsSettings();
    settings.SetValue("heldSetting", value);
    const owner = { value: 1 };
    assert.throws(() => settings.RegisterSettingInfo(record(owner)), TypeError);
    assert.equal(owner.value, 1);
  }
});

test("registered writes retain conversion and name validation", () =>
{
  const settings = new CjsSettings();
  const owner = { value: 1 };
  settings.RegisterSettingInfo(record(owner));
  settings.SetValue("heldSetting", 2);
  assert.equal(owner.value, 2);
  assert.throws(() => settings.SetValue("heldSetting", false), TypeError);
  assert.throws(() => settings.SetValue(1, 2), TypeError);
  assert.equal(owner.value, 2);
});

test("native TriSettings continues to reject unknown settings", () =>
{
  assert.throws(() => new TriSettings().SetValue("heldSetting", 2), RangeError);
});


test("a corrected registered write does not replay the rejected held value", () =>
{
  const settings = new CjsSettings();
  settings.SetValue("heldSetting", "wrong type");
  const owner = { value: 1 };
  assert.throws(() => settings.RegisterSettingInfo(record(owner)), TypeError);
  settings.SetValue("heldSetting", 2);
  const replacement = { value: 3 };
  assert.doesNotThrow(() => settings.RegisterSettingInfo(record(replacement)));
  assert.equal(owner.value, 2);
  assert.equal(replacement.value, 3);
});
