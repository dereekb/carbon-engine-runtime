import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../src/blue/index.js";
import { ICjsGraphRoot } from "../../src/global/graph/ICjsGraphRoot.js";
import { Tr2MainWindowState } from "../../src/input/Tr2MainWindowState.js";
import { Tr2MainWindow } from "../../src/input/Tr2MainWindow.js";

const fields = [ "windowMode", "adapter", "width", "height", "presentInterval", "left", "top", "showState" ];
const values = object => fields.map(key => object[key]);
function state()
{
    return Object.assign(new Tr2MainWindowState(), {
        windowMode: Tr2MainWindowState.Tr2WindowMode.WINDOWED, adapter: 3,
        width: 1280, height: 720,
        presentInterval: Tr2MainWindowState.PresentInterval.PRESENT_INTERVAL_IMMEDIATE,
        left: -123, top: 78, showState: Tr2MainWindowState.Tr2WindowShowState.MAXIMIZED
    });
}

test("window state inherits the root Clone and retains eight-field copies", () =>
{
    assert.equal(Object.hasOwn(Tr2MainWindowState.prototype, "Clone"), false);
    assert.equal(Tr2MainWindowState.prototype.Clone, ICjsGraphRoot.prototype.Clone);
    for (const source of [ new Tr2MainWindowState(), state() ])
    {
        const inherited = source.Clone();
        const graph = blue.classes.graph.Clone(source);
        assert.equal(graph.constructor, Tr2MainWindowState);
        assert.notEqual(graph, source);
        assert.deepEqual(values(inherited), values(source));
        assert.deepEqual(values(graph), values(inherited));
        assert.notEqual(inherited, source);
        graph.width = 17;
        assert.notEqual(source.width, 17);
    }
});

test("constructor and GetWindowState retain detached copies via the root door", () =>
{
    const source = state();
    const window = new Tr2MainWindow({ state: source });
    const snapshot = window.GetWindowState();
    assert.deepEqual(values(snapshot), values(source));
    source.width = 1;
    snapshot.height = 2;
    assert.equal(window.GetWindowState().width, 1280);
    assert.equal(window.GetWindowState().height, 720);
});

test("SetWindowState retains sanitizing, notification and detached state", () =>
{
    const calls = [];
    const window = new Tr2MainWindow({ onWindowStateChange: value => calls.push(value) });
    const source = state();
    assert.equal(window.SetWindowState(source), true);
    assert.equal(source.adapter, 3);
    assert.equal(window.GetWindowState().adapter, 0);
    assert.equal(calls.length, 1);
    assert.notEqual(calls[0], source);
    assert.deepEqual(values(calls[0]), values(window.GetWindowState()));
    calls[0].width = 8;
    assert.equal(window.GetWindowState().width, 1280);
    assert.equal(window.SetWindowState(source), true);
    assert.equal(calls.length, 1);
});

test("StoreStateSettings keeps a detached snapshot via the root door", () =>
{
    const window = new Tr2MainWindow();
    const source = state();
    assert.equal(window.StoreStateSettings(source), window);
    const stored = window._storedStates.get(source.windowMode);
    assert.notEqual(stored, source);
    assert.deepEqual(values(stored), values(source));
    source.width = 23;
    assert.equal(stored.width, 1280);
});

test("resize notification retains a detached state and original event", () =>
{
    const calls = [];
    const window = new Tr2MainWindow({ state: state(), onWindowStateChange: (...args) => calls.push(args) });
    window._window = { innerWidth: 800, innerHeight: 600 };
    const event = { type: "resize" };
    window._onResize(event);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][1], event);
    assert.equal(calls[0][0].width, 800);
    assert.equal(calls[0][0].height, 600);
    calls[0][0].width = 4;
    assert.equal(window.GetWindowState().width, 800);
});
