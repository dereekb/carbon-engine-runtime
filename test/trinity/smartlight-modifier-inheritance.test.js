import test from "node:test";
import assert from "node:assert/strict";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import { IRoot } from "../../npm/dist/blue/index.js";
import {
  IEveSmartLightGroupAttributeModifier as Contract,
  EveSmartLightBaseAttributeModifier as Base,
  EveSmartLightAttributeModifierBucket as Bucket,
  EveSmartLightAttributeModifierColor as Color,
  EveSmartLightAttributeModifierNoise as Noise,
  EveSmartLightAttributeModifierExpressionBucket as ExpressionBucket
} from "../../npm/dist/trinity/index.js";

// Carbon: IEveSmartLightGroupAttributeModifier.h:8-17 and the three concrete headers' first/second bases.
test("smart-light interface is stateless and concrete modifiers keep native bases and casts", () =>
{
  assert.equal(Object.getPrototypeOf(Contract.prototype), IRoot.prototype);
  const contract = new Contract();
  assert.equal(CjsGraph.cast(contract, Base), null);
  for (const key of ["active", "playTime", "activationOverLifetime", "_isChangingActivation"])
    assert.equal(key in contract, false, key);
  assert.equal(contract.ResetPlayTime, undefined);
  assert.doesNotThrow(() => contract.SetControllerVariable("x", 1));
  assert.doesNotThrow(() => contract.SetInheritProperties(null));
  assert.throws(() => contract.UpdateSyncronous({}, {}, 1), /must be implemented/);
  assert.throws(() => contract.ProcessAttributeModifier(null, null, null, null, 1), /must be implemented/);
  for (const Type of [Bucket, Color, Noise])
  {
    const value = new Type();
    assert.equal(Object.getPrototypeOf(Type.prototype), Base.prototype);
    assert.equal(CjsGraph.cast(value, Base), value);
    assert.equal(BeClasses.QueryThisInterface(value, Contract, Type), value);
  }
});

test("secondary optional methods preserve receiver, arguments and return", () =>
{
  for (const [name, Types, args] of [
    ["SetControllerVariable", [Bucket, Color, Noise], ["intensity", 0.25]],
    ["SetInheritProperties", [Noise], [[1, 2, 3]]]
  ])
  {
    const original = Contract.prototype[name], result = {};
    const calls = [];
    Contract.prototype[name] = function (...actual) { calls.push([this, actual]); return result; };
    try
    {
      for (const Type of Types)
      {
        const value = new Type();
        assert.equal(Object.hasOwn(Type.prototype, name), true);
        assert.equal(value[name](...args), result);
        assert.deepEqual(calls.pop(), [value, args]);
      }
    }
    finally { Contract.prototype[name] = original; }
  }
});

// Carbon: EveSmartLightBaseAttributeModifier.cpp:7-70. First-base construction precedes own fields.
test("stateful first-base defaults, activation and notifications survive composition", () =>
{
  const defaults = {
    lifeTimeFormula: 0, activationOverLifetime: null, activationValue: 1, playTime: 0,
    crossFadeDuration: 1, crossFadeIntensity: 1, perInstanceOffset: 0, attributeMultiplier: 1,
    startsActive: true, restartPlayTimeWhenInactive: true, finalAttributeMultiplier: 1,
    active: true, delayedActivation: 0, _isChangingActivation: false,
    _activationValuePreMapped: 1, _lastActivationTimeStamp: 0
  };
  for (const Type of [Bucket, Color, Noise])
  {
    const value = new Type();
    for (const [key, expected] of Object.entries(defaults)) assert.equal(value[key], expected, key);
    value.startsActive = false;
    assert.equal(value.Initialize(), true);
    assert.equal(value._isChangingActivation, true);
    assert.equal(value.activationValue, 0);
  }
  for (const Type of [Color, Noise])
  {
    const value = new Type();
    value.playTime = 7;
    value.active = false;
    assert.equal(value.OnModified("active"), true);
    assert.equal(value.playTime, 0);
    assert.equal(value._lastActivationTimeStamp, 0);
    assert.equal(value._isChangingActivation, true);
  }
  const first = new Color(), second = new Color();
  first.blendColor[0] = 0.5;
  assert.equal(second.blendColor[0], 0);
  const colors = [[0.1, 0.2, 0.3, 1]];
  first.SetInheritProperties(colors);
  first.useFactionColor = true;
  first.factionColor = 0;
  assert.deepEqual(Array.from(first.GetGroupColor()).map(x => Math.round(x * 10)), [1, 2, 3, 10]);
});

// Carbon: EveSmartLightAttributeModifierBucket.cpp:57-67 deliberately skips interface-only children.
test("bucket resets stateful children and skips stateless interface children", () =>
{
  const bucket = new Bucket(), child = new Noise(), stateless = new Contract();
  bucket.attributeModifiers.push(stateless, child);
  assert.equal(new Bucket().attributeModifiers.length, 0);
  child.playTime = 7;
  bucket.playTime = 9;
  assert.doesNotThrow(() => bucket.ResetPlayTime(false));
  assert.equal(child.active, false);
  assert.equal(child.playTime, 0);
  assert.equal(bucket.playTime, 9);
  assert.equal(bucket.active, true);
  bucket.active = false;
  bucket.ResetChildren(true);
  assert.equal(child.active, false);
});

test("bucket updates its first-base activation before child dispatch and preserves overrides", () =>
{
  const bucket = new Bucket(), child = new Noise(), calls = [];
  bucket.attributeModifiers.push(child);
  bucket.attributeMultiplier = 0.5;
  const context = { GetDeltaT() { return 0.25; } }, params = {};
  child.UpdateSyncronous = function (...args) { calls.push([this, ...args, bucket.playTime]); };
  bucket.UpdateSyncronous(context, params, 0.8);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], child);
  assert.equal(calls[0][1], context);
  assert.equal(calls[0][2], params);
  assert.ok(Math.abs(calls[0][3] - 0.32) < 1e-7);
  assert.equal(calls[0][4], 0.25);
  const expression = new ExpressionBucket();
  expression.attributeModifiers.push(new Bucket(), new Color(), new Noise());
  assert.doesNotThrow(() => expression.SetControllerVariable("intensity", 0.5));
});

test("exposure chain stays separate from JavaScript ancestry", () =>
{
  const bucket = ClassInfo.exposeToBlue(Bucket);
  assert.equal(bucket.parentClassInfo, null);
  assert.deepEqual(bucket.memberTable.map(row => row.name), [
    "name", "attributeModifiers", "attributeMultiplier", "active", "startsActive",
    "crossFadeDuration", "crossFadeIntensity", "activationValue", "finalAttributeMultiplier",
    // Content compatibility (non-carbon-extensions.md, "Smart-light content fields").
    "crossFadeCurve"
  ]);
  for (const Type of [Color, Noise])
  {
    const record = ClassInfo.exposeToBlue(Type);
    assert.equal(record.parentClassInfo, ClassInfo.exposeToBlue(Base));
    assert.ok(record.parentClassInfo.memberTable.some(row => row.name === "activationOverLifetime"));
  }
  assert.equal(new Bucket().activationOverLifetime, null);
});
