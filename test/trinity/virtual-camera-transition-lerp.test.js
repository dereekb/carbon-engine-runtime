// EveVirtualCameraTransitionLerp.Update blends the source and target cameras into the transition camera
// (EveVirtualCameraTransitionLerp.cpp). It reads both cameras into class scratch and the transition camera copies
// the blend, so successive updates must not leak one frame's values into the next.
import assert from "node:assert/strict";
import test from "node:test";
import { EveVirtualCamera, EveVirtualCameraTransitionLerp } from "../../npm/dist/trinity/index.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";

function camera(position, pointOfInterest)
{
  const result = new EveVirtualCamera();
  vec3.copy(result.position, position);
  vec3.copy(result.pointOfInterest, pointOfInterest);
  return result;
}

test("a zero transition time lands on the target, and each update reads the cameras afresh", () =>
{
  const transition = new EveVirtualCameraTransitionLerp();
  transition.sourceCamera = camera([ 0, 0, 0 ], [ 0, 0, 1 ]);
  transition.targetCamera = camera([ 10, 20, 30 ], [ 1, 2, 3 ]);
  transition.transitionCamera = new EveVirtualCamera();
  transition.tansitionTime = 0;

  transition.Update(0.1);
  assert.deepEqual([ ...transition.transitionCamera.position ], [ 10, 20, 30 ]);
  assert.deepEqual([ ...transition.transitionCamera.pointOfInterest ], [ 1, 2, 3 ]);
  assert.deepEqual([ ...transition.sourceCamera.position ], [ 0, 0, 0 ], "the source camera is only read");

  vec3.set(transition.targetCamera.position, -4, -5, -6);
  vec3.set(transition.targetCamera.pointOfInterest, 7, 8, 9);
  transition.Update(0.1);
  assert.deepEqual([ ...transition.transitionCamera.position ], [ -4, -5, -6 ]);
  assert.deepEqual([ ...transition.transitionCamera.pointOfInterest ], [ 7, 8, 9 ]);
  assert.notEqual(transition.transitionCamera.position, EveVirtualCameraTransitionLerp.scratch.vec3_0,
    "the transition camera keeps its own storage");
});
