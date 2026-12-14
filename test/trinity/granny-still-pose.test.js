// A clip that holds still is sampled and composed once.
//
// A hull's idle clip often moves nothing: the Omen's (ac4_t1.gr2) NormalLoop and Warp hold every curve constant,
// while its Normal2Warp and Warp2Normal move 29 bones and the Tempest's NormalLoop spins joint1. Tr2GrannyAnimation
// decides per clip from its curves whether it holds still, keeps the composed pose while the same still clip plays,
// and rebuilds the bone palette only after the pose was composed again. A moving clip whose local time stands still (a
// paused controller) and a pose modifier that declares itself constant keep the composed pose too.
import test from "node:test";
import assert from "node:assert/strict";
import { Tr2GrannyAnimation } from "../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";

const identity3 = [ 1, 0, 0, 0, 1, 0, 0, 0, 1 ];
const identity4 = [ 0, 0, 0, 1 ];

function curve(knots, controls, dimension, degree = 1)
{
  return { knots, controls, dimension, degree };
}

/** A clip moving Root's position along `position`, its orientation and scale/shear constant. */
function clip(name, position)
{
  return {
    name,
    duration: 2,
    trackGroups: [ {
      name: "Ship",
      transformTracks: [ {
        name: "Root",
        position,
        orientation: curve([ 0 ], identity4, 4, 0),
        scaleShear: curve([ 0 ], identity3, 9, 0)
      } ]
    } ]
  };
}

function createResource()
{
  return {
    models: [ {
      name: "Ship",
      skeleton: {
        bones: [
          { name: "Root", parentIndex: -1, position: [ 0, 0, 0 ], orientation: identity4, scaleShear: identity3 },
          { name: "Child", parentIndex: 0, position: [ 0, 2, 0 ], orientation: identity4, scaleShear: identity3 }
        ]
      },
      meshBindings: [ 0 ]
    } ],
    meshes: [ { boneBindings: [ { name: "Root" }, { name: "Child" } ] } ],
    animations: [
      // Three equal samples on a linear curve: still, though not degree 0.
      clip("Still", curve([ 0, 1, 2 ], [ 3, 0, 0, 3, 0, 0, 3, 0, 0 ], 3)),
      clip("Hold", curve([ 0 ], [ 7, 0, 0 ], 3, 0)),
      clip("Move", curve([ 0, 2 ], [ 0, 0, 0, 10, 0, 0 ], 3)),
      // Degree 0 with two knots steps from 1 to 2: not still.
      clip("Steps", curve([ 0, 1 ], [ 1, 0, 0, 2, 0, 0 ], 3, 0))
    ]
  };
}

function createAnimation()
{
  const animation = new Tr2GrannyAnimation();
  animation.model_ = "Ship";
  assert.equal(animation.SetGrannyResource(createResource()), true);
  return animation;
}

/** Root's translation x in the palette. */
function rootX(animation)
{
  return animation.GetMeshBoneMatrixList()[3];
}

/** Child's translation x less Root's in the palette: Child's local x. */
function childOffset(animation)
{
  const palette = animation.GetMeshBoneMatrixList();
  return palette[15] - palette[3];
}

test("a still clip is sampled and composed once while it plays", () =>
{
  const animation = createAnimation();
  assert.equal(animation.PlayAnimation("Still", true, 0), true);
  assert.equal(animation.Update(0.1), true);
  const composed = animation._poseVersion;
  assert.ok(Math.abs(rootX(animation) - 3) < 1e-6);

  for (let step = 0; step < 4; step++) assert.equal(animation.Update(0.5), true, "a kept pose still reports a sample");
  assert.equal(animation._poseVersion, composed, "no compose while the still clip plays");
  assert.ok(Math.abs(rootX(animation) - 3) < 1e-6);
  assert.ok(Math.abs(animation._baseLayer.queue[0].elapsed - 2.1) < 1e-6, "the clip's time runs on");
});

test("moving and stepping clips are sampled every update", () =>
{
  const animation = createAnimation();
  animation.PlayAnimation("Move", true, 0);
  animation.Update(0.5);
  const composed = animation._poseVersion;
  assert.ok(Math.abs(rootX(animation) - 2.5) < 1e-5);
  animation.Update(0.5);
  assert.equal(animation._poseVersion, composed + 1);
  assert.ok(Math.abs(rootX(animation) - 5) < 1e-5, "the palette follows the pose");

  animation.PlayAnimation("Steps", true, 0);
  animation.Update(0.1);
  const stepped = animation._poseVersion;
  animation.Update(0.1);
  assert.equal(animation._poseVersion, stepped + 1, "a degree-0 curve with several knots is not still");
});

test("switching clips samples the new one", () =>
{
  const animation = createAnimation();
  animation.PlayAnimation("Still", true, 0);
  animation.Update(0.1);
  animation.Update(0.1);
  assert.ok(Math.abs(rootX(animation) - 3) < 1e-6);

  animation.PlayAnimation("Hold", true, 0);
  animation.Update(0.1);
  assert.ok(Math.abs(rootX(animation) - 7) < 1e-6, "another still clip");

  animation.PlayAnimation("Move", true, 0);
  animation.Update(1);
  assert.ok(Math.abs(rootX(animation) - 5) < 1e-5, "a moving clip");

  animation.PlayAnimation("Hold", true, 0);
  animation.Update(0.1);
  assert.ok(Math.abs(rootX(animation) - 7) < 1e-6, "back to a still clip");
});

test("a delayed clip holds still until it starts, then moves", () =>
{
  const animation = createAnimation();
  animation.Update(0);
  animation.PlayAnimation("Move", true, 0, 0.5);
  animation.Update(0.2);
  const composed = animation._poseVersion;
  animation.Update(0.2);
  assert.equal(animation._poseVersion, composed, "nothing is written before the start");
  assert.equal(rootX(animation), 0);

  animation.Update(0.6);
  assert.ok(Math.abs(rootX(animation) - 2.5) < 1e-5, "sampled once it starts");
});

test("a rig with no clip playing composes once", () =>
{
  const animation = createAnimation();
  animation.Update(0.1);
  const composed = animation._poseVersion;
  animation.Update(0.1);
  animation.Update(0.1);
  assert.equal(animation._poseVersion, composed);
});

test("a pose modifier or a named layer samples every update", () =>
{
  const animation = createAnimation();
  animation.PlayAnimation("Still", true, 0);
  let modified = 0;
  animation.SetPoseModifier({ ModifyPose() { modified++; } });
  animation.Update(0.1);
  animation.Update(0.1);
  assert.equal(modified, 2);

  animation.SetPoseModifier(null);
  animation.Update(0.1);
  const composed = animation._poseVersion;
  animation.Update(0.1);
  assert.equal(animation._poseVersion, composed, "still again once the modifier is gone");

  animation.AddAnimationLayer("face", 0.5);
  animation.Update(0.1);
  animation.Update(0.1);
  assert.equal(animation._poseVersion, composed + 2);
});

test("a moving clip whose playhead does not move is sampled once", () =>
{
  const animation = createAnimation();
  animation.PlayAnimation("Move", true, 0);
  animation.Update(0.5);
  const composed = animation._poseVersion;
  animation.Update(0);
  animation.Update(0);
  assert.equal(animation._poseVersion, composed, "a stopped clock samples nothing new");
  assert.ok(Math.abs(rootX(animation) - 2.5) < 1e-5);

  animation._baseLayer.queue[0].elapsed += 0.5;
  animation.Update(0);
  assert.equal(animation._poseVersion, composed + 1, "a playhead moved by hand samples");
  assert.ok(Math.abs(rootX(animation) - 5) < 1e-5);

  animation.Update(0.5);
  assert.equal(animation._poseVersion, composed + 2, "a running clock samples");
});

test("a constant pose modifier keeps a pose that holds still", () =>
{
  const animation = createAnimation();
  animation.PlayAnimation("Move", true, 0);
  let modified = 0;
  animation.SetPoseModifier({ isConstant: true, ModifyPose(_skeleton, pose) { modified++; pose.boneTransforms[1].position[0] = 4; } });
  animation.Update(0.5);
  animation.Update(0);
  animation.Update(0);
  assert.equal(modified, 1, "held once while the playhead stands");
  assert.ok(Math.abs(childOffset(animation) - 4) < 1e-5, "the held pose is drawn");

  animation.Update(0.5);
  assert.equal(modified, 2, "a moving playhead samples and modifies again");

  animation.PlayAnimation("Still", true, 0);
  animation.Update(0.1);
  animation.Update(0.1);
  assert.equal(modified, 3, "a still clip under a constant modifier is held once");

  const composed = animation._poseVersion;
  animation.SetPoseModifier({ isConstant: true, ModifyPose(_skeleton, pose) { modified++; pose.boneTransforms[1].position[0] = 6; } });
  animation.Update(0.1);
  assert.equal(animation._poseVersion, composed + 1, "a new modifier samples");
  assert.ok(Math.abs(childOffset(animation) - 6) < 1e-5);

  animation.SetPoseModifier(null);
  animation.Update(0.1);
  assert.equal(animation._poseVersion, composed + 2, "clearing the modifier samples");
  assert.ok(Math.abs(rootX(animation) - 3) < 1e-6);
});

test("the palette is rebuilt only after the pose is composed", () =>
{
  const animation = createAnimation();
  animation.PlayAnimation("Move", true, 0);
  animation.Update(0.5);
  const palette = animation.GetMeshBoneMatrixList();
  palette[3] = 99;
  assert.equal(animation.GetMeshBoneMatrixList(), palette);
  assert.equal(animation.GetMeshBoneMatrixList()[3], 99, "no compose since, so no rebuild");

  animation.Update(0.5);
  assert.ok(Math.abs(animation.GetMeshBoneMatrixList()[3] - 5) < 1e-5, "rebuilt after the next compose");
});
