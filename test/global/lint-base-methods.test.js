import assert from "node:assert/strict";
import test from "node:test";
import { auditBaseMethods } from "../../scripts/lint-base-methods.js";

function record(name, methods = [], parent = null, bases = [])
{
    return { name, source: `src/${name}.js`, extends: parent, imports: [], decorators: [],
        definitions: [ { value: { inherit: bases.map(base => ({ $expr: base })) } } ],
        members: methods.map(method => ({ name: method, kind: "method", static: false })) };
}

test("a secondary-base declaration does not count as its implementation", () =>
{
    const base = record("Base", [ "Ping" ]), derived = record("Derived", [], null, [ "Base" ]);
    assert.deepEqual(auditBaseMethods([ base, derived ]), [ {
        source: "src/Derived.js", class: "Derived", base: "Base", method: "Ping", reason: "missing explicit method"
    } ]);
    derived.members.push({ name: "Ping", kind: "method", static: false });
    assert.deepEqual(auditBaseMethods([ base, derived ]), []);
});

test("actual extends methods satisfy transitive base obligations", () =>
{
    const root = record("Root", [ "Ping" ]), middle = record("Middle", [], null, [ "Root" ]);
    const implementation = record("Implementation", [ "Ping" ]);
    middle.extends = "Implementation";
    const leaf = record("Leaf", [], "Implementation", [ "Middle" ]);
    assert.deepEqual(auditBaseMethods([ root, middle, implementation, leaf ]), []);
});

test("exposure rows and statics cannot masquerade as instance methods", () =>
{
    const base = record("Base", [ "Ping" ]), derived = record("Derived", [], null, [ "Base" ]);
    derived.definitions[0].value.members = [ [ { $expr: "be.METHOD" }, "Ping" ] ];
    derived.members.push({ name: "Ping", kind: "method", static: true });
    assert.equal(auditBaseMethods([ base, derived ])[0].method, "Ping");
});

test("abstract declarations and explicit unused throwers remain obligations with bodies", () =>
{
    const base = record("Base", [ "Pure", "Unused", "_Destructor", "OnDestruct" ]);
    const derived = record("Derived", [ "Pure" ], null, [ "Base" ]);
    derived.members[0].decorators = [ { name: "exposure.abstract" } ];
    derived.definitions[0].value.unused = [ "Unused" ];
    assert.deepEqual(auditBaseMethods([ base, derived ]), []);
});

test("import aliases resolve while unknown bases and cycles fail visibly", () =>
{
    const base = record("Base", [ "Ping" ]), derived = record("Derived", [ "Ping" ], null, [ "Alias" ]);
    derived.imports = [ { specifiers: [ { local: "Alias", imported: "Base" } ] } ];
    assert.deepEqual(auditBaseMethods([ base, derived ]), []);
    derived.definitions[0].value.inherit = [ { $expr: "Missing" } ];
    assert.ok(auditBaseMethods([ base, derived ]).some(issue => issue.reason === "unresolved base"));
    derived.definitions[0].value.inherit = { $expr: "computedBases()" };
    assert.ok(auditBaseMethods([ base, derived ]).some(issue => issue.reason === "unresolved base list"));
    derived.definitions[0].value.inherit = [];
    base.extends = "Derived";
    derived.extends = "Base";
    assert.ok(auditBaseMethods([ base, derived ]).some(issue => issue.reason === "cyclic base chain"));
});

test("direct Blue decorator imports retain secondary-base obligations", async t =>
{
    const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { inventoryRuntime } = await import("../../scripts/lib/decorator-target-inventory.js");
    const root = mkdtempSync(join(tmpdir(), "cjs-base-import-"));
    t.after(() => rmSync(root, { recursive: true }));
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, "src", "Reader.js"), `
        import { exposure as be } from "../global/blueexposure/be.js";
        class Base { HandleAttribute(name) {} }
        class Reader {}
        be.define({ name: "Reader", inherit: [Base] })(Reader);
    `);
    assert.deepEqual(auditBaseMethods(inventoryRuntime(root).classes), [{
        source: "src/Reader.js", class: "Reader", base: "Base", method: "HandleAttribute", reason: "missing explicit method"
    }]);
});
