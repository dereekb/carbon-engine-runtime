import assert from "node:assert/strict";
import { test } from "node:test";
import { ICjsGraphRoot } from "../../src/global/graph/index.js";
import { CjsBlueScheduler } from "../../src/blue/services/CjsBlueScheduler.js";
import { CjsBlueDesMan } from "../../src/blue/exposure/CjsBlueDesMan.js";

const whole = { resumable: false };
const resumable = { resumable: true };

test("each manager's slice becomes its allowance, written to its own budget member in its own unit", () =>
{
  const scheduler = new CjsBlueScheduler(), desMan = new CjsBlueDesMan(), ticker = { mainThreadTimeSlice: 0.005 };
  scheduler.AddManager(desMan, "maxTimeForPendingDeletes", 1, 1);
  scheduler.AddManager(ticker, "mainThreadTimeSlice", 5, 1000);
  assert.equal(scheduler.GetFrameBudget(), 6);

  desMan.maxTimeForPendingDeletes = 7;
  scheduler.BeginFrame();
  assert.equal(desMan.maxTimeForPendingDeletes, 1);
  assert.equal(ticker.mainThreadTimeSlice, 0.005);
});

test("an overrun comes out of later frames: allowance = max(0, slice - overrun) until it is paid back", () =>
{
  const scheduler = new CjsBlueScheduler(), manager = { budget: 0 };
  scheduler.AddManager(manager, "budget", 4, 1);

  scheduler.BeginFrame();
  scheduler.RecordUse(manager, 3);
  scheduler.RecordUse(manager, 7);

  scheduler.BeginFrame();
  assert.equal(manager.budget, 0, "6 ms over a 4 ms slice: nothing this frame");
  scheduler.BeginFrame();
  assert.equal(manager.budget, 2, "the last 2 ms are paid back");
  scheduler.BeginFrame();
  assert.equal(manager.budget, 4);
});

test("a whole walk runs only when the root's last walk cost fits; a resumable one while anything is left", () =>
{
  const scheduler = new CjsBlueScheduler(), walker = { budget: 0 }, root = new ICjsGraphRoot();
  scheduler.AddManager(walker, "budget", 5, 1);
  scheduler.BeginFrame();

  assert.equal(scheduler.CanWalk(walker, root, whole, false), true, "a root never walked costs nothing yet");
  scheduler.RecordWalk(walker, root, 3);
  assert.equal(root.__cjs.walkCost, 3, "the cost is kept in the root's __cjs");

  assert.equal(scheduler.CanWalk(walker, root, whole, false), false, "3 ms does not fit in the 2 ms left");
  assert.equal(scheduler.CanWalk(walker, root, resumable, false), true);

  scheduler.RecordUse(walker, 2);
  assert.equal(scheduler.CanWalk(walker, root, resumable, false), false, "nothing left");
});

test("a deadline forces a walk past the budget, and the overrun comes out of later frames", () =>
{
  const scheduler = new CjsBlueScheduler(), walker = { budget: 0 }, root = new ICjsGraphRoot();
  scheduler.AddManager(walker, "budget", 5, 1);
  scheduler.BeginFrame();
  scheduler.RecordWalk(walker, root, 12);

  scheduler.BeginFrame();
  assert.equal(scheduler.CanWalk(walker, root, whole, false), false);
  assert.equal(scheduler.CanWalk(walker, root, whole, true), true);
  scheduler.RecordWalk(walker, root, 12);

  const budgets = [];
  for (let frame = 0; frame < 4; frame++)
  {
    scheduler.BeginFrame();
    budgets.push(walker.budget);
  }
  assert.deepEqual(budgets, [ 0, 0, 1, 5 ], "2 ms still owed plus 12, less 5 paid back each frame");
});
