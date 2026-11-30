import test from "node:test";
import assert from "node:assert/strict";
import { EveSpaceObject2, EveLocatorSets, EveGetLocatorPose, Locator } from "../../npm/dist/trinity/index.js";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { quat } from "../../npm/dist/global/math/quat.js";

// EnsureChildLocatorMerged decomposes each child locator with Carbon's
// DecomposeMirrorAware on its default axis (EveSpaceObject2.cpp:1937-1940,
// Utilities/MatrixUtils.cpp:33-46).
function mergeThrough(childToObject)
{
    const ship = new EveSpaceObject2();
    const sets = new EveLocatorSets();
    sets.Set("child", [ new Locator() ]);
    Array.prototype.push.call(ship.effectChildren, {
        CollectOwnedLocatorSets(parent, out)
        {
            out.push({ sets, childToObject, owner: this });
        }
    });
    return ship.GetLocatorsForSet("child")[0];
}

function close(actual, expected, message)
{
    expected.forEach((value, index) => assert.ok(Math.abs(actual[index] - value) < 1e-5, `${message}[${index}] ${actual[index]} != ${value}`));
}

test("a mirrored, rotated child transform merges to a negative X scale and a proper rotation", () =>
{
    const rotation = quat.setAxisAngle(quat.create(), [ 0, 0, 1 ], Math.PI / 2);
    const locator = mergeThrough(mat4.fromRotationTranslationScale(mat4.create(), rotation, [ 4, 5, 6 ], [ -2, 3, 4 ]));
    close(locator.scale, [ -2, 3, 4 ], "scale");
    close(locator.direction, rotation, "direction");
    close(locator.position, [ 4, 5, 6 ], "position");
});

test("a proper child transform merges to its translation and unit rotation", () =>
{
    const childToObject = mat4.fromTranslation(mat4.create(), [ 1, 2, 3 ]);
    const locator = mergeThrough(childToObject);
    assert.deepEqual(Array.from(locator.position), [ 1, 2, 3 ]);
    assert.deepEqual(Array.from(locator.direction), [ 0, 0, 0, 1 ]);
    assert.deepEqual(Array.from(locator.scale), [ 1, 1, 1 ]);
});


test("EveGetLocatorPose moves a locator on bone binding 0 with its bone (CE-27 divergence)", () =>
{
  // A one-bone palette, Float4x3 column-stride: binding 0 translated by z -45, as
  // the Bowhead MASTER binding is through Normal2Warp.
  const palette = new Float32Array([ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -45 ]);
  const animation = { IsInitialized: () => true, GetMeshBoneCount: () => 1, GetMeshBoneMatrixList: () => palette };
  const position = new Float32Array(3), direction = new Float32Array(3);

  const onBone = new Locator();
  onBone.position.set([ 1, 2, 3 ]);
  onBone.boneIndex = 0;
  EveGetLocatorPose(position, direction, animation, onBone);
  assert.deepEqual(Array.from(position), [ 1, 2, -42 ]);

  const noBone = new Locator();
  noBone.position.set([ 1, 2, 3 ]);
  noBone.boneIndex = -1;
  EveGetLocatorPose(position, direction, animation, noBone);
  assert.deepEqual(Array.from(position), [ 1, 2, 3 ]);
});
