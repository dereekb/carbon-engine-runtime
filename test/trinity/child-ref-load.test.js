import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { EveChildContainer, EveChildProceduralContainer, EveChildRef, EveProceduralMethodCycling, EveProceduralMethodCyclingParameter, EveSpaceScene } from "../../npm/dist/trinity/index.js";

// Carbon's LoadObject returns the child before anyone can call the ref (EveChildRef.cpp:342-360). Ours arrives later:
// what is called meanwhile waits for it, and the ref says how far its load is.

const { UNINITIALIZED, LOADING, LOADED, FAILED } = EveChildRef.LoadState ?? {};
const tick = () => new Promise(resolve => setImmediate(resolve));

/** Holds every load until the test lets its file arrive. */
function holdLoads(t)
{
  const loads = [];
  t.mock.method(blue.resMan, "LoadObject", path => new Promise(resolve => loads.push({ path, resolve })));
  return loads;
}

/** A ref loading `path`. */
function loadingRef(path = "res:/child.red")
{
  const ref = new EveChildRef();
  ref.SetResPath(path);
  return ref;
}

/** A container that records the calls forwarded to it, with the parent it had at each. */
function recordingChild(t)
{
  const child = new EveChildContainer(), calls = [];
  for (const name of [ "SetControllerVariable", "HandleControllerEvent", "StartControllers", "PlayCurveSet", "StopCurveSet", "PlayAllCurveSets",
    "StopAllCurveSets", "UpdateCurveSet", "SetProceduralContainerVariable", "SetShaderOption", "ChangeLOD", "RegisterWithQuadRenderer",
    "SetInheritProperties", "AddToEffectChildrenList", "RemoveFromEffectChildrenList" ])
    t.mock.method(child, name, (...args) => { calls.push([ name, ...args ]); });
  return { child, calls };
}

test("every call that changes the child waits for it and is made in order", async t =>
{
  const loads = holdLoads(t), ref = loadingRef(), { child, calls } = recordingChild(t);
  const effect = new EveChildContainer(), colors = [], quadRenderer = {};
  const made = [ [ "SetProceduralContainerVariable", "size", 2 ], [ "SetControllerVariable", "heat", 1 ], [ "StartControllers" ],
    [ "HandleControllerEvent", "fire" ], [ "PlayCurveSet", "Loop", "range" ], [ "UpdateCurveSet", "Loop", 5 ], [ "StopCurveSet", "Loop" ],
    [ "PlayAllCurveSets" ], [ "SetShaderOption", "FOG", "ON" ], [ "ChangeLOD", 2 ], [ "RegisterWithQuadRenderer", quadRenderer ],
    [ "SetInheritProperties", colors ], [ "AddToEffectChildrenList", effect ], [ "RemoveFromEffectChildrenList", effect ] ];
  for (const [ name, ...args ] of made) ref[name](...args);
  assert.deepEqual(calls, []);

  loads[0].resolve(child);
  await tick();
  assert.deepEqual(calls, made);

  ref.SetControllerVariable("heat", 3);
  assert.deepEqual(calls.at(-1), [ "SetControllerVariable", "heat", 3 ], "and goes straight through afterwards");
});

test("StopAllCurveSets reaches no child, as Carbon's ref does not forward it", async t =>
{
  const loads = holdLoads(t), ref = loadingRef(), { child, calls } = recordingChild(t);
  ref.StopAllCurveSets();
  loads[0].resolve(child);
  await tick();
  ref.StopAllCurveSets();
  assert.deepEqual(calls, [], "ITr2CurveSetOwner.h's empty body");
});

test("the child has its parent, its owner and its components before the first waiting call", async t =>
{
  const loads = holdLoads(t), ref = loadingRef(), child = new EveChildContainer(), owner = new EveChildContainer(), seen = [];
  ref.SetOwner(owner);
  ref.Register(new EveSpaceScene().componentRegistry);
  t.mock.method(child, "StartControllers", () => seen.push(child.GetParent(), child.GetOwner(), child.IsInRegistry()));
  ref.StartControllers();
  loads[0].resolve(child);
  await tick();
  assert.deepEqual(seen, [ ref, owner, true ]);
});

test("calls made for a child that is replaced go with it", async t =>
{
  const loads = holdLoads(t), ref = loadingRef("res:/first.red");
  ref.SetControllerVariable("heat", 1);
  ref.SetResPath("res:/second.red");
  ref.StartControllers();
  const first = recordingChild(t), second = recordingChild(t);
  loads[0].resolve(first.child);
  loads[1].resolve(second.child);
  await tick();
  assert.equal(ref.child, second.child);
  assert.deepEqual(first.calls, []);
  assert.deepEqual(second.calls, [ [ "StartControllers" ] ]);

  ref.Reload();
  ref.HandleControllerEvent("fire");
  const third = recordingChild(t);
  loads[2].resolve(third.child);
  await tick();
  assert.deepEqual(second.calls, [ [ "StartControllers" ] ]);
  assert.deepEqual(third.calls, [ [ "HandleControllerEvent", "fire" ] ]);
});

test("a waiting call that reloads the ref leaves the rest to the next child", async t =>
{
  const loads = holdLoads(t), ref = loadingRef(), first = recordingChild(t), second = recordingChild(t);
  first.child.HandleControllerEvent.mock.mockImplementation(() => ref.Reload());
  ref.HandleControllerEvent("reload");
  ref.StartControllers();
  loads[0].resolve(first.child);
  await tick();
  assert.deepEqual(first.calls, []);
  loads[1].resolve(second.child);
  await tick();
  assert.deepEqual(second.calls, [ [ "StartControllers" ] ]);
});

test("a ref that is not loading keeps nothing, as Carbon's has no child then", async t =>
{
  const loads = holdLoads(t), ref = new EveChildRef(), { child, calls } = recordingChild(t);
  ref.SetAutoLoadBlocker(true);
  ref.SetResPath("res:/child.red");
  ref.StartControllers();
  ref.Reload(true);
  loads[0].resolve(child);
  await tick();
  assert.deepEqual(calls, []);
});

test("a selected procedural child gets its container's variables though it loads later", async t =>
{
  const loads = holdLoads(t), container = new EveChildProceduralContainer(), method = new EveProceduralMethodCycling();
  const parameter = new EveProceduralMethodCyclingParameter(), { child, calls } = recordingChild(t);
  parameter.child = new EveChildRef();
  parameter.OnModified("child");
  parameter.child.SetResPath("res:/child.red");
  t.mock.method(method, "GetSelectedChild", () => parameter.GetChild());
  container.selectionMethod = method;
  container.SetProceduralContainerVariable("size", 2);
  parameter.Load();
  container.ConfigureSelectedObject();
  loads[0].resolve(child);
  await tick();
  assert.deepEqual(calls, [ [ "SetProceduralContainerVariable", "size", 2 ] ]);
});

test("the load state follows the load, its failure and its retry", async t =>
{
  const loads = holdLoads(t), ref = new EveChildRef(), states = [];
  const note = () => states.push([ ref.GetLoadState(), ref.IsComplete() ]);
  note();
  ref.SetResPath("res:/missing.red");
  note();
  loads[0].resolve(null);
  await tick();
  note();
  ref.Reload();
  note();
  loads[1].resolve(new EveChildContainer());
  await tick();
  note();
  assert.deepEqual(states, [ [ UNINITIALIZED, false ], [ LOADING, false ], [ FAILED, true ], [ LOADING, false ], [ LOADED, true ] ]);
});

test("a failed load drops its waiting calls, and an object that is no child fails", async t =>
{
  const loads = holdLoads(t), ref = loadingRef(), { child, calls } = recordingChild(t);
  ref.StartControllers();
  loads[0].resolve(new EveSpaceScene());
  await tick();
  assert.equal(ref.GetLoadState(), FAILED);
  ref.Reload();
  loads[1].resolve(child);
  await tick();
  assert.deepEqual(calls, []);
});

test("an empty path fails, as Carbon's does", async () =>
{
  const ref = new EveChildRef();
  ref.Reload();
  await tick();
  assert.equal(ref.GetLoadState(), FAILED);
});

test("a cancelled load leaves the ref uninitialized; a finished one is not undone", async t =>
{
  const loads = holdLoads(t), ref = loadingRef(), late = new EveChildContainer(), { child, calls } = recordingChild(t);
  ref.StartControllers();
  ref.CancelPendingLoad();
  assert.equal(ref.GetLoadState(), UNINITIALIZED);
  loads[0].resolve(late);
  await tick();
  assert.equal(ref.GetLoadState(), UNINITIALIZED);
  assert.equal(late.IsDestructed(), true);

  ref.Reload();
  loads[1].resolve(child);
  await tick();
  assert.deepEqual(calls, []);
  ref.CancelPendingLoad();
  assert.equal(ref.GetLoadState(), LOADED);
});
