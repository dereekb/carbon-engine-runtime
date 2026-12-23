// A clip that holds still is sampled and composed once, on a Granny rig and on a CMF one.
//
// A hull's idle clip often moves nothing: the Omen's (ac4_t1.gr2) NormalLoop and Warp hold every curve constant,
// while its Normal2Warp and Warp2Normal move 29 bones and the Tempest's NormalLoop spins joint1. Tr2GrannyAnimation
// decides per clip from its curves whether it holds still and keeps the composed pose while the same still clip plays.
// Upstream does this for a gr2 clip (granny-animation-tolerance.test.js). Ours does it for a CMF clip too: a
// scene-director hull copy (a cratered hull, a break piece) is CMF geometry that carries the hull's own clips.
// A moving clip whose local time stands still (a paused controller) and a pose modifier that declares itself constant
// keep the composed pose too, on both.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsCmfFormat } from "../../npm/dist/resource/formats/cmf/index.js";
import { Tr2GrannyAnimation } from "../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/index.js";

const identity3 = [ 1, 0, 0, 0, 1, 0, 0, 0, 1 ];
const identity4 = [ 0, 0, 0, 1 ];

/** The clips, as the knots and samples of a bone's position (Root's, or `bone`'s); its orientation and scale are constant. */
const CLIPS = {
  // Three equal samples on a linear curve: still, though not degree 0.
  Still: { knots: [ 0, 1, 2 ], samples: [ 3, 0, 0, 3, 0, 0, 3, 0, 0 ] },
  Hold: { knots: [ 0 ], samples: [ 7, 0, 0 ], step: true },
  Move: { knots: [ 0, 2 ], samples: [ 0, 0, 0, 10, 0, 0 ] },
  // A step curve with two knots steps from 1 to 2: not still.
  Steps: { knots: [ 0, 1 ], samples: [ 1, 0, 0, 2, 0, 0 ], step: true },
  // Child's, and no track of Root's.
  Reach: { knots: [ 0 ], samples: [ 4, 0, 0 ], step: true, bone: "Child" }
};

/** A gr2 payload of a two-bone rig with the clips. */
function createResource()
{
  const curve = (knots, controls, dimension, degree) => ({ knots, controls, dimension, degree });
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
    animations: Object.entries(CLIPS).map(([ name, clip ]) => ({
      name,
      duration: 2,
      trackGroups: [ {
        name: "Ship",
        transformTracks: [ {
          name: clip.bone ?? "Root",
          position: curve(clip.knots, clip.samples, 3, clip.step ? 0 : 1),
          orientation: curve([ 0 ], identity4, 4, 0),
          scaleShear: curve([ 0 ], identity3, 9, 0)
        } ]
      } ]
    }))
  };
}

/** The same rig and clips as CMF geometry, built as scene-director builds a hull copy: a shared mesh through loadShared. */
function createCmfGeometry()
{
  const geometry = new TriGeometryRes();
  assert.equal(geometry.ReadCMFFile(CjsCmfFormat.loadShared({
    ...createResource(),
    meshes: [ {
      name: "copy",
      boneBindings: [ { name: "Root" }, { name: "Child" } ],
      vertex: {
        position: [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ],
        blendIndice: [ 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0 ],
        blendWeight: [ 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0 ]
      },
      indices: [ { name: "main", bytesPerIndex: 2, faces: [ 0, 1, 2 ] } ]
    } ]
  })), true);
  geometry._SetPrepared(true);
  geometry._SetGood(true);
  return geometry;
}

/** Runs a test on a Granny rig and on a CMF one, each counting its composes in `_poseVersion`. */
function testBoth(name, body)
{
  for (const kind of [ "gr2", "cmf" ])
  {
    test(`${kind}: ${name}`, () =>
    {
      const animation = new Tr2GrannyAnimation();
      if (kind === "cmf")
      {
        animation.SetUseMeshBinding(true);
        animation.SetSharedGeometryRes(createCmfGeometry());
      }
      else
      {
        animation.model_ = "Ship";
        assert.equal(animation.SetGrannyResource(createResource()), true);
      }
      assert.equal(animation.IsUsingCMF(), kind === "cmf");
      assert.equal(animation.IsInitialized(), true);
      animation._poseVersion = 0;
      const compose = animation._composePose;
      animation._composePose = function () { this._poseVersion++; return compose.call(this); };
      body(animation);
    });
  }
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

testBoth("a still clip is sampled and composed once while it plays", animation =>
{
  assert.equal(animation.PlayAnimation("Still", true, 0), true);
  assert.equal(animation.Update(0.1), true);
  const composed = animation._poseVersion;
  assert.ok(Math.abs(rootX(animation) - 3) < 1e-6);

  for (let step = 0; step < 4; step++) assert.equal(animation.Update(0.5), true, "a kept pose still reports a sample");
  assert.equal(animation._poseVersion, composed, "no compose while the still clip plays");
  assert.ok(Math.abs(rootX(animation) - 3) < 1e-6);
  assert.ok(Math.abs(animation._baseLayer.queue[0].elapsed - 2.1) < 1e-6, "the clip's time runs on");
});

testBoth("moving and stepping clips are sampled every update", animation =>
{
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

testBoth("switching clips samples the new one", animation =>
{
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

testBoth("a delayed clip holds still until it starts, then moves", animation =>
{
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

testBoth("a rig with no clip playing composes once", animation =>
{
  animation.Update(0.1);
  const composed = animation._poseVersion;
  animation.Update(0.1);
  animation.Update(0.1);
  assert.equal(animation._poseVersion, composed);
});

testBoth("a pose modifier or a named layer samples every update", animation =>
{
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

testBoth("a moving clip whose playhead does not move is sampled once", animation =>
{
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

testBoth("a constant pose modifier keeps a pose that holds still", animation =>
{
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

testBoth("a reset of the animation's clock forgets the held pose, so the next update samples", animation =>
{
  animation.PlayAnimation("Still", true, 0);
  animation.Update(0.1);
  animation.Update(0.1);

  animation.ResetAnimationClock();
  assert.equal(rootX(animation), 0, "the palette stands in the rest pose until then");
  const composed = animation._poseVersion;
  animation.Update(0.1);
  assert.equal(animation._poseVersion, composed + 1, "sampled again after the reset");
  assert.ok(Math.abs(rootX(animation) - 3) < 1e-6);
  animation.Update(0.1);
  assert.equal(animation._poseVersion, composed + 1, "and held again");
});

testBoth("after a reset a named layer poses as on a new updater, without what its last clip left in the composite pose", animation =>
{
  animation.AddAnimationLayer("face", 1);
  for (const bone of [ "Root", "Child" ]) animation.GetAnimationLayer("face").AddBone(animation, bone);
  assert.equal(animation.PlayLayerAnimation("face", "Hold", true, 0, 0, 1, true), true);
  animation.Update(0.1);
  assert.ok(Math.abs(rootX(animation) - 7) < 1e-6);

  animation.ResetAnimationClock();
  animation.GetAnimationLayer("face").ClearAnimations();
  assert.equal(animation.PlayLayerAnimation("face", "Reach", true, 0, 0, 1, true), true);
  animation.Update(0.1);
  assert.ok(Math.abs(childOffset(animation) - 4) < 1e-6);
  assert.equal(rootX(animation), 0, "Reach has no track for Root");
});

testBoth("the palette is rebuilt only after the pose is composed", animation =>
{
  animation.PlayAnimation("Move", true, 0);
  animation.Update(0.5);
  const palette = animation.GetMeshBoneMatrixList();
  palette[3] = 99;
  assert.equal(animation.GetMeshBoneMatrixList(), palette);
  assert.equal(animation.GetMeshBoneMatrixList()[3], 99, "no compose since, so no rebuild");

  animation.Update(0.5);
  assert.ok(Math.abs(animation.GetMeshBoneMatrixList()[3] - 5) < 1e-5, "rebuilt after the next compose");
});
