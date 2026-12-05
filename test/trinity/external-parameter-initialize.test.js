// Tr2ExternalParameter resolves its destination only in Initialize (Tr2ExternalParameter.cpp:43-109). Its setters only
// assign (Tr2ExternalParameter.cpp:122-135), and GetValue and SetValue fail on an invalid parameter without initializing
// it (Tr2ExternalParameter.cpp:137-193).
import assert from "node:assert/strict";
import test from "node:test";
import "../../npm/dist/blue/index.js";
import { Tr2ExternalParameter, Tr2FloatParameter } from "../../npm/dist/trinity/index.js";

function floatParameter(value)
{
  const parameter = new Tr2FloatParameter();
  parameter.value = value;
  return parameter;
}

function externalTo(destination)
{
  const external = new Tr2ExternalParameter();
  external.SetName("power");
  external.SetDestinationObject(destination);
  external.SetDestinationAttribute("value");
  return external;
}

test("a setter does not make the parameter valid", () =>
{
  const external = externalTo(floatParameter(1));
  assert.equal(external.IsValid(), false);
  assert.equal(external.valid, false);
  assert.equal(external.GetDestinationEntry(), null);
  assert.equal(external.GetDestination(), null);
});

test("GetValue and SetValue on an uninitialized parameter fail without initializing it", () =>
{
  const destination = floatParameter(1);
  const external = externalTo(destination);
  assert.throws(() => external.GetValue(), { message: "invalid binding" });
  assert.equal(external.IsValid(), false);
  assert.throws(() => external.SetValue(2), { message: "invalid binding" });
  assert.equal(external.IsValid(), false);
  assert.equal(destination.value, 1);
});

test("Initialize makes the parameter valid", () =>
{
  const destination = floatParameter(1);
  const external = externalTo(destination);
  assert.equal(external.Initialize(), true);
  assert.equal(external.IsValid(), true);
  assert.equal(external.GetDestinationEntry().name, "value");
  assert.equal(external.GetValue(), 1);
  assert.equal(external.SetValue(2), true);
  assert.equal(destination.value, 2);
});

test("a setter after Initialize leaves the parameter on the destination Initialize resolved", () =>
{
  // m_destination and m_notifyPtr are set only by Initialize (Tr2ExternalParameter.cpp:105-107).
  const original = floatParameter(1);
  const other = floatParameter(5);
  const external = externalTo(original);
  external.Initialize();
  external.SetDestinationObject(other);
  assert.equal(external.IsValid(), true);
  assert.equal(external.GetValue(), 1);
  external.SetValue(3);
  assert.equal(original.value, 3);
  assert.equal(other.value, 5);
});
