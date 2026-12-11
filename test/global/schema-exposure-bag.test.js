import assert from "node:assert/strict";
import test from "node:test";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import { exposure as be } from "#be";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { classRows } from "../support/classRows.js";
import { blue } from "../../npm/dist/blue/index.js";

const { memberRows } = classRows(ClassInfo);

// decorator-upgrade.md § 000a: be.define(bag) declares a class's whole exposure block once, in Carbon's order: its rows, its
// MAP_INTERFACE list, its C++ bases and its EXPOSURE_CHAINTO.

const beUrl = new URL("../../npm/dist/global/blueexposure/be.js", import.meta.url).href;
const schemaUrl = new URL("../../npm/dist/global/blueexposure/index.js", import.meta.url).href;
async function load(source)
{
    const header = `import { exposure as be } from ${JSON.stringify(beUrl)}; import { meta, type } from ${JSON.stringify(schemaUrl)};\n`;
    const code = transformSync(header + source, { configFile: false, babelrc: false, plugins: [ [ decoratorsPlugin, { version: "2023-11" } ] ] }).code;
    return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

test("meta.define(bag) declares ours: the same rows without Carbon's stamp", async () =>
{
    const { OursBag } = await load(`
      @meta.define({ name: "BagProbeOurs", members: [ [ meta.ATTR, "count", meta.READWRITE | meta.PERSIST ] ] })
      export class OursBag { @type.uint32 count = 0; }`);
    const [ member ] = memberRows(OursBag);
    assert.equal(member.name, "count");
    assert.equal(member.origin, ClassInfo.Origin.BLUE_IMPOSTER);
});

test("a bag with a Carbon row after one of our rows throws; Carbon's rows first do not", async () =>
{
    await assert.rejects(load(`
      @meta.define({ name: "BagProbeRowOrderBad", members: [ [ meta.ATTR, "ours", meta.READWRITE ], [ be.ATTR, "carbon", be.READWRITE ] ] })
      export class RowOrderBad { @type.int32 ours = 0; @type.int32 carbon = 0; }`), /follows our row/);
    const { RowOrderGood } = await load(`
      @meta.define({ name: "BagProbeRowOrderGood", members: [ [ be.ATTR, "carbon", be.READWRITE ], [ meta.ATTR, "ours", meta.READWRITE ] ] })
      export class RowOrderGood { @type.int32 ours = 0; @type.int32 carbon = 0; }`);
    assert.deepEqual(ClassInfo.exposeToBlue(RowOrderGood).memberTable.map(row => row.name), [ "carbon", "ours" ]);
});

test("a row naming a method the class lacks, or an unknown kind, fails at class definition", async () =>
{
    await assert.rejects(load(`@be.define({ name: "BagProbeNoMethod", members: [ [ be.METHOD, "Missing", be.WRAP ] ] }) export class A {}`), /no method "Missing"/);
    await assert.rejects(load(`@be.define({ name: "BagProbeBadKind", members: [ [ "nonsense", "x" ] ] }) export class B { x = 0; }`), /unknown row kind/);
});

test("several index rows on one member register in the bag's order", async () =>
{
    const { IndexBag } = await load(`
      @be.define({ name: "BagProbeIndexBag", members: [
        [ be.ATTR_INDEX, "first", be.READ, 0, "v" ],
        [ be.ATTR_INDEX, "second", be.READ, 1, "v" ],
        [ be.ATTR_INDEX, "third", be.READ, 2, "v" ]
      ] })
      export class IndexBag { @type.vec3 v = new Float32Array(3); }`);
    const names = Class => memberRows(Class).map(member => member.name);
    assert.deepEqual(names(IndexBag), [ "first", "second", "third" ]);
});

test("our ATTR row on the member and name of a Carbon row is a second row on that member, which the values path persists", async () =>
{
    // Two definitions on one member, as Carbon maps one member twice (ruled 2026-11-22): nothing merges.
    const { OursOnBag } = await load(`
      @be.define({ name: "BagProbeOursOnBag", members: [ [ be.ATTR, "origin", be.READ ], [ meta.ATTR, "origin", meta.PERSIST ] ] })
      export class OursOnBag { @type.int32 origin = 0; }`);
    const [ carbon, ours ] = ClassInfo.getData(OursOnBag).memberTable.filter(row => row.name === "origin");
    assert.deepEqual([ carbon.origin, carbon.editFlags ], [ ClassInfo.Origin.BLUE, be.READ ], "Carbon's row keeps Carbon's flags");
    assert.deepEqual([ ours.origin, ours.editFlags ], [ ClassInfo.Origin.BLUE_IMPOSTER, be.PERSIST ], "ours is its own row");
    assert.deepEqual([ carbon.key, carbon.type ], [ ours.key, ours.type ], "both read the member's facts");
    // Both rows compiled as declared; a lookup by name with PERSIST finds ours (IRootReader.cpp:304-321).
    const compiled = ClassInfo.exposeToBlue(OursOnBag).compiled.ownMembers.filter(row => row.name === "origin");
    assert.deepEqual(compiled, [ carbon, ours ]);
    const value = new OursOnBag();
    value.origin = 5;
    assert.deepEqual(blue.classes.graph.GetValues(value), { _type: "BagProbeOursOnBag", origin: 5 }, "the values persist it through ours");
    assert.deepEqual(blue.classes.graph.GetValues(value, { mask: ClassInfo.RowMask.BLUE }), { _type: "BagProbeOursOnBag" }, "Carbon's row alone, which Carbon does not persist");
});
