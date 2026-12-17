import { CjsGraphState } from "../../npm/dist/blue/exposure/graph/CjsGraphState.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { ICjsGraphRoot } from "../../npm/dist/blue/exposure/graph/index.js";
import { CjsBlueScheduler } from "../../npm/dist/blue/services/CjsBlueScheduler.js";
import { CjsBlueDesMan } from "../../npm/dist/blue/exposure/CjsBlueDesMan.js";
import { CjsBlueTraversal } from "../../npm/dist/blue/services/CjsBlueTraversal.js";

// The scheduler's clock: each frame is 1 ms, so a deadline of d allows d frames, as it did when deadlines were frames.
let clock = 0;
performance.now = () => clock;
function tick(scheduler)
{
  clock++;
  scheduler.Tick();
}

const whole = { resumable: false };
const resumable = { resumable: true };

test("a fresh whole walk waits at zero allowance until its deadline forces it", () =>
{
  const scheduler = new CjsBlueScheduler(), manager = { budget: 0 }, root = new ICjsGraphRoot();
  scheduler.AddManager(manager, "budget", 1, 1);
  scheduler.AddWalk(whole, [], 2, 2);

  const times = [];
  for (let frame = 0; frame < 3; frame++)
  {
    tick(scheduler);
    scheduler.RecordUse(manager, 3);
    times.push(scheduler.GetWalkTime(whole, root));
  }
  assert.deepEqual(times, [ 0, 0, Infinity ], "unknown cost does not bypass exhausted allowance before the deadline");
});

test("a fresh whole root cannot start after another root exhausts the walk's slice", () =>
{
  const scheduler = new CjsBlueScheduler(), first = new ICjsGraphRoot(), next = new ICjsGraphRoot();
  scheduler.AddWalk(whole, [], 2, 100);
  tick(scheduler);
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
    tick(scheduler);
    assert.equal(desMan.maxTimeForPendingDeletes, 1, "never 0, which the desMan, as Carbon, reads as no limit");
    assert.equal(ticker.mainThreadTimeSlice, 0.005);
    scheduler.RecordUse(desMan, 3);
  }
});

test("bug 1: what managers overran this frame comes out of the walks' time this frame only", () =>
{
  const scheduler = new CjsBlueScheduler(), desMan = new CjsBlueDesMan(), root = new ICjsGraphRoot();
  scheduler.AddManager(desMan, "maxTimeForPendingDeletes", 1, 1);
  scheduler.AddWalk(resumable, [], 4, 100);

  tick(scheduler);
  scheduler.RecordUse(desMan, 4);
  assert.equal(scheduler.GetWalkTime(resumable, root) > 0, true, "1 ms left of 4 after a 3 ms overrun");
  scheduler.RecordUse(desMan, 2);
  assert.equal(scheduler.GetWalkTime(resumable, root) > 0, false, "4 ms overrun: nothing left");

  tick(scheduler);
  assert.equal(scheduler.GetWalkTime(resumable, root) > 0, true, "no debt carries into the next frame");
});

test("a whole walk runs only when the root's last walk cost fits; a resumable one while anything is left", () =>
{
  const scheduler = new CjsBlueScheduler(), root = new ICjsGraphRoot();
  scheduler.AddWalk(whole, [], 5, 100);
  scheduler.AddWalk(resumable, [], 5, 100);
  tick(scheduler);

  assert.equal(scheduler.GetWalkTime(whole, root) > 0, true, "a root never walked costs nothing yet");
  scheduler.RecordWalk(whole, root, 3);
  assert.equal(root.__cjs.walkCost, 3, "the cost is kept in the root's __cjs");
  assert.equal(scheduler.GetWalkTime(whole, root) > 0, false, "3 ms does not fit in the 2 ms left");

  assert.equal(scheduler.GetWalkTime(resumable, root) > 0, true, "each walk has its own time");
  scheduler.RecordWalkPart(resumable, 5);
  assert.equal(scheduler.GetWalkTime(resumable, root) > 0, false, "nothing left");
  assert.equal(root.__cjs.walkCost, 3, "a part is not a whole walk's cost");
});

test("bug 3: a whole walk whose root never fits is forced once its pass's deadline has run", () =>
{
  const scheduler = new CjsBlueScheduler(), desMan = new CjsBlueDesMan(), root = new ICjsGraphRoot();
  const claims = new CjsBlueTraversal().CreateClaimsPlan(object => desMan.Claim(object));
  scheduler.AddManager(desMan, "maxTimeForPendingDeletes", 1, 1);
  scheduler.AddWalk(claims, [], 1, 3);

  tick(scheduler);
  scheduler.RecordWalk(claims, root, 1.5);
  const ran = [ scheduler.GetWalkTime(claims, root) > 0 ];
  for (let frame = 0; frame < 3; frame++)
  {
    tick(scheduler);
    ran.push(scheduler.GetWalkTime(claims, root) > 0);
  }
  assert.deepEqual(ran, [ false, false, false, true ], "1.5 ms never fits in 1 ms; past the 3 ms deadline it is forced");
});

test("a resumable walk is given its milliseconds; a forced walk Infinity; a deadline of d ms from the pass's start", () =>
{
  const scheduler = new CjsBlueScheduler(), root = new ICjsGraphRoot();
  scheduler.AddWalk(resumable, [], 4, 3);
  tick(scheduler);
  assert.equal(scheduler.GetWalkTime(resumable, root), 4);
  scheduler.RecordWalkPart(resumable, 3);
  assert.equal(scheduler.GetWalkTime(resumable, root), 1);
  scheduler.RecordWalkPart(resumable, 2);
  assert.equal(scheduler.GetWalkTime(resumable, root), 0);

  const times = [];
  for (let frame = 0; frame < 3; frame++)
  {
    tick(scheduler);
    scheduler.RecordWalkPart(resumable, 4);
    times.push(scheduler.GetWalkTime(resumable, root));
  }
  assert.deepEqual(times, [ 0, 0, Infinity ], "2 and 3 ms into the pass get nothing more; at 4 ms it is forced");
});

test("an overrun is taken once across the frame's walks: two 2 ms walks and a 1.5 ms overrun leave 2.5 ms", () =>
{
  const scheduler = new CjsBlueScheduler(), manager = { budget: 0 }, root = new ICjsGraphRoot();
  const first = { resumable: true }, second = { resumable: true };
  scheduler.AddManager(manager, "budget", 1, 1);
  scheduler.AddWalk(first, [], 2, 100);
  scheduler.AddWalk(second, [], 2, 100);

  tick(scheduler);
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
    scheduler.AddWalk(plan, [], slice, deadline);
    tick(scheduler);
    assert.equal(scheduler.GetWalkTime(plan, root), expected);
    assert.equal(root.__cjs, null);
  }
  const scheduler = new CjsBlueScheduler(), root = new ICjsGraphRoot();
  const plan = { resumable: false };
  scheduler.AddWalk(plan, [], 3, 100);
  tick(scheduler);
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
  scheduler.AddWalk(plan, [], 2, 100);
  tick(scheduler);
  assert.equal(scheduler.GetWalkTime(plan, root), Infinity);
  assert.equal(root.__cjs.constructor, CjsGraphState);
});

test("RecordWalk writes its root state without the legacy Graph helper", () =>
{
  const scheduler = new CjsBlueScheduler(), root = new ICjsGraphRoot();
  const plan = { resumable: false };
  scheduler.AddWalk(plan, [], 2, 100);
  tick(scheduler);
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
  tick(scheduler);
  assert.equal(manager.budget, 1);
  entry.slice = 4;
  tick(scheduler);
  assert.equal(manager.budget, 4);
});

test("RunWalks runs a resumable walk root by root within its slice, resuming next frame, and ends its pass", () =>
{
  const visited = [], roots = [ { name: "a" }, { name: "b" } ];
  const scheduler = new CjsBlueScheduler(), traversal = new CjsBlueTraversal();
  scheduler.traversal = traversal;
  const plan = traversal.keepAlivePlan;
  const entry = scheduler.AddWalk(plan, roots, 5, 100);
  const ended = [];
  const original = scheduler.EndPass.bind(scheduler);
  scheduler.EndPass = given => { ended.push(given); original(given); };
  let runs = 0;
  entry.walk = { Start: root => visited.push(root.name), Run: () => ++runs % 2 === 0, count: 0 };
  tick(scheduler);
  scheduler.RunWalks();
  assert.deepEqual(visited, [ "a" ], "a's walk stops part way");
  tick(scheduler);
  scheduler.RunWalks();
  assert.deepEqual(visited, [ "a", "b" ], "a resumes rather than starting again, ends, and b starts in the same frame");
  assert.deepEqual(ended, []);
  tick(scheduler);
  scheduler.RunWalks();
  assert.deepEqual(ended, [ plan ], "the pass ends after its last root");
  tick(scheduler);
  scheduler.RunWalks();
  assert.deepEqual(visited, [ "a", "b" ], "no pass begins before the last one's deadline has run");
  clock += 100;
  tick(scheduler);
  scheduler.RunWalks();
  assert.deepEqual(visited, [ "a", "b", "a" ], "the next pass reads the roots again");
});

/**
 * A stub walk over `size` objects that reaches one object per `cost` milliseconds of its budget, advancing the clock
 * by the time it takes.
 */
function stubWalk(size, cost)
{
  let reached = 0;
  return {
    count: 0,
    Start() { reached = 0; this.count = 0; },
    Run(budget)
    {
      const objects = Math.min(size - reached, Math.floor(budget / cost + 1e-9));
      reached += objects;
      this.count += objects;
      clock += objects * cost;
      return reached === size;
    }
  };
}

/** Runs frames of 1 ms until `until` answers true or `frames` have run, answering the frames run. */
function runFrames(scheduler, frames, until)
{
  for (let frame = 1; frame <= frames; frame++)
  {
    tick(scheduler);
    scheduler.RunWalks();
    if (until()) return frame;
  }
  return frames;
}

test("a small pass spreads across its deadline rather than finishing in a few frames", () =>
{
  const scheduler = new CjsBlueScheduler(), plan = { resumable: true };
  const entry = scheduler.AddWalk(plan, [ {} ], 5, 100, "spread");
  entry.walk = stubWalk(200, 0.01);
  const passes = [];
  const original = scheduler.EndPass.bind(scheduler);
  scheduler.EndPass = given => { passes.push({ start: entry.passStart, end: clock }); original(given); };

  runFrames(scheduler, 400, () => passes.length === 2);
  assert.equal(passes.length, 2);
  assert.equal(passes[0].end - passes[0].start < 3, true, "the first pass has no count to size by: it runs at its slice");
  assert.equal(passes[1].start - passes[0].start >= 100, true, "the second begins once the first's deadline has run");
  const spread = passes[1].end - passes[1].start;
  assert.equal(spread >= 95 && spread <= 101, true, `the second is spread over its 100 ms deadline (took ${spread} ms)`);
});

test("a pass never begins again before its deadline has run", () =>
{
  const scheduler = new CjsBlueScheduler(), plan = { resumable: true }, root = {}, begun = [];
  const roots = { *[Symbol.iterator]() { begun.push(clock); yield root; } };
  const entry = scheduler.AddWalk(plan, roots, 5, 50, "restart");
  entry.walk = stubWalk(10, 0.01);

  runFrames(scheduler, 200, () => false);
  assert.equal(begun.length >= 3, true, "passes keep beginning");
  for (let i = 1; i < begun.length; i++)
  {
    const gap = begun[i] - begun[i - 1];
    assert.equal(gap >= 50 && gap < 52, true, `each pass begins at the first frame after the last one's 50 ms (gap ${gap})`);
  }
});

test("a large pass still finishes by its deadline", () =>
{
  const scheduler = new CjsBlueScheduler(), plan = { resumable: true };
  const entry = scheduler.AddWalk(plan, [ {} ], 0.05, 20, "large");
  entry.walk = stubWalk(1000, 0.01);
  let end = null;
  const original = scheduler.EndPass.bind(scheduler);
  scheduler.EndPass = given => { end = scheduler._now; original(given); };

  tick(scheduler);
  scheduler.RunWalks();
  const start = entry.passStart;
  runFrames(scheduler, 100, () => end !== null);
  assert.notEqual(end, null);
  assert.equal(end - start > 20, true, "its 0.05 ms slice cannot finish 10 ms of walking in 20 frames");
  assert.equal(end - start < 22, true, "it is forced on the first frame past its deadline and finishes in that frame");
});

test("the keep-alive plan renews an object whatever its display", () =>
{
  const visit = new CjsBlueTraversal().keepAlivePlan.visit, renewed = [];
  const hidden = { display: false, KeepAlive() { renewed.push(this); } };
  const drawn = { display: true, KeepAlive() { renewed.push(this); } };
  visit(hidden);
  visit(drawn);
  assert.deepEqual(renewed, [ hidden, drawn ], "display is only the object's own flag");
});

test("a root queued for keep-alive is walked once, whole, at this frame's RunWalks, and not again unless asked", () =>
{
  const scheduler = new CjsBlueScheduler(), kept = [], root = {};
  scheduler.traversal = { KeepGraphAlive: given => kept.push(given) };
  scheduler.QueueKeepAlive(root);
  scheduler.QueueKeepAlive(root);
  tick(scheduler);
  scheduler.RunWalks();
  assert.deepEqual(kept, [ root ]);
  tick(scheduler);
  scheduler.RunWalks();
  assert.deepEqual(kept, [ root ], "nothing is held past the frame");
});

test("a sliced walk counts its time and the objects it reached each frame in its own entries", () =>
{
  const scheduler = new CjsBlueScheduler(), plan = { resumable: true };
  const entry = scheduler.AddWalk(plan, [ {} ], 5, 100, "probe");
  let count = 0;
  entry.walk = { Start: () => { count = 0; }, Run: () => { count += 3; return true; }, get count() { return count; } };
  tick(scheduler);
  scheduler.RunWalks();
  entry.objects.Capture();
  entry.time.Capture();
  assert.equal(entry.objects.GetName(), "Blue/scheduler/probe/objects");
  assert.equal(entry.objects.GetValue(), 3);
  assert.equal(entry.time.GetName(), "Blue/scheduler/probe/time");
});
