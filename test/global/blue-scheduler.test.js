import { CjsGraphState } from "../../npm/dist/global/graph/CjsGraphState.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { ICjsGraphRoot } from "../../npm/dist/global/graph/index.js";
import { CjsBlueScheduler } from "../../npm/dist/blue/services/CjsBlueScheduler.js";
import { CjsBlueDesMan } from "../../npm/dist/blue/exposure/CjsBlueDesMan.js";
import { CjsBlueTraversal } from "../../npm/dist/blue/services/CjsBlueTraversal.js";

const whole = { resumable: false };
const resumable = { resumable: true };

test("a fresh whole walk waits at zero allowance until its deadline forces it", () =>
{
  const scheduler = new CjsBlueScheduler(), manager = { budget: 0 }, root = new ICjsGraphRoot();
  scheduler.AddManager(manager, "budget", 1, 1);
  scheduler.AddWalk(whole, 2, 2);

  const times = [];
  for (let frame = 0; frame < 3; frame++)
  {
    scheduler.Tick();
    scheduler.RecordUse(manager, 3);
    times.push(scheduler.GetWalkTime(whole, root));
  }
  assert.deepEqual(times, [ 0, 0, Infinity ], "unknown cost does not bypass exhausted allowance before the deadline");
});

test("a fresh whole root cannot start after another root exhausts the walk's slice", () =>
{
  const scheduler = new CjsBlueScheduler(), first = new ICjsGraphRoot(), next = new ICjsGraphRoot();
  scheduler.AddWalk(whole, 2, 100);
  scheduler.Tick();
  assert.equal(scheduler.GetWalkTime(whole, first), Infinity, "a fresh root may start while allowance is positive");
  scheduler.RecordWalk(whole, first, 2);
  assert.equal(scheduler.GetWalkTime(whole, next), 0);
});

test("bug 1: each manager's own slice is written to its budget member in its unit, every frame, whatever it overran", () =>
{
  const scheduler = new CjsBlueScheduler(), desMan = new CjsBlueDesMan(), ticker = { mainThreadTimeSlice: 0 };
  scheduler.AddManager(desMan, "maxTimeForPendingDeletes", 1, 1);
  scheduler.AddManager(ticker, "mainThreadTimeSlice", 5, 1000);

  for (let frame = 0; frame < 4; frame++)
  {
    desMan.maxTimeForPendingDeletes = 7;
    scheduler.Tick();
    assert.equal(desMan.maxTimeForPendingDeletes, 1, "never 0, which the desMan, as Carbon, reads as no limit");
    assert.equal(ticker.mainThreadTimeSlice, 0.005);
    scheduler.RecordUse(desMan, 3);
  }
});

test("bug 1: what managers overran this frame comes out of the walks' time this frame only", () =>
{
  const scheduler = new CjsBlueScheduler(), desMan = new CjsBlueDesMan(), root = new ICjsGraphRoot();
  scheduler.AddManager(desMan, "maxTimeForPendingDeletes", 1, 1);
  scheduler.AddWalk(resumable, 4, 100);

  scheduler.Tick();
  scheduler.RecordUse(desMan, 4);
  assert.equal(scheduler.GetWalkTime(resumable, root) > 0, true, "1 ms left of 4 after a 3 ms overrun");
  scheduler.RecordUse(desMan, 2);
  assert.equal(scheduler.GetWalkTime(resumable, root) > 0, false, "4 ms overrun: nothing left");

  scheduler.Tick();
  assert.equal(scheduler.GetWalkTime(resumable, root) > 0, true, "no debt carries into the next frame");
});

test("a whole walk runs only when the root's last walk cost fits; a resumable one while anything is left", () =>
{
  const scheduler = new CjsBlueScheduler(), root = new ICjsGraphRoot();
  scheduler.AddWalk(whole, 5, 100);
  scheduler.AddWalk(resumable, 5, 100);
  scheduler.Tick();

  assert.equal(scheduler.GetWalkTime(whole, root) > 0, true, "a root never walked costs nothing yet");
  scheduler.RecordWalk(whole, root, 3);
  assert.equal(root.__cjs.walkCost, 3, "the cost is kept in the root's __cjs");
  assert.equal(scheduler.GetWalkTime(whole, root) > 0, false, "3 ms does not fit in the 2 ms left");

  assert.equal(scheduler.GetWalkTime(resumable, root) > 0, true, "each walk has its own time");
  scheduler.RecordWalkPart(resumable, 5);
  assert.equal(scheduler.GetWalkTime(resumable, root) > 0, false, "nothing left");
  assert.equal(root.__cjs.walkCost, 3, "a part is not a whole walk's cost");
});

test("bug 3: the claims walk has its own entry, and its deadline forces it when it never fits", () =>
{
  const scheduler = new CjsBlueScheduler(), desMan = new CjsBlueDesMan(), root = new ICjsGraphRoot();
  const claims = new CjsBlueTraversal().CreateClaimsPlan(object => desMan.Claim(object));
  scheduler.AddManager(desMan, "maxTimeForPendingDeletes", 1, 1);
  scheduler.AddWalk(claims, 1, 3);

  scheduler.Tick();
  scheduler.RecordWalk(claims, root, 1.5);
  scheduler.EndPass(claims);

  const ran = [];
  for (let frame = 0; frame < 4; frame++)
  {
    scheduler.Tick();
    ran.push(scheduler.GetWalkTime(claims, root) > 0);
  }
  assert.deepEqual(ran, [ false, false, false, true ], "1.5 ms never fits in 1 ms; after three frames it is forced");

  scheduler.RecordWalk(claims, root, 1.5);
  scheduler.EndPass(claims);
  scheduler.Tick();
  assert.equal(scheduler.GetWalkTime(claims, root) > 0, false, "a completed pass starts the deadline again");
});

test("a resumable walk is given its milliseconds; a forced walk Infinity; a deadline of d allows d frames", () =>
{
  const scheduler = new CjsBlueScheduler(), root = new ICjsGraphRoot();
  scheduler.AddWalk(resumable, 4, 3);
  scheduler.Tick();
  assert.equal(scheduler.GetWalkTime(resumable, root), 4);
  scheduler.RecordWalkPart(resumable, 3);
  assert.equal(scheduler.GetWalkTime(resumable, root), 1);
  scheduler.RecordWalkPart(resumable, 2);
  assert.equal(scheduler.GetWalkTime(resumable, root), 0);

  scheduler.EndPass(resumable);
  const times = [];
  for (let frame = 0; frame < 4; frame++)
  {
    scheduler.Tick();
    scheduler.RecordWalkPart(resumable, 4);
    times.push(scheduler.GetWalkTime(resumable, root));
  }
  assert.deepEqual(times, [ 0, 0, 0, Infinity ], "three frames to finish, then forced");
});

test("an overrun is taken once across the frame's walks: two 2 ms walks and a 1.5 ms overrun leave 2.5 ms", () =>
{
  const scheduler = new CjsBlueScheduler(), manager = { budget: 0 }, root = new ICjsGraphRoot();
  const first = { resumable: true }, second = { resumable: true };
  scheduler.AddManager(manager, "budget", 1, 1);
  scheduler.AddWalk(first, 2, 100);
  scheduler.AddWalk(second, 2, 100);

  scheduler.Tick();
  scheduler.RecordUse(manager, 2.5);
  assert.equal(scheduler.GetWalkTime(first, root), 2, "the first walk keeps its slice");
  scheduler.RecordWalkPart(first, 2);
  assert.equal(scheduler.GetWalkTime(second, root), 0.5, "the second gets what is left of the walks' time");
});

test("state allocation stays behind scheduler early returns and preserves existing fields", () =>
{
  for (const [plan, slice, deadline, expected] of [
    [ { resumable: true }, 2, 100, 2 ],
    [ { resumable: false }, 0, 100, 0 ],
    [ { resumable: false }, 0, 0, Infinity ]
  ])
  {
    const scheduler = new CjsBlueScheduler(), root = new ICjsGraphRoot();
    scheduler.AddWalk(plan, slice, deadline);
    scheduler.Tick();
    assert.equal(scheduler.GetWalkTime(plan, root), expected);
    assert.equal(root.__cjs, null);
  }
  const scheduler = new CjsBlueScheduler(), root = new ICjsGraphRoot();
  const plan = { resumable: false };
  scheduler.AddWalk(plan, 3, 100);
  scheduler.Tick();
  assert.equal(scheduler.GetWalkTime(plan, root), Infinity);
  const state = root.__cjs;
  assert.equal(state.constructor, CjsGraphState);
  state.guid = 37;
  state.state = CjsGraphState.State.PENDING;
  scheduler.RecordWalk(plan, root, 1);
  assert.equal(root.__cjs, state);
  assert.equal(state.walkCost, 1);
  assert.equal(state.guid, 37);
  assert.equal(state.state, CjsGraphState.State.PENDING);
  const untouched = new ICjsGraphRoot();
  scheduler.RecordWalk(plan, untouched, 0.5);
  assert.equal(untouched.__cjs.constructor, CjsGraphState);
  assert.equal(untouched.__cjs.walkCost, 0.5);
});

test("GetWalkTime reads its root state without the legacy Graph helper", () =>
{
  const scheduler = new CjsBlueScheduler(), root = new ICjsGraphRoot();
  const plan = { resumable: false };
  scheduler.AddWalk(plan, 2, 100);
  scheduler.Tick();
  assert.equal(scheduler.GetWalkTime(plan, root), Infinity);
  assert.equal(root.__cjs.constructor, CjsGraphState);
});

test("RecordWalk writes its root state without the legacy Graph helper", () =>
{
  const scheduler = new CjsBlueScheduler(), root = new ICjsGraphRoot();
  const plan = { resumable: false };
  scheduler.AddWalk(plan, 2, 100);
  scheduler.Tick();
  scheduler.RecordWalk(plan, root, 1);
  assert.equal(root.__cjs.walkCost, 1);
  assert.equal(scheduler.GetWalkTime(plan, root), Infinity);
});

test("Run walks the plan whole from each root, through its traversal", () =>
{
  const scheduler = new CjsBlueScheduler(), walked = [], plan = { resumable: false }, roots = [ {}, {} ];
  scheduler.traversal = { Walk: (root, given) => walked.push([ root, given ]) };
  scheduler.Run(plan, roots);
  assert.deepEqual(walked, [ [ roots[0], plan ], [ roots[1], plan ] ]);
});

test("AddManager answers its entry, and a changed slice reaches the budget member at the next Tick", () =>
{
  const scheduler = new CjsBlueScheduler(), manager = { budget: 0 };
  const entry = scheduler.AddManager(manager, "budget", 1, 1);
  scheduler.Tick();
  assert.equal(manager.budget, 1);
  entry.slice = 4;
  scheduler.Tick();
  assert.equal(manager.budget, 4);
});
