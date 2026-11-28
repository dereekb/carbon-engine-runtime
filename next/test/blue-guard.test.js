// The fresh Blue readers and writers, step 7: a file of the fresh set imports only what its plan allows. From the
// built library: what is ported from Blue where Carbon uses it, ClassInfo, VarEntry, BlueVariable and the traits
// (global/blueexposure), Blue's constants and Carbon's log; the library's IRootReader interface; Blue's service instance
// for its outputs and resMan's providers; the `yaml` package for Red; and the fresh set itself. Nothing of ours:
// not global/graph, not the library's readers and writers, nothing in src.
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const blueDir = path.join(here, "..", "blue");
const DIST = "../../npm/dist/";

/** Every file of the built library a fresh file may import, by its path in npm/dist. */
const allowedDist = new Set([
  // Blue's exposure: the factory, IRoot, the casts, ICustomPersist, IInitialize/INotify, ICopierCustomAssignment
  "blue/exposure/IRoot.js",
  "blue/exposure/BlueClasses.js",
  "blue/exposure/IList.js",
  "blue/exposure/IBlueStructureList.js",
  "blue/exposure/IBlueStructureListNotify.js",
  "blue/exposure/ICustomPersist.js",
  "blue/exposure/IInitialize.js",
  "blue/exposure/INotify.js",
  "blue/exposure/ICopierCustomAssignment.js",
  // Blue's interfaces the readers implement or call, and the object-metadata service
  "blue/interfaces/IBlueObjectBuilder.js",
  "blue/interfaces/ICacheable.js",
  "blue/interfaces/IBlueObjectProxy.js",
  "blue/interfaces/IBlueObjectMetadata.js",
  "blue/interfaces/IBlueResFileSystem.js",
  "blue/services/BlueObjectMetadata.js",
  // The library's IRootReader, a pure Carbon declaration, used in place of a second one (coordinator, 2026-11-29)
  "blue/format/IRootReader.js",
  // Blue's service instance: its outputs (WriteObjectToFile) and resMan's providers (CreateObjectFromFile)
  "blue/blue.js",
  // Blue's constants and Carbon's log
  "global/consts/blue.js",
  "global/logging/ccpLog.js"
]);

/** A folder of the built library any of whose files a fresh file may import: ClassInfo, VarEntry, BlueVariable, the traits. */
const allowedDistFolders = [ "global/blueexposure/" ];

/** The packages a fresh file may import, and which files may: the `yaml` package is Red's alone. */
const allowedPackages = new Map([ [ "yaml", new Set([ "YamlReader.js", "YamlWriter.js" ]) ] ]);

/**
 * The static import specifiers of a source file.
 *
 * @param {string} source The file's text.
 * @returns {string[]} The specifiers.
 */
function importsOf(source)
{
  const found = [];
  for (const match of source.matchAll(/^\s*import\s[^;]*?\bfrom\s+["']([^"']+)["']/gmu)) found.push(match[1]);
  for (const match of source.matchAll(/^\s*import\s+["']([^"']+)["']/gmu)) found.push(match[1]);
  return found;
}

/**
 * Why a specifier is not allowed in a file, or null.
 *
 * @param {string} file The file's name in next/blue.
 * @param {string} specifier The specifier.
 * @returns {string|null} The reason, or null.
 */
function refusal(file, specifier)
{
  if (specifier.startsWith("./"))
  {
    return fs.existsSync(path.join(blueDir, specifier)) ? null : "names no file of the fresh set";
  }
  if (specifier.startsWith(DIST))
  {
    const inDist = specifier.slice(DIST.length);
    if (allowedDist.has(inDist) || allowedDistFolders.some(folder => inDist.startsWith(folder))) return null;
    return "is not in the plan's list of what may be used";
  }
  if (allowedPackages.has(specifier))
  {
    return allowedPackages.get(specifier).has(file) ? null : "is a package only Red's reader and writer use";
  }
  return "is outside the built library and the fresh set";
}

const files = fs.readdirSync(blueDir).filter(name => name.endsWith(".js")).sort();

test("every fresh file imports only what the plan allows", () =>
{
  const refused = [];
  for (const file of files)
  {
    for (const specifier of importsOf(fs.readFileSync(path.join(blueDir, file), "utf8")))
    {
      const reason = refusal(file, specifier);
      if (reason !== null) refused.push(`${file}: "${specifier}" ${reason}`);
    }
  }
  assert.deepEqual(refused, []);
});

test("no fresh file loads a module any other way", () =>
{
  const found = [];
  for (const file of files)
  {
    // JSDoc names types as `import("...")`, so the code is read without its block comments.
    const source = fs.readFileSync(path.join(blueDir, file), "utf8").replace(/\/\*[\s\S]*?\*\//gu, "");
    if (/\bimport\s*\(/u.test(source)) found.push(`${file}: a dynamic import`);
    if (/\brequire\s*\(/u.test(source)) found.push(`${file}: require`);
  }
  assert.deepEqual(found, []);
});

test("the guard refuses what the plan rules out", () =>
{
  assert.notEqual(refusal("BlackReader.js", "../../npm/dist/global/graph/CjsGraph.js"), null);
  assert.notEqual(refusal("BlackReader.js", "../../npm/dist/blue/formats/black/BlackReader.js"), null);
  assert.notEqual(refusal("BlackReader.js", "../../src/blue/exposure/IRoot.js"), null);
  assert.notEqual(refusal("BlackReader.js", "#be"), null);
  assert.notEqual(refusal("BlackReader.js", "yaml"), null);
  assert.equal(refusal("YamlReader.js", "yaml"), null);
});
