// The name check (projects/blue-statistics.md § 2): every statistics entry the runtime declares is one Carbon declares,
// under its name, with Carbon's reset rule, type and description, or one of ours that Carbon lacks, registered as an
// extension. Carbon's list is generated from its source
// (scripts/statistics/generate-carbon-statistics.mjs -> test/support/carbon-statistics.json).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ImportAllDistModules, ImportDist } from "../../support/allDistClasses.js";

const carbon = JSON.parse(readFileSync(new URL("../../support/carbon-statistics.json", import.meta.url), "utf8"));
const declared = new Map(carbon.entries.map(entry => [ entry.name, entry ]));

/**
 * Carbon's derived entries, which take their names at run time, not from CCP_STATS_DECLARE: the active frame time's
 * mean and standard deviation (Tr2MainWindow.cpp:12-13, :116-120).
 */
const DERIVED = new Set([ "Trinity/FrameTime/ActiveMean", "Trinity/FrameTime/ActiveStdDev" ]);

/**
 * Ours, which Carbon does not declare, each with its reset rule (non-carbon-extensions: load readout counters, long
 * animation frames).
 */
const OURS = new Map([
    [ "Trinity/AL/bufferBytesWritten", true ],
    [ "Trinity/AL/textureBytesWritten", true ],
    [ "Trinity/AL/renderPipelinesCreated", true ],
    [ "Trinity/AL/computePipelinesCreated", true ],
    [ "Trinity/AL/shaderModulesCreated", true ],
    [ "Trinity/AL/bufferWholeUploadBytes", true ],
    [ "Trinity/AL/bufferWholeUploads", true ],
    [ "Trinity/DynamicRingBuffer/BytesWritten", true ],
    [ "Blue/resMan/PreparesHandled", true ],
    [ "Blue/resMan/PrepareTime", true ],
    [ "Blue/resMan/PendingWorkers", false ],
    [ "Blue/resMan/ResourcesHeld", false ],
    // Long animation frames (non-carbon-extensions).
    [ "Blue/longAnimationFrameCount", true ],
    [ "Blue/longAnimationFrameBlockingTime", true ],
    // The scheduler's own costs (non-carbon-extensions; scheduler page step 10).
    [ "Blue/scheduler/wholeWalkTime", true ],
    [ "Blue/scheduler/wholeWalks", true ],
    [ "Blue/scheduler/keepAlive/time", true ],
    [ "Blue/scheduler/keepAlive/objects", true ],
    // The pending-delete pass: Carbon's commented-out declarations (BlueClasses.cpp:19, :21), and its time.
    [ "Blue/Classes/PendingDeletes", true ],
    [ "Blue/Classes/PerformedDeletes", true ],
    [ "Blue/Classes/PendingDeletesTime", true ]
]);

await ImportAllDistModules();
const { CcpStatistics } = await ImportDist("global/statistics/CcpStatistics.js");

test("Carbon's list is generated from its source: 199 names in 218 declarations", () =>
{
    assert.equal(carbon.entries.length, 199);
    assert.equal(carbon.entries.reduce((sum, entry) => sum + entry.declared.length, 0), 218);
});

test("every entry the runtime declares is Carbon's, declared as Carbon declares it, or a registered one of ours, once", () =>
{
    const derived = new Set(CcpStatistics.GetDerivedEntryArray());
    const seen = new Set(), wrong = [];
    for (const entry of CcpStatistics.GetEntryArray())
    {
        const name = entry.GetName();
        if (derived.has(entry))
        {
            if (!DERIVED.has(name)) wrong.push(`${name}: a derived entry Carbon does not make`);
            continue;
        }
        if (seen.has(name)) wrong.push(`${name}: declared twice`);
        seen.add(name);
        if (OURS.has(name))
        {
            if (declared.has(name)) wrong.push(`${name}: ours under a name Carbon declares`);
            if (entry.GetResetPerFrame() !== OURS.get(name)) wrong.push(`${name}: resetPerFrame ${entry.GetResetPerFrame()}`);
            continue;
        }

        const carbonEntry = declared.get(name);
        if (carbonEntry === undefined) { wrong.push(`${name}: Carbon declares no entry of this name`); continue; }
        if (entry.GetResetPerFrame() !== carbonEntry.resetPerFrame) wrong.push(`${name}: resetPerFrame ${entry.GetResetPerFrame()}, Carbon's ${carbonEntry.resetPerFrame} (${carbonEntry.declared[0]})`);
        if (entry.GetType() !== carbonEntry.type) wrong.push(`${name}: type ${carbon.types[entry.GetType()]}, Carbon's ${carbon.types[carbonEntry.type]} (${carbonEntry.declared[0]})`);
        if (entry.GetDescription() !== carbonEntry.description) wrong.push(`${name}: description "${entry.GetDescription()}", Carbon's "${carbonEntry.description}" (${carbonEntry.declared[0]})`);
    }
    assert.deepEqual(wrong, []);
    assert.ok(seen.size > 0, "the runtime declares Carbon's entries");
    for (const name of OURS.keys()) assert.ok(seen.has(name), `${name} is registered`);
});
