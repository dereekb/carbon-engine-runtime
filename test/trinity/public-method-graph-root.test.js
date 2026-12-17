import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import { isCarbonDecorator, findCarbonMethod } from "../../scripts/trinity/carbon-decorators.js";
import { defineCallDefinition } from "../../scripts/lib/define-call.js";
import { UNSHIPPED_SOURCE_DIRS } from "../../scripts/lib/unshipped-source.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const selected = [
    "src/blue/exposure/IRoot.js",
    "src/blue/exposure/interfaces/IInitialize.js",
    "src/blue/exposure/graph/ICjsGraphRoot.js",
    "src/trinity/controllers/expression/Tr2ControllerFloatVariable.js"
].map(file => path.resolve(root, file));
const source = await fs.readFile(path.join(root, "scripts/trinity/audit_public_method_parity.js"), "utf8");
const ast = parse(source, { sourceType: "module" });
const collection = ast.program.body.find(node => node.type === "VariableDeclaration"
    && node.declarations.some(declaration => declaration.id.name === "baseClasses"));
const functions = ast.program.body.filter(node => node.type === "FunctionDeclaration")
    .map(node => source.slice(node.start, node.end)).join("\n");

// Execute the actual audit collection and parser on four real class files.
// Restrict directory listings, leaving source parsing and superclass lookup unchanged.
const boundedFs = {
    ...fs,
    async readdir(directory, options)
    {
        const entries = await fs.readdir(directory, options);
        return entries.filter(entry =>
        {
            const entryPath = path.resolve(directory, entry.name);
            return selected.some(file => file === entryPath || file.startsWith(entryPath + path.sep));
        });
    }
};
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const collect = new AsyncFunction("fs", "path", "parse", "root", "isCarbonDecorator",
    "defineCallDefinition", "UNSHIPPED_SOURCE_DIRS", `${functions}
        const interfaceClasses = new Map();
        const classes = await ReadJavaScriptClasses(path.join(root, "src", "trinity"));
        ${source.slice(collection.start, collection.end)}
        return { classes, baseClasses, CollectMethods };
    `);
const { classes, baseClasses, CollectMethods } = await collect(boundedFs, path, parse, root,
    isCarbonDecorator, defineCallDefinition, UNSHIPPED_SOURCE_DIRS);

test("public method audit reaches the graph notification door through actual Blue ancestry", () =>
{
    const unresolved = new Map();
    const methods = CollectMethods(classes.get("Tr2ControllerFloatVariable"), baseClasses, unresolved);
    const notification = findCarbonMethod(methods, "OnModified");
    assert.ok(notification, "the inherited public door satisfies the native OnModified obligation");
    assert.equal(notification.isAbstract, false);
    assert.equal(notification.isStatic, false);
    assert.equal(notification.hasCarbon, false, "native availability does not invent Blue method exposure");
    assert.equal(unresolved.size, 0);
});

test("the renamed notification body alone is not credited as the public native method", () =>
{
    const record = classes.get("Tr2ControllerFloatVariable");
    assert.equal(record.methods.has("_OnNotifyMember"), true);
    const bodyOnly = CollectMethods({ ...record, baseClass: null }, baseClasses, new Map());
    assert.equal(findCarbonMethod(bodyOnly, "OnModified"), undefined);
});

test("graph ancestor collection preserves abstract and explicit exposure rules", () =>
{
    const record = {
        className: "ParityAbstractChild", baseClass: "IInitialize", file: "test fixture",
        methods: new Map(), methodRows: []
    };
    const inherited = CollectMethods(record, baseClasses, new Map());
    assert.equal(inherited.has("Initialize"), false, "an abstract ancestor is not a concrete implementation");
    const exposed = CollectMethods({ ...record, methods: new Map([
        [ "Concrete", { hasCarbon: false, isStatic: false, isAbstract: false } ]
    ]), methodRows: [ { name: "Published", key: "Concrete" } ] }, baseClasses, new Map());
    assert.equal(exposed.get("Concrete").hasCarbon, false);
    assert.equal(exposed.get("Published").hasCarbon, true);
});
