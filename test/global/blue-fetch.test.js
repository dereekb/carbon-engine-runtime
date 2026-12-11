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

test("the library preserves null builds without watching", async t =>
{
  routes(t, { build: () => null, fetch: () => assert.fail("DNA is not a resource request"),
    watch: () => assert.fail("null results are not watched") });
  assert.equal(await cjs.Fetch("h:f:r", { awaitResources: true }), null);
});
