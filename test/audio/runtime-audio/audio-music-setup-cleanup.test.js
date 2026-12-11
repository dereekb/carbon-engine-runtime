import assert from "node:assert/strict";
import test from "node:test";
import { CjsMusicEngine } from "../../../npm/dist/audio/CjsMusicEngine.js";
import { CjsBusDuckingController } from "../../../npm/dist/audio/internal/CjsBusDuckingController.js";

class ObservedDucking extends CjsBusDuckingController
{
    events;

    constructor(events)
    {
        super(null);
        this.events = events;
    }

    Subscribe(listener)
    {
        const unsubscribe = super.Subscribe(listener);
        this.events.push("subscribe");
        return () =>
        {
            this.events.push("unsubscribe");
            return unsubscribe();
        };
    }
}

function Context(events, failure, error)
{
    const destination = {};
    return {
        destination,
        currentTime: 0,
        close() { events.push("host-close"); },
        createGain()
        {
            events.push("gain-create");
            if (failure === "create") throw error;
            return {
                gain: { value: 1 },
                connect(target)
                {
                    assert.equal(target, destination);
                    events.push("gain-connect");
                    if (failure === "connect") throw error;
                },
                disconnect() { events.push("gain-disconnect"); },
            };
        },
    };
}

test("default music disposal needs no browser owner", () =>
{
    const engine = new CjsMusicEngine();
    engine.Dispose();
    engine.Dispose();
    assert.equal(engine.musicGain, null);
    assert.equal(engine._context, null);
    assert.equal(engine._unsubscribeBusDucking, null);
});

test("music setup and disposal retain order and release only their own subscription", () =>
{
    const events = [];
    const controller = new ObservedDucking(events);
    const other = () => {};
    const removeOther = controller.Subscribe(other);
    events.length = 0;
    const context = Context(events);
    const readers = {
        marker: 7,
        getGlobalRTPC(name, at) { assert.equal(this, readers); return [this.marker, name, at]; },
        getGlobalRTPCTransitionBoundaries(from) { assert.equal(this, readers); return [this.marker, from]; },
        getGlobalStatePropertyWeights(group, at) { assert.equal(this, readers); return [this.marker, group, at]; },
        getGlobalStateTransitionBoundaries(from) { assert.equal(this, readers); return [this.marker, from]; },
    };
    const engine = new CjsMusicEngine({ context, busDuckingController: controller, globalReaders: readers });
    assert.deepEqual(events, ["subscribe", "gain-create", "gain-connect"]);
    assert.equal(controller._listeners.size, 2);
    assert.deepEqual(engine._readGlobalRtpc("r", 3), [7, "r", 3]);
    assert.deepEqual(engine._readGlobalRtpcTransitionBoundaries(4), [7, 4]);
    readers.marker = 8;
    assert.deepEqual(engine._readGlobalStateWeights("g", 5), [8, "g", 5]);
    assert.deepEqual(engine._readGlobalStateTransitionBoundaries(6), [8, 6]);
    engine.Dispose();
    engine.Dispose();
    assert.deepEqual(events, ["subscribe", "gain-create", "gain-connect", "unsubscribe", "gain-disconnect"]);
    assert.deepEqual([...controller._listeners], [other]);
    assert.equal(controller._disposed, false);
    assert.equal(engine.musicGain, null);
    assert.equal(engine._context, null);
    assert.equal(engine._destination, null);
    assert.equal(engine._unsubscribeBusDucking, null);
    assert.equal(engine._busDuckingController, null);
    removeOther();
});

for (const failure of ["create", "connect"])
{
    test(`music ${failure} failure releases its subscription and acquired node`, () =>
    {
        const events = [];
        const controller = new ObservedDucking(events);
        const other = () => {};
        const removeOther = controller.Subscribe(other);
        events.length = 0;
        const error = new Error(`${failure} failed`);
        assert.throws(() => new CjsMusicEngine({
            context: Context(events, failure, error),
            busDuckingController: controller,
        }), caught => caught === error);
        assert.deepEqual(events, failure === "create"
            ? ["subscribe", "gain-create", "unsubscribe"]
            : ["subscribe", "gain-create", "gain-connect", "unsubscribe", "gain-disconnect"]);
        assert.deepEqual([...controller._listeners], [other]);
        assert.equal(controller._disposed, false);
        removeOther();
    });
}

test("music without a context releases its subscription without creating a node", () =>
{
    const events = [];
    const controller = new ObservedDucking(events);
    const engine = new CjsMusicEngine({ busDuckingController: controller });
    assert.deepEqual(events, ["subscribe"]);
    engine.Dispose();
    engine.Dispose();
    assert.deepEqual(events, ["subscribe", "unsubscribe"]);
    assert.equal(controller._listeners.size, 0);
    assert.equal(controller._disposed, false);
});
