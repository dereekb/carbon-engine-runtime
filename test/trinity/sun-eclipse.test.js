// EveSpaceScene._isEyeInPlanetShadow: SplitInfo.y, which our transparent character shaders take the planets' shadow from
// (custom/interior/SpaceObjectShadow.fxh). The same cases as the shipped ShadowDepth.fx's sphere test.
import test from "node:test";
import assert from "node:assert/strict";
import { EvePlanet, EveLensflare, EveSpaceScene, EveChildContainer, EveChildMesh, Tr2RenderContext, Tr2RenderContext_GetMainThreadRenderContext } from '../../npm/dist/trinity/index.js';

const eclipsed = (planets, sunDirection = [ 0, 0, -1 ]) =>
  EveSpaceScene.prototype._isEyeInPlanetShadow.call({ _planetShadowSpheres: planets, sunDirection });

test("the eye is in shadow when a planet stands between it and the sun", () =>
{
  // sunDirection runs from the sun, so the sun is at +z of the eye, which is at the origin.
  assert.equal(eclipsed([ [ 0, 0, 100, 10 ], [ 0, 0, 0, 0 ] ]), true);
  assert.equal(eclipsed([ [ 0, 0, 0, 0 ], [ 9, 0, 100, 10 ] ]), true);
  assert.equal(eclipsed([ [ 0, 0, 100, 10 ], [ 0, 0, 0, 0 ] ], [ 0, 0, -3 ]), true);
});

test("a planet beside the way to the sun or behind the eye shades nothing, and an empty slot is no planet", () =>
{
  assert.equal(eclipsed([ [ 11, 0, 100, 10 ], [ 0, 0, 0, 0 ] ]), false);
  assert.equal(eclipsed([ [ 0, 0, -100, 10 ], [ 0, 0, 0, 0 ] ]), false);
  assert.equal(eclipsed([ [ 0, 0, 0, 0 ], [ 0, 0, 0, 0 ] ]), false);
});
