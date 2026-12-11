import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/blue.js";
import { cjs } from "../../npm/dist/core/CjsLibrary.js";

// The library's Fetch routes: DNA to its SOF door (cjs.sof), anything else to Blue's resource manager, and
// awaitResources waits through resMan.Watch. Blue itself has no Fetch, as Carbon's has none.

/** Stands in for the SOF door's build and Blue's resource manager; the test's end puts the real ones back. */
function routes(t, { build, fetch, watch = () => assert.fail("not watched") })
{
  const previous = blue.resMan;
  t.after(() => { blue.resMan = previous; });
  t.mock.method(cjs.sof, "BuildFromDNA", build);
  blue.resMan = { Fetch: fetch, Watch: watch };
}

test("the library routes DNA and resource requests with their options", async t =>
{
  const calls = [], result = {}, options = { privateOption: {} };
  routes(t, {
    build: (value, received) => { calls.push([ "sof", value, received ]); return result; },
    fetch: (value, received) => { calls.push([ "resource", value, received ]); return result; }
  });
  for (const value of ["h:f:r", "h:f:r:layout?test"])
  {
    assert.equal(await cjs.Fetch(value, options), result);
    assert.deepEqual(calls.pop(), ["sof", value, options]);
  }
  for (const value of ["res:/a:b:c.black", "res:\\a:b:c.black", "https://example.invalid/a:b",
    "dynamic:/inspacevideos:a:b", "h:f", { path: "res:/x.black" }])
  {
    assert.equal(await cjs.Fetch(value, options), result);
    assert.deepEqual(calls.pop(), ["resource", value, options]);
  }
  assert.equal("Fetch" in blue, false, "Blue has no Fetch");
});

test("the library awaits acquisition then one resource watch for either route", async t =>
{
  for (const value of ["h:f:r", "res:/x.black"])
  {
    const events = [], result = {}, forwarded = { marker: {} };
    let finishAcquisition, finishWatch;
    const acquisition = new Promise(resolve => { finishAcquisition = resolve; });
    const watched = new Promise(resolve => { finishWatch = resolve; });
    const acquire = (input, options) =>
    {
      assert.equal(input, value);
      assert.deepEqual(options, forwarded);
      events.push("acquire");
      return acquisition;
    };
    await t.test(value, async t =>
    {
      routes(t, { build: acquire, fetch: acquire,
        watch(object) { assert.equal(object, result); events.push("watch"); return watched; } });
      let done = false;
      const promise = cjs.Fetch(value, { ...forwarded, awaitResources: true })
        .then(object => { done = true; return object; });
      promise.catch(() => {});
      await Promise.resolve();
      assert.deepEqual(events, ["acquire"]);
      finishAcquisition(result);
      await Promise.resolve();
      await Promise.resolve();
      assert.deepEqual(events, ["acquire", "watch"]);
      assert.equal(done, false);
      finishWatch();
      assert.equal(await promise, result);
      assert.equal(done, true);
      assert.deepEqual(events, ["acquire", "watch"]);
    });
  }
});

test("the library preserves null builds without watching", async t =>
{
  routes(t, { build: () => null, fetch: () => assert.fail("DNA is not a resource request"),
    watch: () => assert.fail("null results are not watched") });
  assert.equal(await cjs.Fetch("h:f:r", { awaitResources: true }), null);
});

test("the library propagates acquisition and watch failures unchanged", async t =>
{
  for (const value of ["h:f:r", "res:/x.black"])
  {
    const failure = new Error("acquisition failed"), watchFailure = new Error("watch failed");
    await t.test(`${value} acquisition`, async t =>
    {
      const acquire = () => { throw failure; };
      routes(t, { build: acquire, fetch: acquire });
      await assert.rejects(cjs.Fetch(value, { awaitResources: true }), error => error === failure);
    });
    await t.test(`${value} watch`, async t =>
    {
      routes(t, { build: () => ({}), fetch: () => ({}), watch: () => { throw watchFailure; } });
      await assert.rejects(cjs.Fetch(value, { awaitResources: true }), error => error === watchFailure);
    });
  }
});
