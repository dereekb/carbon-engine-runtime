import assert from "node:assert/strict";
import test from "node:test";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { num } from "../../npm/dist/global/math/num.js";
import { EveSpriteSet, EveSpriteSetItem } from "../../npm/dist/trinity/index.js";
import { EveChildMesh } from "../../npm/dist/trinity/eve/child/EveChildMesh.js";
import { PlayFX } from "../../npm/dist/trinity/eve/child/behaviors/PlayFX.js";
import { EveStretch3 } from "../../npm/dist/trinity/eve/renderable/stretch/EveStretch3.js";

/** Records what reaches the quad renderer. */
class QuadRecorder
{
  registered = [];

  quads = [];

  RegisterEffect(key)
  {
    this.registered.push(key);
  }

  AddQuads(key, bytes, count)
  {
    this.quads.push({ key, bytes: Uint8Array.from(bytes), count });
  }
}

/** A sprite set with one sprite at (1, 2, 3) on bone 0, drawn by an effect whose hash is `key`. */
function SpriteSet(key)
{
  const set = new EveSpriteSet();
  set.effect = { GetHashValue: () => key };
  const sprite = new EveSpriteSetItem();
  sprite.SetValues({ position: [ 1, 2, 3 ], boneIndex: 0 });
  set.sprites.push(sprite);
  set.Rebuild();
  return set;
}

/** A visible child mesh carrying one sprite set, placed at (10, 20, 30). */
function MeshWithSprites()
{
  const mesh = new EveChildMesh();
  mesh.AddAttachment(SpriteSet(0x1234));
  mat4.fromTranslation(mesh.worldTransform, [ 10, 20, 30 ]);
  mesh._isVisible = true;
  mesh._activationStrength = 0.5;
  return mesh;
}

test("a child mesh registers its attachments with the quad renderer (EveChildMesh.cpp:1439-1445)", () =>
{
  const recorder = new QuadRecorder();
  MeshWithSprites().RegisterWithQuadRenderer(recorder);
  assert.deepEqual(recorder.registered, [ 0x1234 ]);
});

test("a child mesh submits its attachments in world space at its activation (EveChildMesh.cpp:1807-1819)", () =>
{
  const recorder = new QuadRecorder();
  MeshWithSprites().AddQuadsToQuadRenderer(null, recorder);

  assert.equal(recorder.quads.length, 1);
  const { key, bytes, count } = recorder.quads[0];
  const view = new DataView(bytes.buffer);
  assert.equal(key, 0x1234);
  assert.equal(count, 1);
  assert.deepEqual([ 0, 4, 8 ].map(offset => view.getFloat32(offset, true)), [ 11, 22, 33 ]);
  assert.equal(view.getUint16(12, true), num.toHalfFloat(0.5), "activation");
});

test("a child mesh passes its own bones to its attachments", t =>
{
  const mesh = MeshWithSprites();
  const bones = new Float32Array(12);
  t.mock.method(mesh, "GetBoneTransforms", () => ({ bones, boneCount: 1 }));
  const submit = t.mock.method(mesh.attachments[0], "AddToQuadRenderer", () => {});
  const recorder = new QuadRecorder();

  mesh.AddQuadsToQuadRenderer(null, recorder);

  assert.deepEqual(submit.mock.calls[0].arguments, [ recorder, mesh.worldTransform, 0.5, 0, bones, 1 ]);
});

test("a child mesh that is hidden or not visible submits nothing", () =>
{
  const recorder = new QuadRecorder();
  const hidden = MeshWithSprites();
  hidden.display = false;
  hidden.AddQuadsToQuadRenderer(null, recorder);
  const culled = MeshWithSprites();
  culled._isVisible = false;
  culled.AddQuadsToQuadRenderer(null, recorder);
  assert.equal(recorder.quads.length, 0);
});

test("PlayFX forwards the quad renderer to every firing effect (PlayFX.cpp:239-259)", t =>
{
  const behavior = new PlayFX();
  const effects = [ new EveStretch3(), new EveStretch3() ];
  behavior.generatedFiringEffects.push(...effects);
  const calls = [];
  for (const effect of effects)
  {
    t.mock.method(effect, "RegisterWithQuadRenderer", (...args) => { calls.push([ effect, "register", ...args ]); });
    t.mock.method(effect, "AddQuadsToQuadRenderer", (...args) => { calls.push([ effect, "add", ...args ]); });
  }
  const frustum = {};
  const recorder = new QuadRecorder();

  behavior.RegisterWithQuadRenderer(recorder);
  behavior.AddQuadsToQuadRenderer(frustum, recorder);

  assert.deepEqual(calls, [
    [ effects[0], "register", recorder ],
    [ effects[1], "register", recorder ],
    [ effects[0], "add", frustum, recorder ],
    [ effects[1], "add", frustum, recorder ]
  ]);
});
