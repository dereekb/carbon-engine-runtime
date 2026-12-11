// Native audio/src/AudGameObjResource.cpp:513-525,560-566;
// AudEmitter.cpp:54-57 and AudEmitter_Blue.cpp:12-16.
import test from "node:test";
import assert from "node:assert/strict";
import { AudEmitter } from "../../npm/dist/audio/trinity/audio/AudEmitter.js";
import { AudGameObjResource } from "../../npm/dist/audio/trinity/audio/AudGameObjResource.js";

function withEmitter(run)
{
  const previous = {
    manager: AudGameObjResource.manager,
    backend: AudGameObjResource.backend,
    repository: AudGameObjResource.staticDataRepository
  };
  try
  {
    AudGameObjResource.manager = null;
    AudGameObjResource.staticDataRepository = null;
    const emitter = new AudEmitter();
    const calls = [];
    AudGameObjResource.manager = { enabled: true };
    AudGameObjResource.backend = {
      RegisterGameObj(id, name) { calls.push([ "register", id, name ]); },
      SetPosition(id, front, top, position)
      {
        // Orthonormalization may produce -0; compare orientation numerically.
        const components = values => Array.from(values, value => value === 0 ? 0 : value);
        calls.push([ "position", id, components(front), components(top), [ ...position ] ]);
      }
    };
    const postEvent = emitter.PostEvent;
    emitter.PostEvent = function(name)
    {
      calls.push([ "event", name, this.eventPrefix, this._gameObjRegistered ]);
      return postEvent.call(this, name);
    };
    run(emitter, calls);
  }
  finally
  {
    AudGameObjResource.manager = previous.manager;
    AudGameObjResource.backend = previous.backend;
    AudGameObjResource.staticDataRepository = previous.repository;
  }
}

test("inherited named overload copies placement before register, placement and configured event", () =>
{
  withEmitter((emitter, calls) =>
  {
    const position = [ 12, -4, 7 ];
    const heldPosition = emitter.position;
    emitter.eventName = "start";
    assert.equal(emitter.Initialize__WithParameters("engine", "ship_", position), undefined);
    assert.equal(emitter.name, "engine");
    assert.equal(emitter.eventPrefix, "ship_");
    assert.equal(emitter.position, heldPosition);
    assert.deepEqual([ ...heldPosition ], [ 12, -4, 7 ]);
    position[0] = 99;
    assert.equal(heldPosition[0], 12);
    assert.deepEqual(calls, [
      [ "register", emitter.ID, "engine" ],
      [ "position", emitter.ID, [ 0, 0, 1 ], [ 0, 1, 0 ], [ 12, -4, 7 ] ],
      [ "event", "start", "ship_", true ]
    ]);
    assert.equal(emitter._hasReceivedPosition, false);
    emitter.SetPosition([ 0, 0, 1 ], [ 0, 1, 0 ], [ 1, 2, 3 ]);
    assert.equal(emitter._hasReceivedPosition, true);
  });
});

test("named overload invokes the virtual no-argument initializer after assigning all inputs", () =>
{
  withEmitter((emitter, calls) =>
  {
    const initialized = [];
    emitter.Initialize = function(...args)
    {
      initialized.push([ args, this.name, this.eventPrefix, [ ...this.position ] ]);
      return AudGameObjResource.prototype.Initialize.call(this);
    };
    emitter.Initialize__WithParameters("virtual", "prefix", [ 3, 5, 8 ]);
    assert.deepEqual(initialized, [ [ [], "virtual", "prefix", [ 3, 5, 8 ] ] ]);
    assert.deepEqual(calls.map(call => call[0]), [ "register", "position" ]);
  });
});

test("no-argument initialization preserves graph-populated fields and returns true", () =>
{
  withEmitter((emitter, calls) =>
  {
    emitter.name = "graph";
    emitter.eventPrefix = "retained_";
    emitter.position.set([ 2, 4, 6 ]);
    assert.equal(emitter.Initialize(), true);
    assert.equal(emitter.name, "graph");
    assert.equal(emitter.eventPrefix, "retained_");
    assert.deepEqual(calls, [
      [ "register", emitter.ID, "graph" ],
      [ "position", emitter.ID, [ 0, 0, 1 ], [ 0, 1, 0 ], [ 2, 4, 6 ] ]
    ]);
    assert.equal(emitter._hasReceivedPosition, false);
  });
});

for (const name of [ "python", undefined ])
{
  test(`Py__init__ ${name === undefined ? "default" : "named"} retains the no-argument lifecycle`, () =>
  {
    withEmitter((emitter, calls) =>
    {
      emitter.eventPrefix = "existing_";
      emitter.position.set([ 8, 9, 10 ]);
      emitter.eventName = "ready";
      assert.equal(emitter.Py__init__(name), undefined);
      assert.equal(emitter.name, name ?? "");
      assert.equal(emitter.eventPrefix, "existing_");
      assert.deepEqual(calls, [
        [ "register", emitter.ID, name ?? "" ],
        [ "position", emitter.ID, [ 0, 0, 1 ], [ 0, 1, 0 ], [ 8, 9, 10 ] ],
        [ "event", "ready", "existing_", true ]
      ]);
      assert.equal(emitter._hasReceivedPosition, false);
    });
  });
}
