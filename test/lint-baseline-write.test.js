// baselineProblems (scripts/lib/carbon-source-index.js) is the ratchet behind donor-coverage, enum-parity,
// exposure-bags and struct-defaults. Writing a baseline must keep the value of an entry already recorded, which is
// often a reason written by hand, while adding new findings and dropping stale ones.
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { baselineProblems } from "../scripts/lib/carbon-source-index.js";

test("--write keeps a recorded entry's value, adds new findings and drops stale ones", async () =>
{
  const folder = await mkdtemp(path.join(os.tmpdir(), "baseline-write-"));
  const file = path.join(folder, "baseline.json");
  try
  {
    await writeFile(file, JSON.stringify({ "a.h#Kept": "A reason written by hand.", "a.h#Stale": "Resolved since." }, null, 2));
    const findings = new Map([ [ "a.h#Kept", "The lint's own message." ], [ "b.h#New", "A new finding." ] ]);

    assert.equal(await baselineProblems(findings, file, true), true);
    assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { "a.h#Kept": "A reason written by hand.", "b.h#New": "A new finding." });
    assert.equal(await baselineProblems(findings, file, false), true, "the written baseline passes its own check");
  }
  finally
  {
    await rm(folder, { recursive: true, force: true });
  }
});

test("--write records every finding when no baseline exists yet", async () =>
{
  const folder = await mkdtemp(path.join(os.tmpdir(), "baseline-write-"));
  const file = path.join(folder, "baseline.json");
  try
  {
    await baselineProblems(new Map([ [ "c.h#One", "First." ] ]), file, true);
    assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { "c.h#One": "First." });
  }
  finally
  {
    await rm(folder, { recursive: true, force: true });
  }
});
