import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { IInitialize, INotify } from "../../npm/dist/blue/index.js";
import { Tr2Light, Tr2PointLight, Tr2SpotLight, Tr2TexturedPointLight, Tr2FactionLight, IEveInheritPropertiesOwner } from "../../npm/dist/trinity/index.js";

test("real chain point light reads into its embedded LightData and carries no values methods", () =>
{
  const values = JSON.parse(readFileSync(new URL("../support/pointLightAsset.json", import.meta.url), "utf8")).object;
  const flat = new DictReader().CreateObject(values);
  assert.equal(flat.radius, 6666);
  assert.deepEqual(Array.from(flat.color), values.color);
  assert.equal(flat.GetLightData().radius, flat.radius);
  assert.equal(Object.hasOwn(flat.GetValues(), "lightData"), false);
  // lightData is not a member: a strict values read naming it fails, and Carbon's reader throws on an
  // unknown attribute (IRootReader.cpp:57-69).
  assert.throws(() => Tr2PointLight.from({ lightData: { radius: values.radius } }, { isStrict: true }), /unknown key lightData for Tr2PointLight/);
  assert.throws(() => new DictReader().ReadIRoot(new Tr2PointLight(), { lightData: { radius: values.radius } }), /lightData/);
  assert.deepEqual(exposedInterfaces(Tr2Light), new Set([ExposureRoot, Tr2Light]));
  for (const Type of [Tr2PointLight, Tr2SpotLight, Tr2TexturedPointLight])
    assert.deepEqual(exposedInterfaces(Type), new Set([ExposureRoot, Type, Tr2Light, IInitialize, INotify]));
  assert.deepEqual(exposedInterfaces(Tr2FactionLight), new Set([ExposureRoot, Tr2FactionLight, IEveInheritPropertiesOwner, Tr2Light, IInitialize, INotify]));
});
