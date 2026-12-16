// The quad renderer's records own their effects: each is made from the one registered, so a group goes on drawing when
// the object that registered it first ends.
import test from "node:test";
import assert from "node:assert/strict";
import { blue } from "../../npm/dist/blue/index.js";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import {
  EvePlaneSet, EvePlaneSetItem, EveShip2, EveSpaceScene, EveSpriteSet, EveSpriteSetItem, Tr2Effect, Tr2ImpostorManager,
  Tr2QuadRenderer, Tr2VariableStore, TriRenderBatchAccumulator, Tr2RenderContext_GetMainThreadRenderContext
} from "../../npm/dist/trinity/index.js";
import { StubResMan } from "../support/stubResMan.js";

const ADDITIVE = Tr2QuadRenderer.TriBatchType.TRIBATCHTYPE_ADDITIVE;

/** A renderer of the test's own, with a device and effects that are ready until they end. */
function setup(t)
{
  const renderContext = Tr2RenderContext_GetMainThreadRenderContext(), resMan = blue.resMan, instance = Tr2QuadRenderer._instance;
  renderContext.GetRenderContextAL().CreateDevice({ mode: { width: 64, height: 64 } });
  blue.resMan = new StubResMan();
  const renderer = Tr2QuadRenderer._instance = new Tr2QuadRenderer();
  t.after(() => { blue.resMan = resMan; Tr2QuadRenderer._instance = instance; });
  t.mock.method(Tr2Effect.prototype, "IsGood", function() { return !this.IsDestructed(); });
  t.mock.method(Tr2Effect.prototype, "GetShaderStateInterface", () => ({ GetSortValue: () => 1 }));

  const draw = add =>
  {
    add();
    renderer.BeginRendering(renderContext);
    const batches = new TriRenderBatchAccumulator();
    renderer.GetBatches(ADDITIVE, batches);
    renderer.DoneRendering(renderContext);
    return batches.GetBatches();
  };
  return { renderer, draw };
}

/** A ship in the scene with one attachment set, registered as the scene registers it. */
function shipWith(scene, renderer, set)
{
  const ship = new EveShip2();
  ship.attachments.Append(set);
  scene.objects.Append(ship);
  ship.RegisterWithQuadRenderer(renderer);
  return ship;
}

function spriteSet()
{
  const set = new EveSpriteSet(), item = new EveSpriteSetItem();
  set.effect = new Tr2Effect();
  set.effect.SetEffectPathName("res:/graphics/effect/managed/space/spaceobject/fx/blinkinglightspool.fx");
  set.sprites.Append(item);
  set.Rebuild();
  return set;
}

function planeSet()
{
  const set = new EvePlaneSet();
  set.effect = new Tr2Effect();
  set.effect.SetEffectPathName("res:/graphics/effect/managed/space/spaceobject/fx/planeglow.fx");
  set.effect.AddResourceTexture2D("Layer1Map", "res:/texture/fx/test.dds");
  set.planes.Append(new EvePlaneSetItem());
  set.Initialize();
  return set;
}

for (const [ kind, make ] of [ [ "sprite", spriteSet ], [ "plane", planeSet ] ])
test(`two ships share a ${kind} group, and the second still draws when the first is removed`, t =>
{
  const { renderer, draw } = setup(t), scene = new EveSpaceScene();
  const first = make(), second = make();
  const firstShip = shipWith(scene, renderer, first);
  shipWith(scene, renderer, second);
  assert.equal(renderer.GetEffectRecords().size, 1, "the same content is one group");

  scene.objects.Remove(scene.objects.indexOf(firstShip));
  blue.desMan.ProcessAllPendingDeletes();
  assert.equal(first.effect === null || first.effect.IsDestructed(), true, "the first ship ended with its effect");

  const batches = draw(() => second.AddToQuadRenderer(renderer, mat4.create(), 1, 0, null, 0));
  assert.equal(batches.length, 1);
  assert.equal(batches[0].instanceCount, 1, "the second ship's quad");
  assert.equal(batches[0].material.IsDestructed(), false);
});

test("a record's effect is the renderer's own, with the registered one's content", t =>
{
  const { renderer } = setup(t), set = planeSet();
  set.RegisterWithQuadRenderer(renderer);
  const [ record ] = renderer.GetEffectRecords().values();

  assert.notEqual(record.effect, set.effect);
  assert.equal(record.effect.GetHashValue(), set.effect.GetHashValue());
  assert.equal(record.effect.resources.length, 1);
  assert.notEqual(record.effect.resources[0], set.effect.resources[0]);
  assert.equal(record.effect.resources[0].resourcePath, "res:/texture/fx/test.dds");
  assert.equal(set.effect.IsDestructed(), false, "the set keeps its own");
});

test("a set with no effect registers; with a quad, drawing it throws until it has one and registers again (CE-378)", t =>
{
  const { renderer, draw } = setup(t), set = new EvePlaneSet();
  const quads = () => set.AddToQuadRenderer(renderer, mat4.create(), 1, 0, null, 0);

  set.RegisterWithQuadRenderer(renderer);
  assert.equal(renderer.GetEffectRecords().get(0).effect, null);
  assert.equal(draw(quads).length, 0, "no planes, no quads");

  set.planes.Append(new EvePlaneSetItem());
  set.Rebuild();
  assert.throws(() => draw(quads), TypeError);
  renderer.DoneRendering(Tr2RenderContext_GetMainThreadRenderContext());

  set.effect = planeSet().effect;
  set.RegisterWithQuadRenderer(renderer);
  assert.equal(draw(quads).length, 1);
});

test("a record's effect reads the registered one's variable store", t =>
{
  const { renderer } = setup(t), set = spriteSet(), store = new Tr2VariableStore();
  set.effect.SetVariableStore(store);
  set.RegisterWithQuadRenderer(renderer);
  const [ record ] = renderer.GetEffectRecords().values();
  assert.equal(record.effect.GetVariableStore(), store);
});

test("the impostor manager's record ends with its registration, and another manager's goes on", t =>
{
  const { renderer } = setup(t), manager = new Tr2ImpostorManager(), other = new Tr2ImpostorManager();
  const records = renderer.GetEffectRecords(), effect = records.get(manager._effectKey).effect;
  assert.notEqual(effect, manager.effect);

  manager.Destruct();
  assert.equal(records.has(manager._effectKey), false);
  blue.desMan.ProcessAllPendingDeletes();
  assert.equal(effect.IsDestructed(), true);
  assert.equal(records.get(other._effectKey).effect.IsDestructed(), false);
  other.Destruct();
});
