import assert from "node:assert/strict";
import test from "node:test";

import { blue } from "../../npm/dist/blue/index.js";
import { getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import { Tr2CurveScalar, TriCurveSet, TriValueBinding } from "../../npm/dist/trinity/index.js";
import "../../npm/dist/audio/index.js";
import { composeStubResMan } from "../support/stubResMan.js";

// GetValues keeps object identity: a shared object is written once with an _id
// and aliased as { _ref } after (YamlWriter's anchors), so a round trip through
// from() rebuilds one object, not copies.

const SERVER = process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510";
const HANGAR = "mdeha01:deathless:deathless:layout%3Fdeathless_hangar";

/** Distinct objects reachable through declared members, and how many are reached more than once. */
function census(root)
{
  const references = blue.FindAllReferences(root);
  let shared = 0;
  for (const list of references.values()) if (list.length > 1) shared++;
  return { distinct: references.size + 1, shared, objects: new Set([ root, ...references.keys() ]) };
}

test("a binding's source and destination survive a round trip as the graph's own objects", () =>
{
  const curve = Tr2CurveScalar.from({ name: "source" });
  const target = Tr2CurveScalar.from({ name: "target" });
  const binding = TriValueBinding.from({ name: "binding" });
  binding.sourceObject = curve;
  binding.destinationObject = target;
  const set = TriCurveSet.from({ name: "set" });
  set.curves.Append(curve);
  set.curves.Append(target);
  set.bindings.Append(binding);

  const values = set.GetValues({ skipGUIDs: true });
  const back = TriCurveSet.from(values);
  const [ source, destination ] = back.curves;
  assert.equal(back.bindings[0].sourceObject, source, "the binding reads the curve in the set, not a copy");
  assert.equal(back.bindings[0].destinationObject, destination);
});

test("the mdeha01 hangar exports each object once and reloads with its sharing intact", async t =>
{
  let values;
  try
  {
    const answer = await fetch(`${SERVER}/eve/latest/sof/dna/${HANGAR}`, { signal: AbortSignal.timeout(120000) });
    if (!answer.ok) return t.skip(`tools-core ${SERVER} answered ${answer.status} for the hangar DNA`);
    values = await answer.json();
  }
  catch (error)
  {
    return t.skip(`the hangar needs tools-core at ${SERVER} (${error.message})`);
  }

  const stub = composeStubResMan();
  try
  {
    const root = getRegisteredConstructor(values._type).from(values);
    const before = census(root);

    // (a) Measured 2026-10-11, build 3599281: 36,842 objects, 7,949 shared,
    // 13.95 MB exported. The flat copy of the same graph computes to 26.8 MB
    // with bare resources, and passed 12 GB with real ones.
    const out = root.GetValues({ skipGUIDs: true });
    const bytes = JSON.stringify(out).length;
    assert.ok(bytes < 4 * JSON.stringify(values).length, `export is ${bytes} bytes`);

    // (b) The reload has the same objects and the same sharing.
    const back = root.constructor.from(out);
    const after = census(back);
    assert.equal(after.distinct, before.distinct, "no object was split into copies");
    assert.equal(after.shared, before.shared, "every shared object is still shared");
    for (const object of after.objects)
    {
      for (const key of [ "sourceObject", "destinationObject" ])
      {
        const target = object[key];
        if (target && typeof target === "object") assert.ok(after.objects.has(target), `${key} points into the graph`);
      }
    }
  }
  finally
  {
    stub.restore();
  }
});
