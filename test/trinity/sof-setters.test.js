// The setters Carbon's space object factory calls on what it builds (EveSOF.cpp), each a port of its Carbon body.
import test from "node:test";
import assert from "node:assert/strict";
import { EveShip2, EveTransform, TriCurveSet, EveLocator2, EveCustomMask, Tr2ExternalParameter, EveChildMesh, Tr2GrannyAnimation } from "../../npm/dist/trinity/index.js";

test("EveSpaceObject2 takes the SOF's DNA, shadow, bounds, ellipsoid and reflection settings", () =>
{
  const ship = new EveShip2();
  ship.SetDnaString("af1_t1:amarrbase:amarr");
  ship.SetCastsShadow(true);
  ship.EnableDynamicBoundingSphere(true);
  ship.SetReflectionMode(1);
  const ellipsoid = { center: [ 1, 2, 3 ], radius: [ 4, 5, 6 ] };
  ship.SetShapeEllipsoid(ellipsoid);
  ellipsoid.center[0] = 9;

  assert.equal(ship.dna, "af1_t1:amarrbase:amarr");
  assert.equal(ship.castShadow, true);
  assert.equal(ship.dynamicBoundingSphereEnabled, true);
  assert.equal(ship.reflectionMode, 1);
  assert.deepEqual(Array.from(ship.shapeEllipsoidCenter), [ 1, 2, 3 ], "the ellipsoid is copied, as Carbon assigns by value");
  assert.deepEqual(Array.from(ship.shapeEllipsoidRadius), [ 4, 5, 6 ]);
});

test("EveSpaceObject2 appends the SOF's curve sets, locators and transform children", () =>
{
  const ship = new EveShip2();
  const curveSet = new TriCurveSet(), locator = new EveLocator2(), child = new EveTransform();
  ship.AddCurveSet(curveSet);
  ship.AddLocator(locator);
  ship.AddToChildrenList(child);

  assert.equal([ ...ship.curveSets ].at(-1), curveSet);
  assert.equal([ ...ship.locators ].at(-1), locator);
  assert.equal([ ...ship.children ].at(-1), child);
});

test("EveSpaceObject2 appends the SOF's custom masks and banner external parameters", () =>
{
  const ship = new EveShip2();
  const mask = new EveCustomMask(), parameter = new Tr2ExternalParameter();
  ship.AddCustomMask(mask);
  ship.AddExternalParameter(parameter);

  assert.equal([ ...ship.customMasks ].at(-1), mask);
  assert.equal([ ...ship.externalParameters ].at(-1), parameter);
});

test("EveSpaceObject2 hands out its effect children list itself", () =>
{
  const ship = new EveShip2();
  assert.equal(ship.GetEffectChildren(), ship.effectChildren);
});

test("EveChildMesh takes the SOF's animation updater", () =>
{
  const child = new EveChildMesh(), animation = new Tr2GrannyAnimation();
  child.SetAnimationController(animation);
  assert.equal(child.GetAnimationController(), animation);
});
