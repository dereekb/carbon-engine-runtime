import test from "node:test";
import assert from "node:assert/strict";
import { meta, getSettings, SettingCategory, SettingApplies } from "../../src/global/blueexposure/meta.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { CjsSettings } from "../../src/trinity/core/CjsSettings.js";
import { TriSettingsRegistrar } from "../../src/trinity/core/TriSettingsRegistrar.js";

/** Runs the actual field decorator initializer after defining its static value. */
function decorate(Owner, key, value, name, extra = {})
{
  const initializers = [];
  meta.setting({ name, category: SettingCategory.DEBUGGING, ...extra })(undefined, {
    kind: "field", static: true, name: key,
    addInitializer(initializer)
    {
      initializers.push(initializer);
    }
  });
  Owner[key] = value;
  for (const initialize of initializers) initialize.call(Owner);
}

test("records made before acquisition replay once, then getters return the same owner without scanning", t =>
{
  class Early {}
  decorate(Early, "value", 4, "directEarlySetting");
  const records = getSettings().slice();
  const register = t.mock.method(CjsSettings.prototype, "RegisterSettingInfo");
  const settings = TriSettingsRegistrar.getSettings();
  assert.deepEqual(register.mock.calls.map(call => call.arguments[0]), records);
  assert.ok(register.mock.calls.every(call => call.this === settings));
  assert.equal(settings.GetValue("directEarlySetting"), 4);
  const find = t.mock.method(settings, "FindSetting");
  const count = register.mock.callCount();
  assert.equal(TriSettingsRegistrar.getSettings(), settings);
  assert.equal(TriSettingsRegistrar.getSettings(), settings);
  assert.equal(register.mock.callCount(), count);
  assert.equal(find.mock.callCount(), 0, "getSettings no longer scans registrations");
});

test("a late decorator applies held latest and falsy values without asking for settings again", () =>
{
  const settings = TriSettingsRegistrar.getSettings();
  const cases = [ [ "directFalse", true, false ], [ "directZero", 9, 0 ], [ "directEmpty", "initial", "" ] ];
  for (const [ name, initial, value ] of cases)
  {
    class Late {}
    settings.SetValue(name, initial);
    settings.SetValue(name, value);
    decorate(Late, "value", initial, name);
    assert.equal(Late.value, value);
    assert.equal(settings.GetValue(name), value);
    assert.equal(settings.GetDefault(name), initial);
    assert.equal(settings.FindSetting(name).owner, Late);
  }
});

test("late registration retains ClassInfo metadata captured before held-value application", () =>
{
  class LateMetadata {}
  meta.define({ name: "SettingsDirectLateMetadata" })(LateMetadata);
  const info = ClassInfo.exposeToBlue(LateMetadata);
  const settings = TriSettingsRegistrar.getSettings();
  settings.SetValue("directMetadata", 8);
  decorate(LateMetadata, "value", 2, "directMetadata");
  const record = getSettings().find(entry => entry.name === "directMetadata");
  assert.equal(info.settings.find(entry => entry.name === record.name), record);
  assert.equal(record.default, 2);
  assert.equal(LateMetadata.value, 8);
  assert.equal(settings.GetDefault(record.name), 2);
});

test("same-owner re-registration replaces metadata and retains registration order without replaying held values", () =>
{
  class Repeated {}
  meta.define({ name: "SettingsDirectRepeated" })(Repeated);
  const info = ClassInfo.exposeToBlue(Repeated);
  const settings = TriSettingsRegistrar.getSettings();
  settings.SetValue("directRepeated", 7);
  decorate(Repeated, "value", 1, "directRepeated");
  assert.equal(TriSettingsRegistrar.getSettings(), settings);
  assert.equal(settings.GetValue("directRepeated"), 7);
  const first = getSettings().find(entry => entry.name === "directRepeated");
  decorate(Repeated, "value", 3, "directRepeated", { user: true, applies: SettingApplies.CREATE });
  const second = getSettings().find(entry => entry.name === "directRepeated");
  assert.notEqual(second, first);
  assert.equal(second.sequence, first.sequence);
  assert.equal(info.settings.includes(first), false);
  assert.equal(info.settings.filter(entry => entry.name === "directRepeated").length, 1);
  assert.equal(info.settings.find(entry => entry.name === "directRepeated"), second);
  assert.equal(settings.GetSettingInfo("directRepeated").user, true);
  assert.equal(settings.GetSettingInfo("directRepeated").applies, SettingApplies.CREATE);
  assert.equal(settings.GetDefault("directRepeated"), 3);
  assert.equal(Repeated.value, 3, "the consumed hold is not applied twice");
});

test("explicit registrar registration uses the same acquired owner once", t =>
{
  const settings = TriSettingsRegistrar.getSettings();
  const register = t.mock.method(settings, "RegisterSettingInfo");
  const owner = { value: true };
  settings.SetValue("directExplicit", false);
  new TriSettingsRegistrar(owner, "value", { name: "directExplicit", category: SettingCategory.DEBUGGING });
  assert.equal(register.mock.callCount(), 1);
  assert.equal(register.mock.calls[0].this, settings);
  assert.equal(owner.value, false);
  assert.equal(settings.GetDefault("directExplicit"), true);
  assert.equal(TriSettingsRegistrar.getSettings(), settings);
  assert.equal(register.mock.callCount(), 1);
});

test("a rejected held conversion throws from the decorator without losing its captured default", () =>
{
  class Rejected {}
  const settings = TriSettingsRegistrar.getSettings();
  settings.SetValue("directRejected", "not a number");
  assert.throws(() => decorate(Rejected, "value", 5, "directRejected"), TypeError);
  assert.equal(Rejected.value, 5);
  assert.equal(settings.GetDefault("directRejected"), 5);
  assert.equal(getSettings().find(entry => entry.name === "directRejected").default, 5);
  settings.SetValue("directRejected", 6);
  decorate(Rejected, "value", 9, "directRejected");
  assert.equal(Rejected.value, 9, "successful existing conversion consumed the rejected hold");
});
