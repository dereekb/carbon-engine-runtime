import assert from "node:assert/strict";
import test from "node:test";
import { EveSpaceScene, Tr2RenderReason } from "../../npm/dist/trinity/index.js";

test("reflection gathering supplies the reflection reason to the instanced manager (Carbon 8122108a)", () =>
{
  const scene = new EveSpaceScene();
  scene.volumetricsRenderer = null;
  const calls = [];
  scene.instancedMeshManager.GetBatches = (...args) => { calls.push(args); return 0; };
  scene.instancedMeshManager.ReportUsedScreenSizes = () => {};

  // No gathered batches: returns before rendering, after calling the real scene's manager boundary.
  scene._RenderReflectionDynamicObjects(0, null, null, null, null);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], scene.updateContext.GetFrustum());
  assert.equal(calls[0][1], scene.updateContext.GetInvLodFactor());
  assert.equal(calls[0][3], Tr2RenderReason.TR2RENDERREASON_REFLECTION);
});
