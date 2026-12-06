import { blue } from "../../npm/dist/blue/index.js";
import assert from "node:assert/strict";
import test from "node:test";
import { EveSOF } from "../../npm/dist/sof/index.js";
import { LightData, EveBannerLight, EveHazeSetLight, EvePlaneLight, EveSpotlightLight, EveSpriteLight, EveBannerSet, EveHazeSet, EvePlaneSet, EveSpotlightSet, EveSpriteSet, EveSpriteLineSet, Tr2LightProfileRes } from "../../npm/dist/trinity/index.js";
import { clientResources } from "../support/clientResources.js";
import { readBlack } from "../support/blackReader.js";
import { installSofResMan } from "../support/sofResMan.js";

// Real client files through BePaths (test/support/clientResources.js).
const client = await clientResources();

const types = { EveBannerLight, EveHazeSetLight, EvePlaneLight, EveSpotlightLight, EveSpriteLight };

test("attachment sets copy typed light storage but share the profile resource", () =>
{
  const profile = new Tr2LightProfileRes();
  for (const [Type, SetType] of [
    [EveBannerLight, EveBannerSet], [EveHazeSetLight, EveHazeSet],
    [EvePlaneLight, EvePlaneSet], [EveSpotlightLight, EveSpotlightSet],
    [EveSpriteLight, EveSpriteSet], [EveSpriteLight, EveSpriteLineSet]
  ])
  {
    const source = new Type();
    source.lightData.position.set([1, 2, 3]);
    source.lightData.texturePath = "res:/lights/embedded.lp";
    source.boneMatrix[12] = 17;
    source.lightProfile = profile;
    source.lightProfilePath = "res:/lights/profile.lp";
    source.index = 7;
    const set = new SetType();
    set.AddLightFromSOF(source);
    const light = set.lights[0];
    assert.equal(light.constructor, Type);
    assert.notEqual(light, source);
    assert.equal(light.lightData.constructor, LightData);
    assert.notEqual(light.lightData, source.lightData);
    assert.notEqual(light.lightData.position, source.lightData.position);
    assert.notEqual(light.boneMatrix, source.boneMatrix);
    assert.equal(light.lightProfile, profile);
    assert.equal(light.lightProfilePath, source.lightProfilePath);
    assert.equal(light.index, 7);
    source.lightData.position[0] = 99;
    source.boneMatrix[12] = 99;
    source.index = 99;
    assert.deepEqual(Array.from(light.lightData.position), [1, 2, 3]);
    assert.equal(light.lightData.texturePath, "res:/lights/embedded.lp");
    assert.equal(light.boneMatrix[12], 17);
    assert.equal(light.index, 7);
    assert.equal("GetValues" in light, false);
    assert.equal("__state" in light, false);
  }
});

test("real gc3_t1 SOF attachment lights retain authored values through graph hydration", {
  skip: client.skip ?? false
}, async t =>
{
  const bytes = async path =>
  {
    // The client ships authored .red sources as their .black builds.
    return client.Read(path.replace(/\.red$/u, ".black"));
  };
  // SOF loads its catalogue and the documents a build inlines through resMan: the objects it builds from the files.
  installSofResMan(async path => readBlack(await bytes(path)));
  const sof = (await new EveSOF().Register({
    lazyData: true,
    volumetricTrailPath: "res:/dx9/model/ship/booster/volumetrictrail.gr2"
  }));
  await sof.Initialize(blue);
  const values = await sof.BuildValuesFromDNA("gc3_t1:gallentebase:gallente");
  const counts = new Map();
  const visit = value =>
  {
    if (!value || typeof value !== "object") return;
    const Type = types[value._type];
    if (Type)
    {
      const light = blue.classes.graph.ClassFrom(Type, value);
      assert.equal(light.lightData.constructor, LightData);
      assert.equal(light.index, value.index ?? 0);
      // LightData::radius is float storage (Tr2Light.h:34).
      assert.equal(light.lightData.radius, Math.fround(value.lightData.radius ?? 1));
      assert.deepEqual(Array.from(light.lightData.position), Array.from(new Float32Array(value.lightData.position ?? [0, 0, 0])));
      assert.equal(light.lightProfilePath, value.lightProfilePath ?? value.lightData.texturePath ?? "");
      // Written back and read again: LightData's filters are integer leaves (Tr2Light.h:42,53).
      const written = blue.classes.graph.GetValues(light);
      assert.equal(written.lightData.lightingQuality, light.lightData.lightingQuality);
      assert.equal(written.lightData.reflectionMode, light.lightData.reflectionMode);
      assert.deepEqual(blue.classes.graph.GetValues(blue.classes.graph.ClassFrom(Type, written)), written);
      counts.set(value._type, (counts.get(value._type) ?? 0) + 1);
    }
    for (const child of Object.values(value)) visit(child);
  };
  visit(values);
  assert.ok(counts.size > 0, "the real SOF graph must contain attachment lights");
  t.diagnostic(JSON.stringify(Object.fromEntries(counts)));
});
