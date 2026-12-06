import assert from "node:assert/strict";
import test from "node:test";
import { TnySlot } from "../../npm/dist/wrap/objects/TnySlot.js";
import { cjs } from "../../npm/dist/core/CjsLibrary.js";
import { blue } from "../../npm/dist/blue/index.js";
import { EveShip2 } from "../../npm/dist/trinity/eve/spaceObject/EveShip2.js";
import { EveTurretSet } from "../../npm/dist/trinity/eve/attachment/turrets/EveTurretSet.js";

function deferred()
{
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

function fixture(t)
{
    const slot = new TnySlot(), ship = new EveShip2();
    slot.owner = { wrapped: ship, identity: { dna: "hull:faction:race" }, slots: [ slot ] };
    slot.locatorName = "locator_turret_";
    slot.number = 1;
    const library = cjs;
    const paints = [];
    // The library's SOF door paints through a stand-in the test may replace; it records what it is asked.
    const sof = {
        async SetupTurretMaterialFromFaction(set, faction) { paints.push([set, faction]); },
        async SetupTurretMaterialFromDNA(set, dna) { paints.push([set, dna]); }
    };
    for (const name of [ "SetupTurretMaterialFromFaction", "SetupTurretMaterialFromDNA" ])
        t.mock.method(cjs.sof, name, (...args) => sof[name](...args));
    t.mock.method(ship, "RebuildTurretPositions", () => {});
    return { slot, ship, library, paints, sof };
}

test("Mount awaits the resource, firing setup and material before publishing", async t =>
{
    const { slot, ship, library, sof } = fixture(t);
    const load = deferred(), firing = deferred(), paint = deferred(), painting = deferred();
    const set = new EveTurretSet(), fx = {};
    set.firingEffectResPath = "res:/firing.black";
    const calls = [];
    t.mock.method(slot, "_Load", async (root, path, Type) =>
    {
        assert.equal(root, library);
        calls.push(path);
        if (path === "res:/weapon.black") { assert.equal(Type, EveTurretSet); return load.promise; }
        assert.equal(path, "res:/firing.black");
        return firing.promise;
    });
    t.mock.method(set, "SetFiringEffect", value => assert.equal(value, fx));
    t.mock.method(sof, "SetupTurretMaterialFromDNA", async (value, dna) =>
    {
        assert.equal(value, set);
        assert.equal(dna, "hull:faction:race");
        painting.resolve();
        await paint.promise;
    });
    let done = false;
    const work = slot.Mount("res:/weapon.black").then(value => { done = true; return value; });
    assert.equal(done, false);
    load.resolve(set);
    firing.resolve(fx);
    await painting.promise;
    assert.equal(done, false);
    assert.equal(ship.turretSets.includes(set), false);
    paint.resolve();
    assert.equal(await work, true);
    assert.equal(slot.resPath, "res:/weapon.black");
    assert.equal(ship.turretSets[0], set);
    assert.deepEqual(calls, ["res:/weapon.black", "res:/firing.black"]);
});

test("same path joins acquisition and reuses the mounted set", async t =>
{
    const { slot } = fixture(t), load = deferred(), set = new EveTurretSet();
    const fetch = t.mock.method(slot, "_Load", () => load.promise);
    const a = slot.Mount("res:/weapon.black"), b = slot.Mount("res:/weapon.black");
    assert.equal(fetch.mock.callCount(), 1);
    load.resolve(set);
    assert.deepEqual(await Promise.all([a, b]), [true, true]);
    assert.equal(await slot.Mount("res:/weapon.black"), true);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(slot._set, set);
});

test("same-path faction change repaints without reloading and remains awaitable", async t =>
{
    const { slot, paints, sof } = fixture(t), set = new EveTurretSet();
    const fetch = t.mock.method(slot, "_Load", async () => set);
    assert.equal(await slot.Mount("res:/weapon.black", "first"), true);
    const paint = deferred(), entered = deferred();
    t.mock.method(sof, "SetupTurretMaterialFromFaction", async (value, faction) =>
    {
        assert.equal(value, set);
        assert.equal(faction, "second");
        entered.resolve();
        await paint.promise;
    });
    let done = false;
    const work = slot.Mount("res:/weapon.black", "second").then(value => { done = true; return value; });
    await entered.promise;
    assert.equal(done, false);
    paint.resolve();
    assert.equal(await work, true);
    assert.equal(slot.faction, "second");
    assert.equal(slot._set, set);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(paints[0][1], "first");
});

test("failed acquisition answers false and allows retry", async t =>
{
    const { slot } = fixture(t);
    t.mock.method(console, "error", () => {});
    const failure = new Error("load failed");
    const load = t.mock.method(slot, "_Load", async () => { throw failure; });
    assert.equal(await slot.Mount("res:/weapon.black"), false);
    assert.equal(slot.resPath, "");
    load.mock.mockImplementation(async () => new EveTurretSet());
    assert.equal(await slot.Mount("res:/weapon.black"), true);
    assert.equal(load.mock.callCount(), 2);
});

test("later mount wins over an earlier resource and its failure", async t =>
{
    const { slot } = fixture(t), first = deferred(), second = new EveTurretSet();
    t.mock.method(console, "error", () => {});
    t.mock.method(slot, "_Load", (_library, path) => path === "res:/first.black" ? first.promise : Promise.resolve(second));
    const old = slot.Mount("res:/first.black");
    assert.equal(await slot.Mount("res:/second.black"), true);
    first.reject(new Error("obsolete load failed"));
    assert.equal(await old, false);
    assert.equal(slot.resPath, "res:/second.black");
    assert.equal(slot._set, second);
});

test("Unmount invalidates pending work and preserves other native slot positions", async t =>
{
    const { slot, ship } = fixture(t), set = new EveTurretSet();
    const other = new TnySlot();
    Object.assign(other, { owner: slot.owner, locatorName: slot.locatorName, number: 2 });
    slot.owner.slots.push(other);
    t.mock.method(slot, "_Load", async () => set);
    assert.equal(await slot.Mount("res:/weapon.black"), true);
    const otherSet = other._set;
    slot.Unmount();
    assert.equal(slot.resPath, "");
    assert.equal(slot._set.display, false);
    assert.equal(ship.turretSets.length, 2);
    assert.equal(ship.turretSets[1], otherSet);
    const pending = deferred();
    t.mock.method(slot, "_Load", () => pending.promise);
    const work = slot.Mount("res:/pending.black");
    slot.Unmount();
    pending.resolve(new EveTurretSet());
    assert.equal(await work, false);
    assert.equal(slot.resPath, "");
    assert.equal(ship.turretSets[1], otherSet);
    assert.equal(slot._set.display, false);
});

test("OnModified remains synchronous and announces completion through the UI callback", async t =>
{
    const { slot } = fixture(t), load = deferred(), notified = deferred(), names = [];
    t.mock.method(slot, "_Load", () => load.promise);
    slot._onModified = name => { names.push(name); notified.resolve(); };
    slot.resPath = "res:/weapon.black";
    assert.equal(slot.OnModified("resPath"), true);
    assert.deepEqual(names, []);
    load.resolve(new EveTurretSet());
    await notified.promise;
    assert.deepEqual(names, ["resPath"]);
    assert.equal(slot._mounted, "res:/weapon.black");
});

test("replacement removes the previous weapon before fetch and failure leaves empty", async t =>
{
    const { slot, ship } = fixture(t), first = new EveTurretSet(), replacement = deferred();
    let oldAbsentDuringFetch = false, hiddenDuringFetch = false;
    t.mock.method(console, "error", () => {});
    t.mock.method(slot, "_Load", async (_library, path) =>
    {
        if (path === "res:/first.black") return first;
        oldAbsentDuringFetch = !ship.turretSets.includes(first);
        hiddenDuringFetch = slot._set.display === false;
        return replacement.promise;
    });
    assert.equal(await slot.Mount("res:/first.black"), true);
    const work = slot.Mount("res:/replacement.black");
    replacement.reject(new Error("replacement missing"));
    assert.equal(await work, false);
    assert.equal(oldAbsentDuringFetch, true);
    assert.equal(hiddenDuringFetch, true);
    assert.equal(slot.resPath, "");
    assert.equal(slot._mounted, "");
    assert.equal(ship.turretSets.includes(first), false);
});

test("editor replacement uses the same empty-on-failure behavior and announces it", async t =>
{
    const { slot, ship } = fixture(t), first = new EveTurretSet(), notified = deferred();
    t.mock.method(console, "error", () => {});
    t.mock.method(slot, "_Load", async (_library, path) =>
    {
        if (path === "res:/first.black") return first;
        throw new Error("replacement missing");
    });
    assert.equal(await slot.Mount("res:/first.black"), true);
    slot._onModified = name => notified.resolve(name);
    slot.resPath = "res:/replacement.black";
    assert.equal(slot.OnModified("resPath"), true);
    assert.equal(await notified.promise, "resPath");
    assert.equal(slot.resPath, "");
    assert.equal(ship.turretSets.includes(first), false);
});

test("same-path faction changes during acquisition use the last faction without reloading", async t =>
{
    const { slot, paints } = fixture(t), set = new EveTurretSet(), load = deferred();
    const fetch = t.mock.method(slot, "_Load", () => load.promise);
    const first = slot.Mount("res:/weapon.black", "first");
    const second = slot.Mount("res:/weapon.black", "second");
    load.resolve(set);
    assert.deepEqual(await Promise.all([first, second]), [true, true]);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(paints.at(-1)[1], "second");
    assert.equal(slot._set, set);
});

test("same-path asynchronous repaints finish in requested order", async t =>
{
    const { slot, sof } = fixture(t), set = new EveTurretSet(), first = deferred(), entered = deferred(), order = [];
    t.mock.method(slot, "_Load", async () => set);
    assert.equal(await slot.Mount("res:/weapon.black"), true);
    t.mock.method(sof, "SetupTurretMaterialFromFaction", async (_set, faction) =>
    {
        order.push(`start:${faction}`);
        if (faction === "first") { entered.resolve(); await first.promise; }
        order.push(`end:${faction}`);
    });
    const a = slot.Mount("res:/weapon.black", "first");
    await entered.promise;
    const b = slot.Mount("res:/weapon.black", "second");
    assert.deepEqual(order, ["start:first"]);
    first.resolve();
    assert.deepEqual(await Promise.all([a, b]), [true, true]);
    assert.deepEqual(order, ["start:first", "end:first", "start:second", "end:second"]);
});

test("an earlier successful load cannot publish after unmount and remount of the same path", async t =>
{
    const { slot } = fixture(t), old = deferred(), latest = new EveTurretSet();
    let calls = 0;
    t.mock.method(slot, "_Load", () => ++calls === 1 ? old.promise : Promise.resolve(latest));
    const first = slot.Mount("res:/weapon.black");
    slot.Unmount();
    assert.equal(await slot.Mount("res:/weapon.black"), true);
    old.resolve(new EveTurretSet());
    assert.equal(await first, false);
    assert.equal(slot._set, latest);
});

test("failed same-path repaint keeps membership and can retry without reacquisition", async t =>
{
    const { slot, ship, sof } = fixture(t), set = new EveTurretSet();
    const fetch = t.mock.method(slot, "_Load", async () => set);
    t.mock.method(console, "error", () => {});
    assert.equal(await slot.Mount("res:/weapon.black", "first"), true);
    const paint = t.mock.method(sof, "SetupTurretMaterialFromFaction", async value =>
    {
        value.name = "partial material update";
        throw new Error("paint failed");
    });
    assert.equal(await slot.Mount("res:/weapon.black", "second"), false);
    assert.equal(slot.resPath, "res:/weapon.black");
    assert.equal(slot._mounted, "res:/weapon.black");
    assert.equal(slot._set, set);
    assert.equal(ship.turretSets[0], set);
    assert.equal(set.name, "partial material update", "failure does not invent material rollback");
    paint.mock.mockImplementation(async () => {});
    assert.equal(await slot.Mount("res:/weapon.black", "second"), true);
    assert.equal(fetch.mock.callCount(), 1);
});

test("failed repaint does not discard a newer queued repaint", async t =>
{
    const { slot, sof } = fixture(t), set = new EveTurretSet(), failed = deferred(), entered = deferred(), calls = [];
    t.mock.method(slot, "_Load", async () => set);
    t.mock.method(console, "error", () => {});
    assert.equal(await slot.Mount("res:/weapon.black"), true);
    t.mock.method(sof, "SetupTurretMaterialFromFaction", async (_set, faction) =>
    {
        calls.push(faction);
        if (faction === "first") { entered.resolve(); await failed.promise; }
    });
    const first = slot.Mount("res:/weapon.black", "first");
    await entered.promise;
    const second = slot.Mount("res:/weapon.black", "second");
    failed.reject(new Error("earlier paint failed"));
    assert.deepEqual(await Promise.all([first, second]), [false, true]);
    assert.deepEqual(calls, ["first", "second"]);
    assert.equal(slot._set, set);
});
