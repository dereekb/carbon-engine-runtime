// The post-process members Carbon maps at trinity a0d47196: EveChildPostProcessVolume's enabled, intensityMultiplier
// and minimumTransitionTime, Tr2PostProcessAttributes' genericEffects, Tr2PPGenericEffect's executionSlot and order.
import assert from "node:assert/strict";
import test from "node:test";
import {
  EveChildPostProcessVolume,
  EveSphereVolume,
  Tr2PPGenericEffect,
  Tr2PostProcessAttributes,
  Tr2Renderer
} from "../../npm/dist/trinity/index.js";
import { blue } from "../../npm/dist/blue/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { mat4 } from "../../npm/dist/global/math/mat4.js";

const PERSISTED = EDITFLAGS.READWRITE | EDITFLAGS.PERSIST;

/** The class's own exposed rows by name, in bag order. */
function OwnRows(Constructor)
{
  return ClassInfo.exposeToBlue(Constructor).memberTable;
}

/** One frame of EveChildPostProcessVolume.UpdateAsyncronous under `parent` (identity by default), `deltaT` seconds long. */
function Update(volume, deltaT, parent = mat4.create())
{
  volume.UpdateAsyncronous({ GetDeltaT: () => deltaT }, { localToWorldTransform: parent });
  return volume.GetPostProcessAttributes().intensity;
}

/** A volume holding one EveSphereVolume at the origin, radius 10 and inner radius 5. */
function SphereVolume()
{
  const volume = new EveChildPostProcessVolume();
  const sphere = new EveSphereVolume();
  sphere.radius = 10;
  sphere.innerRadius = 5;
  volume.volumes.push(sphere);
  return volume;
}

/** Runs `body` with the camera at `position`, then puts the global view transform back. */
function WithCameraAt(position, body)
{
  const saved = mat4.clone(Tr2Renderer.GetViewTransform());
  Tr2Renderer.SetViewTransform(mat4.fromTranslation(mat4.create(), position.map(value => -value)));
  try
  {
    body();
  }
  finally
  {
    Tr2Renderer.SetViewTransform(saved);
  }
}

test("EveChildPostProcessVolume maps enabled, intensityMultiplier and minimumTransitionTime after name (EveChildPostProcessVolume_Blue.cpp:21-24)", () =>
{
  const rows = OwnRows(EveChildPostProcessVolume);
  assert.deepEqual(rows.slice(0, 4).map(row => row.name), [ "name", "enabled", "intensityMultiplier", "minimumTransitionTime" ]);
  for (const row of rows.slice(1, 4)) assert.equal(row.editFlags, PERSISTED, row.name);

  // EveChildPostProcessVolume.cpp:15-17.
  const volume = new EveChildPostProcessVolume();
  assert.equal(volume.enabled, true);
  assert.equal(volume.intensityMultiplier, 1);
  assert.equal(volume.minimumTransitionTime, 0);
});

test("EveChildPostProcessVolume scales its target by intensityMultiplier and jumps to it without a transition time (cpp:94-97,136-141)", () =>
{
  const volume = new EveChildPostProcessVolume();
  assert.equal(Update(volume, 0.25), 1, "a global volume is always on");

  volume.intensityMultiplier = 2;
  assert.equal(Update(volume, 0.25), 2);

  volume.enabled = false;
  assert.equal(Update(volume, 0.25), 0);
});

test("EveChildPostProcessVolume moves intensity by at most deltaT / minimumTransitionTime * lerpSpeed (cpp:142-149)", () =>
{
  const volume = new EveChildPostProcessVolume();
  volume.minimumTransitionTime = 1;
  assert.equal(Update(volume, 0.25), 0.25);
  assert.equal(Update(volume, 0.25), 0.5);

  volume.enabled = false;
  assert.equal(Update(volume, 0.25), 0.25);
  assert.equal(Update(volume, 0.5), 0, "the step clamps to the remaining difference");

  // lerpSpeed is max(max(|intensityMultiplier|, |diff|), 1). From 2 towards 3, diff is 1 and lerpSpeed is the
  // multiplier, 3: the step is 0.75, so 2.75 (a |diff|-only speed would give 2.25).
  volume.enabled = true;
  volume.intensityMultiplier = 3;
  volume.GetPostProcessAttributes().intensity = 2;
  assert.equal(Update(volume, 0.25), 2.75);
});

test("a disabled EveChildPostProcessVolume skips its volumes (cpp:97)", () =>
{
  WithCameraAt([ 0, 0, 0 ], () =>
  {
    const volume = SphereVolume();
    assert.equal(Update(volume, 0.25), 1, "the camera at the origin is inside the inner radius");

    volume.enabled = false;
    assert.equal(Update(volume, 0.25), 0);
  });
});

test("a zero-scaled parent inverts to itself, as Carbon's Inverse returns a singular matrix (cpp:101; Matrix.cpp:12-15)", () =>
{
  WithCameraAt([ 100, 0, 0 ], () =>
  {
    assert.equal(Update(SphereVolume(), 0.25), 0, "under an identity parent the camera is outside the sphere");

    // The singular world transform maps the camera to the origin, inside the inner radius.
    const zeroScale = mat4.fromScaling(mat4.create(), [ 0, 0, 0 ]);
    assert.equal(Update(SphereVolume(), 0.25, zeroScale), 1);
  });
});

test("a NaN volume intensity keeps the running maximum, as std::max does (cpp:110,124,131)", () =>
{
  WithCameraAt([ 0, 0, 0 ], () =>
  {
    const volume = SphereVolume();
    volume.volumes[0].GetIntensity = () => 0.5;
    const nan = new EveSphereVolume();
    nan.GetIntensity = () => NaN;
    volume.volumes.push(nan);
    assert.equal(Update(volume, 0.25), 0.5, "std::max( 0.5, NaN ) is 0.5");

    const nanExclusion = new EveSphereVolume();
    nanExclusion.GetIntensity = () => NaN;
    volume.exclusionVolumes.push(nanExclusion);
    assert.equal(Update(volume, 0.25), 0.5, "std::max( 0, NaN ) leaves nothing to subtract");

    volume.volumes[0].GetIntensity = () => NaN;
    assert.equal(Update(volume, 0.25), 0, "only NaN intensities leave the target at 0");
  });
});

test("Tr2PostProcessAttributes maps genericEffects READ | PERSIST last (Tr2PostProcessAttributes_Blue.cpp:114)", () =>
{
  const rows = OwnRows(Tr2PostProcessAttributes);
  const last = rows.at(-1);
  assert.equal(last.name, "genericEffects");
  assert.equal(last.editFlags, EDITFLAGS.READ | EDITFLAGS.PERSIST);

  // Reset leaves the list as it is (Tr2PostProcessAttributes.cpp:298-363).
  const attributes = new Tr2PostProcessAttributes();
  const effect = new Tr2PPGenericEffect();
  attributes.genericEffects.push(effect);
  attributes.Reset();
  assert.equal(attributes.genericEffects.length, 1);
  assert.equal(attributes.genericEffects[0], effect);
});

test("Tr2PPGenericEffect maps executionSlot and order after effect (Tr2PPGenericEffect_Blue.cpp:29-37)", () =>
{
  const rows = OwnRows(Tr2PPGenericEffect);
  assert.deepEqual(rows.map(row => row.name), [ "quality", "effect", "executionSlot", "order" ]);
  assert.equal(rows[2].editFlags, PERSISTED | EDITFLAGS.ENUM);
  assert.equal(rows[3].editFlags, PERSISTED);

  // Tr2PPGenericEffect.h:34-44.
  assert.deepEqual(Tr2PPGenericEffect.ExecutionSlot, { BEFORE_UPSCALING: 0, AFTER_TONEMAP: 1 });
  const effect = new Tr2PPGenericEffect();
  assert.equal(effect.executionSlot, Tr2PPGenericEffect.ExecutionSlot.BEFORE_UPSCALING);
  assert.equal(effect.order, 0);

  // BLUE_REGISTER_ENUM_EX( "Tr2PostProcessExecutionSlot", ... ) (Tr2PPGenericEffect_Blue.cpp:6-19).
  const info = blue.enums.GetEnumInfo("trinity.Tr2PPGenericEffect.ExecutionSlot");
  assert.equal(info.exposedName, "Tr2PostProcessExecutionSlot");
  assert.deepEqual(info.chooser.map(entry => entry.name), [ "BEFORE_UPSCALING", "AFTER_TONEMAP" ]);
});
