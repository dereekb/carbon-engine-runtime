import assert from "node:assert/strict";
import test from "node:test";
import "../../npm/dist/blue/index.js";
import { getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import "../../npm/dist/trinity/index.js";
import { YamlWriter } from "../../npm/dist/blue/formats/yaml/YamlWriter.js";
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";

// decorator-upgrade.md § 000a: a class declared with an exposure bag writes, copies and lists its members in Carbon's order.

/** The class's own transported members, in the order the writers visit them: a property row only when it persists. */
function ownOrder(Class)
{
    const rows = ClassInfo.exposeToBlue(Class).GetEntries().filter(entry => entry.owner.ctor === Class
        && !(entry.role === "property" && (entry.editFlags & EDITFLAGS.PERSIST) === 0));
    return [...new Set(rows.map(entry => entry.name))];
}

test("EveShip2 writes its members in EveShip2_Blue.cpp's order", () =>
{
    const EveShip2 = getRegisteredConstructor("EveShip2");
    // EveShip2_Blue.cpp:16-21: speed, maxSpeed, displayKillCounterValue, (audioSpeedParameter, not persisted), boosters.
    assert.deepEqual(ownOrder(EveShip2), [ "speed", "maxSpeed", "displayKillCounterValue", "boosters" ]);
    // The member table holds the attribute and property rows in the bag's order; the method row is in the method table.
    assert.deepEqual(ClassInfo.exposeToBlue(EveShip2).memberTable.map(row => row.name),
        [ "speed", "maxSpeed", "displayKillCounterValue", "audioSpeedParameter", "boosters", "boosters" ]);
    assert.equal(ClassInfo.exposeToBlue(EveShip2).pyMethodTable[0].name, "RebuildBoosterSet");
});

test("EveEllipsoidVolume writes shape before innerShape, so a re-read keeps innerShape", () =>
{
    const Volume = getRegisteredConstructor("EveEllipsoidVolume");
    // EveEllipsoidVolume_Blue.cpp:15-21.
    assert.deepEqual(ownOrder(Volume), [ "name", "position", "shape", "innerShape", "rotation", "debugShowIntersection" ]);

    const volume = new Volume();
    volume.shape.set([ 10, 20, 30 ]);
    volume.innerShape.set([ 5, 6, 7 ]);
    volume.Initialize();
    const text = new YamlWriter().WriteObjectToString(volume);
    assert.ok(text.indexOf("shape:") < text.indexOf("innerShape:"), "shape is written first");
    const back = new YamlReader().CreateObjectFromString(text);
    assert.deepEqual(Array.from(back.innerShape), [ 5, 6, 7 ], "Setup no longer clamps innerShape against a zero shape on re-read");
    assert.deepEqual(Array.from(back.shape), [ 10, 20, 30 ]);
});
