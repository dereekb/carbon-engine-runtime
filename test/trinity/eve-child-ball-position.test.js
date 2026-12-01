// EveChildUpdateParams.ballPosition (IEveSpaceObjectChild.h:46-47): the root space object's translation curve,
// handed down to effect children and read by EveChildAudio and EveChildContainer's observers.
import test from "node:test";
import assert from "node:assert/strict";
import {
  EveChildAudio,
  EveChildContainer,
  EveChildUpdateParams,
  EveEffectRoot2,
  EveSpaceObject2,
  EveSpaceObjectChild,
  TriObserverLocal
} from "../../npm/dist/trinity/index.js";
import { ITr2AudEmitter } from "../../npm/dist/audio/trinity/trinityAudioApi/ITr2AudEmitter.js";
import { UpdateContext } from "../support/eveUpdateContext.js";

/** A translation curve standing in for a destiny ball. */
function Ball()
{
  return {
    Update__Ticks(_time, out) { return out; },
    GetValueDotAt__Ticks(_time, out) { return out; }
  };
}

/** An effect child that records the ball position of each update it receives. */
function RecordingChild(seen)
{
  return Object.assign(new EveSpaceObjectChild(), {
    IsAlwaysOn() { return false; },
    UpdateSyncronous(_context, params) { seen.push([ "sync", params.ballPosition ]); },
    UpdateAsyncronous(_context, params) { seen.push([ "async", params.ballPosition ]); }
  });
}

/**
 * A TriObserverLocal whose m_parentBall records the balls it is given. The ITr2AudParentBall cast that fills
 * m_parentBall (TriObserverLocal.cpp:62, 104) is not ported, so the test sets it directly.
 */
function RecordingObserver(balls)
{
  const observer = new TriObserverLocal();
  observer._parentBall = { SetParentBall(ball) { balls.push(ball); } };
  return observer;
}

test("EveChildUpdateParams declares ballPosition null and Copy carries it", () =>
{
  const params = new EveChildUpdateParams();
  assert.equal(params.ballPosition, null);

  const ball = Ball();
  params.ballPosition = ball;
  assert.equal(new EveChildUpdateParams().Copy(params).ballPosition, ball);
});

test("EveSpaceObject2 hands its translation curve to observers and effect children (cpp:577, 592, 717)", () =>
{
  const object = new EveSpaceObject2();
  object.translationCurve = Ball();
  const seen = [];
  Array.prototype.push.call(object.effectChildren, RecordingChild(seen));
  const balls = [];
  object.AddObserver(RecordingObserver(balls));

  object.UpdateSyncronous(UpdateContext({ time: 4 }));
  object.UpdateAsyncronous(UpdateContext({ time: 4, highDetailThreshold: 100 }));

  assert.deepEqual(balls, [ object.translationCurve ]);
  assert.deepEqual(seen, [ [ "sync", object.translationCurve ], [ "async", object.translationCurve ] ]);
});

test("EveEffectRoot2 hands its translation curve to observers and effect children (cpp:209, 224, 273)", () =>
{
  const effect = new EveEffectRoot2();
  effect.translationCurve = Ball();
  const seen = [];
  Array.prototype.push.call(effect.effectChildren, RecordingChild(seen));
  const balls = [];
  effect.observers.push(RecordingObserver(balls));

  effect.UpdateSyncronous(UpdateContext({ time: 4 }));
  effect.UpdateAsyncronous(UpdateContext({ time: 4, highDetailThreshold: 100 }));

  assert.deepEqual(balls, [ effect.translationCurve ]);
  assert.deepEqual(seen, [ [ "sync", effect.translationCurve ], [ "async", effect.translationCurve ] ]);
});

test("EveChildAudio gives the params' ball to its emitter while unmuted (cpp:105-110)", () =>
{
  class Emitter extends ITr2AudEmitter
  {
    SetPosition() {}
  }
  const child = new EveChildAudio();
  child.audioEmitter = new Emitter();
  const balls = [];
  // The ITr2AudParentBall cast that fills m_parentBall (cpp:23, 41) is not ported.
  child._parentBall = { SetParentBall(ball) { balls.push(ball); } };
  const params = new EveChildUpdateParams();
  params.ballPosition = Ball();

  child.UpdateSyncronous(UpdateContext(), params);
  assert.deepEqual(balls, [ params.ballPosition ]);

  child.mute = true;
  child.UpdateSyncronous(UpdateContext(), params);
  assert.equal(balls.length, 1, "a muted child leaves the emitter alone");
});

test("EveChildContainer passes the ball to its children and places its observers in the async pass (cpp:504-507, 602-605, 631-635)", () =>
{
  const container = new EveChildContainer();
  const seen = [];
  Array.prototype.push.call(container.objects, RecordingChild(seen));
  const balls = [];
  container.observers.push(RecordingObserver(balls));
  const params = new EveChildUpdateParams();
  params.ballPosition = Ball();

  container.UpdateSyncronous(UpdateContext(), params);
  assert.deepEqual(balls, [], "the sync pass leaves the observers alone");

  container.UpdateAsyncronous(UpdateContext(), params);
  assert.deepEqual(balls, [ params.ballPosition ]);
  assert.deepEqual(seen, [ [ "sync", params.ballPosition ], [ "async", params.ballPosition ] ]);
});
