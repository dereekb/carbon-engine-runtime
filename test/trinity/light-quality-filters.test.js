// The light quality filters of trinity 7af65da0: EnumFilter (EnumFilter.h:13-60), the filter choosers
// (Tr2Light_Blue.cpp:8-31), LightData's lightingQuality/tags (Tr2Light.h:42,53; Tr2Light.cpp:25),
// the lights' lightingQuality/reflectionMode/scaleBrightness rows (*Light_Blue.cpp,
// EveSmartLightPointLight_Blue.cpp:25,38), and the render driver's lightingQuality
// (EveSpaceSceneRenderDriver_Blue.cpp:32-37,61,162-167).
import assert from "node:assert/strict";
import test from "node:test";
import {
  EnumFilter,
  EveSmartLightPointLight,
  EveSpaceSceneRenderDriver,
  LightData,
  Tr2FactionLight,
  Tr2Light,
  Tr2PointLight,
  Tr2SpotLight,
  Tr2TexturedPointLight,
  TriSettingsRegistrar
} from "../../npm/dist/trinity/index.js";
import { blue } from "../../npm/dist/blue/index.js";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import { TriSettingNames } from "../../npm/dist/global/consts/trinity.js";
import { LightingQuality, ReflectionQuality } from "../../npm/dist/trinity/core/lighting/enums.js";

// The filter choosers are declared with Tr2Light (Tr2Light.h:116-119).
const { LightingQualityFilter, ReflectionQualityFilter, ShadowQualityFilter } = Tr2Light;

const READWRITE_PERSIST = 0x013;
const READWRITE_PERSIST_NOTIFY = 0x017;
const READWRITE_ENUM = 0x203;

// Tr2Light_Blue.cpp:8-31.
const SHADOW_QUALITY_FILTER_CHOOSER = [
  [ "Low", 2, "Light casts shadow when shadow quality is Low." ],
  [ "High", 4, "Light casts shadow when shadow quality is High." ],
  [ "Raytraced", 8, "Light casts shadow when shadow quality is Raytraced." ]
];
const LIGHTING_QUALITY_FILTER_CHOOSER = [
  [ "Low", 1, "Active when lighting quality is Low." ],
  [ "Medium", 2, "Active when lighting quality is Medium." ],
  [ "High", 4, "Active when lighting quality is High." ]
];
const REFLECTION_QUALITY_FILTER_CHOOSER = [
  [ "Low", 2, "Active when reflection quality is Low." ],
  [ "Medium", 4, "Active when reflection quality is Medium." ],
  [ "High", 8, "Active when reflection quality is High." ],
  [ "Ultra", 16, "Active when reflection quality is Ultra." ]
];

test("EnumFilter sets and tests one bit per enum value in eight bits (EnumFilter.h:19-56)", () =>
{
  const empty = new EnumFilter();
  assert.equal(empty.filter, 0);
  assert.equal(empty.HasBit(0), false);

  const high = EnumFilter.create__Value(LightingQuality.HIGH);
  assert.equal(high.filter, 4);
  assert.equal(high.HasBit(LightingQuality.HIGH), true);
  assert.equal(high.HasBit(LightingQuality.LOW), false);

  assert.equal(high.Or__Value(LightingQuality.LOW).filter, 5);
  assert.equal(high.filter, 4, "operator| leaves the filter as it was");
  assert.equal(high.OrAssign(LightingQuality.MEDIUM).filter, 6);

  assert.equal(EnumFilter.allBits().filter, 0xff);
  assert.equal(new EnumFilter().Copy(high).filter, 6);
});

test("the filter choosers and LightingQuality register Carbon's keys and values", () =>
{
  for (const [ name, values, chooser ] of [
    [ "ShadowQualityFilter", ShadowQualityFilter, SHADOW_QUALITY_FILTER_CHOOSER ],
    [ "LightingQualityFilter", LightingQualityFilter, LIGHTING_QUALITY_FILTER_CHOOSER ],
    [ "ReflectionQualityFilter", ReflectionQualityFilter, REFLECTION_QUALITY_FILTER_CHOOSER ]
  ])
  {
    const info = blue.enums.GetEnumInfo(`trinity.${name}`);
    assert.equal(info.type, values, name);
    assert.equal(info.exposedName, name);
    assert.equal(info.exposure, 2);
    assert.deepEqual(info.chooser.map(item => [ item.name, item.value, item.description ]), chooser, name);
  }

  // EveSpaceSceneRenderDriver_Blue.cpp:32-37, 61.
  const info = blue.enums.GetEnumInfo("trinity.LightingQuality");
  assert.equal(info.type, LightingQuality);
  assert.deepEqual({ ...info.type }, { LOW: 0, MEDIUM: 1, HIGH: 2 });
  assert.deepEqual(info.chooser.map(item => [ item.name, item.value ]), [ [ "Low", 0 ], [ "Medium", 1 ], [ "High", 2 ] ]);
  assert.deepEqual({ ...ReflectionQuality }, { OFF: 0, LOW: 1, MEDIUM: 2, HIGH: 3, ULTRA: 4 });
  assert.equal(blue.enums.GetEnumInfo("trinity.ReflectionQuality").type, ReflectionQuality, "identity only; Carbon registers none");
});

test("LightData starts active under every lighting quality, casting and reflected under none, and copies by value", () =>
{
  const source = new LightData();
  assert.equal(source.lightingQuality.filter, 0xff, "AllBits (Tr2Light.cpp:25)");
  assert.equal(source.tags.reflects.filter, 0);
  assert.equal(source.castsShadows, Tr2Light.PerLightShadowSetting.DISABLED, "held as the shipped PerLightShadowSetting");

  source.lightingQuality.filter = 1;
  source.tags.reflects.filter = 16;
  const copy = new LightData().Copy(source);
  assert.notEqual(copy.lightingQuality, source.lightingQuality);
  assert.notEqual(copy.tags, source.tags);
  assert.deepEqual([ copy.lightingQuality.filter, copy.tags.reflects.filter ], [ 1, 16 ]);
});

test("scaleLightBrightnessByRadiusDefault is Carbon's setting and every light's scaleBrightness default (Tr2Light.cpp:9-10)", () =>
{
  assert.ok(TriSettingNames.includes("scaleLightBrightnessByRadiusDefault"));
  assert.equal(Tr2Light.scaleLightBrightnessByRadiusDefault, true);
  assert.equal(TriSettingsRegistrar.getSettings().FindSetting("scaleLightBrightnessByRadiusDefault").owner, Tr2Light);
});

for (const Light of [ Tr2FactionLight, Tr2PointLight, Tr2SpotLight, Tr2TexturedPointLight ])
{
  test(`${getRegisteredClassName(Light)} maps lightingQuality, reflectionMode and scaleBrightness as Carbon does`, () =>
  {
    const light = new Light();
    const [ , , members ] = blue.classes.GetTypeInfo(light);

    for (const [ name, chooser ] of [
      [ "lightingQuality", LIGHTING_QUALITY_FILTER_CHOOSER ],
      [ "reflectionMode", REFLECTION_QUALITY_FILTER_CHOOSER ]
    ])
    {
      assert.equal(members[name].editflags, READWRITE_PERSIST_NOTIFY, name);
      assert.deepEqual(members[name].choosers, chooser, name);
    }
    assert.equal(members.scaleBrightness.editflags, READWRITE_PERSIST);

    assert.equal(light.lightingQuality, 0xff);
    assert.equal(light.reflectionMode, 0);
    assert.equal(light.scaleBrightness, true);

    light.lightingQuality = LightingQualityFilter.High;
    light.reflectionMode = ReflectionQualityFilter.Ultra;
    const lightData = light.GetLightData();
    assert.equal(lightData.lightingQuality.filter, 4, "m_lightData.lightingQuality.m_filter");
    assert.equal(lightData.tags.reflects.filter, 16, "m_lightData.tags.reflects.m_filter");
  });
}

test("EveSmartLightPointLight maps lightingQuality without NOTIFY, and scaleBrightness (EveSmartLightPointLight_Blue.cpp:25,38)", () =>
{
  const light = new EveSmartLightPointLight();
  const [ , , members ] = blue.classes.GetTypeInfo(light);

  assert.equal(members.lightingQuality.editflags, READWRITE_PERSIST);
  assert.deepEqual(members.lightingQuality.choosers, LIGHTING_QUALITY_FILTER_CHOOSER);
  assert.equal(members.scaleBrightness.editflags, READWRITE_PERSIST);

  assert.equal(light.lightingQuality, 0xff);
  assert.equal(light.scaleBrightness, true, "g_scaleLightBrightnessByRadiusDefault (EveSmartLightPointLight.cpp:15)");
  light.lightingQuality = LightingQualityFilter.Low;
  assert.equal(light._lightGroupData.lightingQuality.filter, 1);
});

test("EveSmartLightPointLight.GetLights submits nothing when its filter lacks the manager's lighting quality (cpp:74-77)", () =>
{
  const light = new EveSmartLightPointLight();
  light._distribution = {
    GetNumberOfPlacements: () => 1,
    GetPlacementData: () => [ {
      initialScale: [ 1, 1, 1 ], additionalScale: [ 1, 1, 1 ],
      initialRotation: [ 0, 0, 0, 1 ], additionalRotation: [ 0, 0, 0, 1 ],
      initialTranslation: [ 0, 0, 0 ], additionalTranslation: [ 0, 0, 0 ]
    } ]
  };
  const submitted = [];
  let quality = LightingQuality.LOW;
  const manager = {
    GetLightingQuality: () => quality,
    AddLight: (record, scaleBrightness) => submitted.push(scaleBrightness)
  };

  light.lightingQuality = LightingQualityFilter.High;
  light.GetLights(manager);
  assert.deepEqual(submitted, [], "filtered out at LOW");

  quality = LightingQuality.HIGH;
  light.scaleBrightness = false;
  light.GetLights(manager);
  assert.deepEqual(submitted, [ false ], "taken at HIGH, with scaleBrightness (cpp:136)");
});

test("EveSpaceSceneRenderDriver maps lightingQuality with Be::ENUM and LightingQualityChooser (Blue.cpp:162-167)", () =>
{
  const driver = new EveSpaceSceneRenderDriver();
  const [ , , members ] = blue.classes.GetTypeInfo(driver);

  assert.equal(members.lightingQuality.editflags, READWRITE_ENUM);
  assert.deepEqual(members.lightingQuality.choosers, [ [ "Low", 0, "" ], [ "Medium", 1, "" ], [ "High", 2, "" ] ]);
  assert.equal(driver.lightingQuality, LightingQuality.HIGH, "Settings::lightingQuality (h:53)");

  driver.Destruct();
});
