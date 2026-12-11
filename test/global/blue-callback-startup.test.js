import assert from "node:assert/strict";
import test from "node:test";
// Blue's composition (the desMan that ends a thread status), as the library has it.
import "../../npm/dist/blue/index.js";
import { BlueCallbackMan, BeCallbackMan } from "../../npm/dist/blue/services/BlueCallbackMan.js";
import { BlueOS } from "../../npm/dist/blue/services/BlueOS.js";
import { getSettings } from "../../npm/dist/global/blueexposure/meta.js";
import { CjsSettings } from "../../npm/dist/blue/services/CjsSettings.js";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
BlueClasses.initialize();
function configure(t, values)
{
  const saved = [BlueCallbackMan.useWorkers, BlueCallbackMan.threadCount, BlueCallbackMan.mainThreadTimeSlice];
  t.after(() =>
  {
    [BlueCallbackMan.useWorkers, BlueCallbackMan.threadCount, BlueCallbackMan.mainThreadTimeSlice] = saved;
  });
  const settings = new CjsSettings();
  for (const key of Object.keys(values))
  {
    const entry = getSettings().find(record => record.owner === BlueCallbackMan && record.key === key);
    assert.ok(entry, `registered callback setting ${key}`);
    settings.RegisterSettingInfo(entry);
    settings.SetValue(entry.name, values[key]);
  }
}
test("callback settings preserve the startup defaults and belong to their owner", () =>
{
  const records = getSettings().filter(record => record.owner === BlueCallbackMan);
  assert.deepEqual(records.map(record => [record.name, record.key, record.default, record.category, record.applies]), [["callbackManUseWorkers", "useWorkers", true, "resources", "create"], ["callbackManThreadCount", "threadCount", 2, "resources", "create"], ["callbackManMainThreadTimeSlice", "mainThreadTimeSlice", 0.005, "resources", "create"]]);
});
test("callback Initialize configures existing execution before registering its own ticker", async t =>
{
  configure(t, {
    useWorkers: true,
    threadCount: 4,
    mainThreadTimeSlice: 0.012
  });
  const manager = new BlueCallbackMan(),
    os = new BlueOS(),
    events = [];
  const module = new URL("file:///synthetic-callback-worker.mjs");
  manager.SetWorkerModule(module);
  t.mock.method(manager, "Start", useWorkers =>
  {
    events.push("start");
    assert.equal(useWorkers, true);
    assert.equal(manager._threadCount, 4);
    assert.equal(manager._workerModule, module);
  });
  const register = t.mock.method(os, "RegisterForTicks", (ticker, cookie) =>
  {
    events.push("register");
    assert.equal(ticker._manager, manager);
    assert.equal(ticker.mainThreadTimeSlice, 0.012);
    assert.equal(cookie, "BeCallbackMan");
  });
  const initialized = manager.Initialize({
    os
  });
  assert.ok(initialized instanceof Promise);
  await initialized;
  assert.deepEqual(events, ["start", "register"]);
  assert.equal(register.mock.callCount(), 1);
});
test("explicit initialization makes a real OS pump drive this manager in Update mode", async t =>
{
  configure(t, {
    useWorkers: false,
    threadCount: 2,
    mainThreadTimeSlice: 0
  });
  const manager = new BlueCallbackMan(),
    os = new BlueOS(),
    seen = [];
  manager.Add(value => seen.push(value), "first");
  manager.Add(value => seen.push(value), "second");
  os.PumpOS();
  assert.deepEqual(seen, [], "construction and queueing do not attach a ticker");
  await manager.Initialize({
    os
  });
  t.after(() => os.UnregisterForTicks(manager._ticker, "BeCallbackMan"));
  assert.equal(manager.IsRunningOwnThreads(), false);
  assert.equal(manager._threadCount, 1, "existing Update fallback owns its one-slot policy");
  os.PumpOS();
  assert.deepEqual(seen, ["first"]);
  os.PumpOS();
  assert.deepEqual(seen, ["first", "second"]);
});
test("constructing a manager does not start the process callback singleton", async t =>
{
  const start = t.mock.method(BlueCallbackMan.prototype, "Start");
  const os = new BlueOS(),
    register = t.mock.method(os, "RegisterForTicks");
  new BlueCallbackMan();
  assert.equal(start.mock.callCount(), 0);
  assert.equal(register.mock.callCount(), 0);
  const again = await import("../../npm/dist/blue/services/BlueCallbackMan.js");
  assert.equal(again.BeCallbackMan, BeCallbackMan);
  assert.equal(BeCallbackMan.GetSize(), 0);
  assert.equal(BeCallbackMan.IsRunningOwnThreads(), false);
});
