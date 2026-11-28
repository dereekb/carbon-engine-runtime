import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/global/blueexposure/VarEntry.js";
import { classRows } from "../support/classRows.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { Copier, DictReader } from "../../npm/dist/blue/index.js";
import { Tr2SamplerOverrideData, Tr2SamplerOverride, Tr2Effect } from "../../npm/dist/trinity/index.js";
import { Tr2SamplerStateAL } from "../../npm/dist/trinityal/index.js";
const { fieldRow, memberRows } = classRows(ClassInfo);

test("sampler records are plain native structs without query or model behavior", () =>
{
  for (const Type of [Tr2SamplerOverrideData, Tr2SamplerOverride])
  {
    assert.equal(Object.getPrototypeOf(Type.prototype), Object.prototype);
    assert.deepEqual([...exposedInterfaces(Type)], []);
    for (const method of ["SetValues", "UpdateValues", "OnEvent", "Initialize", "Traverse", "GetResources"])
      assert.equal(method in new Type(), false, Type.name + "." + method);
  }
});

test("sampler override record follows unsigned native structure fields and defaults", () =>
{
  const row = new Tr2SamplerOverride();
  const names = ["name", "addressU", "addressV", "addressW", "filter", "mipFilter", "lodBias", "maxMipLevel", "maxAnisotropy"];
  assert.deepEqual(memberRows(Tr2SamplerOverride).map(field => field.name), names);
  for (const field of memberRows(Tr2SamplerOverride))
    assert.equal(VarEntry.typeNameOf(field), field.name === "name" ? "string" : field.name === "lodBias" ? "float32" : "uint32");
  // The list persists every field of the record's structure definition (DictReader.cpp:559-652).
  assert.deepEqual(ClassInfo.getData(Tr2SamplerOverride).structureDefinition.map(field => field.name), names);
  assert.deepEqual(names.map(name => row[name]), ["", 1, 1, 1, 2, 2, 0, 0, 4]);
  assert.equal(fieldRow(Tr2SamplerOverride, "sampler"), null);
});

test("sampler data holds its AL sampler state as a plain field", () =>
{
  const row = new Tr2SamplerOverrideData(), members = memberRows(Tr2SamplerOverrideData);
  // Carbon exposes no member of this struct (Shader/Tr2Material.h:30-34), so sampler is a plain field, not a graph
  // member (graph plan § 5 item 17).
  assert.equal(members.some(field => field.name === "sampler"), false);
  assert.equal(row.registerIndex, 0);
  // Tr2SamplerStateAL sampler (Shader/Tr2Material.h:33), by value and invalid until created.
  assert.ok(row.sampler instanceof Tr2SamplerStateAL);
  assert.equal(row.sampler.IsValid(), false);
});

test("sampler declared reader and Copier preserve full unsigned authored values", () =>
{
  // A record is read and copied only through its list's owner.
  const effect = new Tr2Effect();
  new DictReader().ReadIRoot(effect, { samplerOverrides: [ { name: "Sampler", addressU: 0xffffffff, filter: 0xfffffffe, lodBias: 1.5 } ] });
  const row = effect.samplerOverrides[0];
  assert.equal(row.addressU, 0xffffffff);
  assert.equal(row.filter, 0xfffffffe);
  const copy = Copier.convertOptionsToCarbon({ allowedOrigins: ClassInfo.valuesOrigins }).CopyTo(effect).samplerOverrides[0];
  assert.equal(copy.addressU, 0xffffffff);
  assert.equal(copy.filter, 0xfffffffe);
  assert.equal(copy.lodBias, 1.5);
  copy.addressU = 3;
  assert.equal(row.addressU, 0xffffffff);
});

test("actual effect owner keeps signed scalar edits separate from native record types", context =>
{
  const effect = new Tr2Effect();
  const rebuild = context.mock.method(effect, "RebuildCachedDataInternal", () => {});
  assert.equal(effect.SetSamplerOverrides({ Sampler: { addressU: 0xffffffff, filter: "2" } }), true);
  const row = effect.samplerOverrides[0];
  assert.equal(row.constructor, Tr2SamplerOverride);
  assert.equal(row.addressU, -1, "held authored API coercion remains signed");
  assert.equal(row.filter, 2);
  assert.equal(rebuild.mock.callCount(), 1);
  assert.equal(effect.SetSamplerOverrides({ Sampler: { addressU: -1, filter: 2 } }), false);
  assert.equal(rebuild.mock.callCount(), 1);
  const replacement = new Tr2SamplerOverride();
  assert.equal(effect.SetSamplerOverrides({ Sampler: replacement }), true);
  assert.equal(effect.samplerOverrides[0], replacement);
  assert.equal(effect.SetSamplerOverrides({ Sampler: null }), true);
  assert.equal(effect.samplerOverrides.length, 0);
});

test("sampler authoring scalar conversions retain their established boundary", context =>
{
  const effect = new Tr2Effect();
  context.mock.method(effect, "RebuildCachedDataInternal", () => {});
  effect.SetSamplerOverrides({ Sampler: {
    name: 17, addressU: 0xffffffff, addressV: "3", addressW: undefined,
    filter: true, mipFilter: -2, lodBias: 1 / 3,
    maxMipLevel: -1, maxAnisotropy: "8"
  } });
  const row = effect.samplerOverrides[0];
  assert.deepEqual([
    row.name, row.addressU, row.addressV, row.addressW, row.filter,
    row.mipFilter, row.lodBias, row.maxMipLevel, row.maxAnisotropy
  ], ["17", -1, 3, 0, 1, -2, 1 / 3, 0xffffffff, 8]);
  effect.SetSamplerOverrides({ "17": { name: undefined, lodBias: Infinity, filter: null } });
  assert.equal(row.name, "");
  assert.equal(row.lodBias, 0);
  assert.equal(row.filter, null);
  assert.throws(() => effect.SetSamplerOverrides({ Bad: { unknown: 1 } }), /does not support field/);
  assert.throws(() => effect.SetSamplerOverrides({ Bad: { addressU: {} } }), /requires a scalar/);
});
