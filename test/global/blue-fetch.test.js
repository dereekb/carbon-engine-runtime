import assert from "node:assert/strict";
import test from "node:test";
import { CjsBlue } from "../../src/blue/services/CjsBlue.js";
import { blue } from "../../src/blue/blue.js";
import { CjsLibrary } from "../../src/core/CjsLibrary.js";

test("Blue routes DNA and resource requests with their options", async () =>
{
  const calls = [], result = {}, options = { privateOption: {} };
  const holder = {
    sof: { BuildFromDNA(value, received) { calls.push(["sof", value, received]); return result; } },
    resMan: { Fetch(value, received) { calls.push(["resource", value, received]); return result; } }
  };
  for (const value of ["h:f:r", "h:f:r:layout?test"])
  {
    assert.equal(await CjsBlue.prototype.Fetch.call(holder, value, options), result);
    assert.deepEqual(calls.pop(), ["sof", value, options]);
  }
  for (const value of ["res:/a:b:c.black", "res:\\a:b:c.black", "https://example.invalid/a:b",
    "dynamic:/inspacevideos:a:b", "h:f", { path: "res:/x.black" }])
  {
    assert.equal(await CjsBlue.prototype.Fetch.call(holder, value, options), result);
    assert.deepEqual(calls.pop(), ["resource", value, options]);
  }
});

test("Blue awaits acquisition then one resource watch for either route", async () =>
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
    const holder = {
      sof: { BuildFromDNA: acquire },
      resMan: {
        Fetch: acquire,
        Watch(object) { assert.equal(object, result); events.push("watch"); return watched; }
      }
    };
    let done = false;
    const promise = CjsBlue.prototype.Fetch.call(holder, value, { ...forwarded, awaitResources: true })
      .then(object => { done = true; return object; });
    promise.catch(() => {});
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
  }
});

test("Blue preserves null builds and rejects missing SOF without watching", async () =>
{
  const holder = {
    sof: { BuildFromDNA() { return null; } },
    resMan: {
      Fetch() { assert.fail("DNA is not a resource request"); },
      Watch() { assert.fail("null results are not watched"); }
    }
  };
  assert.equal(await CjsBlue.prototype.Fetch.call(holder, "h:f:r", { awaitResources: true }), null);
  holder.sof = null;
  await assert.rejects(CjsBlue.prototype.Fetch.call(holder, "h:f:r"), /SOF is not configured/);
});

test("Blue propagates acquisition and watch failures unchanged", async () =>
{
  for (const value of ["h:f:r", "res:/x.black"])
  {
    const failure = new Error("acquisition failed"), watchFailure = new Error("watch failed");
    const acquire = () => { throw failure; };
    const holder = {
      sof: { BuildFromDNA: acquire },
      resMan: { Fetch: acquire, Watch() { assert.fail("failed acquisition is not watched"); } }
    };
    await assert.rejects(CjsBlue.prototype.Fetch.call(holder, value, { awaitResources: true }), error => error === failure);
    holder.sof.BuildFromDNA = holder.resMan.Fetch = () => ({});
    holder.resMan.Watch = () => { throw watchFailure; };
    await assert.rejects(CjsBlue.prototype.Fetch.call(holder, value, { awaitResources: true }), error => error === watchFailure);
  }
});

test("Library Fetch delegates once to Blue without interpreting the request", async t =>
{
  const value = "h:f:r", options = { awaitResources: true }, result = {};
  const fetch = t.mock.method(blue, "Fetch", async (input, received) =>
  {
    assert.equal(input, value);
    assert.equal(received, options);
    return result;
  });
  assert.equal(await new CjsLibrary().Fetch(value, options), result);
  assert.equal(fetch.mock.callCount(), 1);
});
