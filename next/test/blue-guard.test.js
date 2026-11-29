// The fresh Blue readers and writers, step 7: a file of the fresh set imports only what its plan allows. From the
// built library: what is ported from Blue where Carbon uses it, ClassInfo, VarEntry, BlueVariable and the traits
// (global/blueexposure), Blue's constants and Carbon's log; the library's IRootReader interface; Blue's service instance
// for its outputs and resMan's providers; the `yaml` package for Red; and the fresh set itself. Nothing of ours:
// not global/graph, not the library's readers and writers, nothing in src. Each specifier is resolved before it is
// checked, so a `..` cannot climb out of what is allowed; the guard checks a file's own imports, not what an allowed
// module imports in turn.
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const blueDir = path.resolve(here, "..", "blue");
const distDir = path.resolve(here, "..", "..", "npm", "dist");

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
  "global/logging/ccpLog.js",
  // ClassInfo, VarEntry, BlueVariable and the traits, with the iterator, the layouts and the member offsets they use
  "global/blueexposure/ClassInfo.js",
  "global/blueexposure/ClassInfoCompile.js",
  "global/blueexposure/BlueVariable.js",
  "global/blueexposure/BlueMemberIterator.js",
  "global/blueexposure/BlueStructureDefinition.js",
  "global/blueexposure/blueUtil.js",
  "global/blueexposure/registry.js",
  // The exposure declarations a class is defined with (`be`, and `meta` and `type` from the folder's index)
  "global/blueexposure/be.js",
  "global/blueexposure/index.js"
]);

/** The packages a fresh file may import, and which files may: the `yaml` package is Red's alone. */
const allowedPackages = new Map([ [ "yaml", new Set([ "YamlReader.js", "YamlWriter.js" ]) ] ]);

/** The file names a module may have. */
const MODULE = /\.(?:js|mjs|cjs)$/u;

/**
 * A source with its comments blanked and, when asked, its strings too, so a check reads only code.
 *
 * @param {string} source The file's text.
 * @param {boolean} blankStrings Whether string contents are blanked as well.
 * @returns {string} The text, the same length.
 */
function codeOf(source, blankStrings)
{
  let out = "";
  for (let i = 0; i < source.length; i++)
  {
    const c = source[i];
    if (c === "/" && source[i + 1] === "/")
    {
      while (i < source.length && source[i] !== "\n") { out += " "; i++; }
      out += source[i] ?? "";
    }
    else if (c === "/" && source[i + 1] === "*")
    {
      const end = source.indexOf("*/", i + 2);
      const stop = end < 0 ? source.length : end + 2;
      out += source.slice(i, stop).replace(/[^\n]/gu, " ");
      i = stop - 1;
    }
    else if (c === "\"" || c === "'" || c === "`")
    {
      let j = i + 1;
      while (j < source.length && source[j] !== c) j += source[j] === "\\" ? 2 : 1;
      const text = source.slice(i, j + 1);
      out += blankStrings ? c + text.slice(1, -1).replace(/[^\n]/gu, " ") + c : text;
      i = j;
    }
    else
    {
      out += c;
    }
  }
  return out;
}

/**
 * The module specifiers a source names: `import ... from`, `export ... from` and a bare `import "..."`.
 *
 * @param {string} source The file's text.
 * @returns {string[]} The specifiers.
 */
function importsOf(source)
{
  const code = codeOf(source, false);
  const found = [];
  for (const match of code.matchAll(/\b(?:import|export)\b[^;"'`]*?\bfrom\s*(["'])([^"']+)\1/gu)) found.push(match[2]);
  for (const match of code.matchAll(/\bimport\s*(["'])([^"']+)\1/gu)) found.push(match[2]);
  return found;
}

/**
 * Why a specifier is not allowed in a file, or null.
 *
 * @param {string} file The importing file, as a path under next/blue.
 * @param {string} specifier The specifier.
 * @returns {string|null} The reason, or null.
 */
function refusal(file, specifier)
{
  if (specifier.startsWith(".") || specifier.startsWith("/"))
  {
    // Resolved as Node resolves it, so `..`, `%2e%2e` and a backslash cannot climb out of what is allowed.
    const target = fileURLToPath(new URL(specifier, pathToFileURL(path.join(blueDir, file))));
    const inBlue = path.relative(blueDir, target);
    if (!inBlue.startsWith("..") && !path.isAbsolute(inBlue))
    {
      return fs.existsSync(target) && MODULE.test(target) ? null : "names no module of the fresh set";
    }
    const inDist = path.relative(distDir, target).split(path.sep).join("/");
    if (inDist.startsWith("..") || path.isAbsolute(inDist)) return "is outside the built library and the fresh set";
    if (allowedDist.has(inDist)) return null;
    return "is not in the plan's list of what may be used";
  }
  if (allowedPackages.has(specifier))
  {
    return allowedPackages.get(specifier).has(path.basename(file)) ? null : "is a package only Red's reader and writer use";
  }
  return "is outside the built library and the fresh set";
}

/**
 * Every module of the fresh set, as a path under next/blue, subfolders included.
 *
 * @param {string} dir The folder.
 * @returns {string[]} The paths.
 */
function modulesIn(dir)
{
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }))
  {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...modulesIn(full));
    else if (MODULE.test(entry.name)) found.push(path.relative(blueDir, full));
  }
  return found.sort();
}

const files = modulesIn(blueDir);

test("every fresh file imports only what the plan allows", () =>
{
  // The guard reads the folder it means to: an empty or wrong folder would pass every test.
  for (const name of [ "BlackReader.js", "YamlWriter.js", "GraphReader.js", "BlueStructureList.js" ]) assert.ok(files.includes(name), name);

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

test("no fresh file loads code any other way", () =>
{
  const found = [];
  for (const file of files)
  {
    const code = codeOf(fs.readFileSync(path.join(blueDir, file), "utf8"), true);
    for (const [ pattern, name ] of [
      [ /(?<![.\w$])import\s*\(/u, "a dynamic import" ], [ /(?<![.\w$])require\s*\(/u, "require" ],
      [ /\bcreateRequire\b/u, "createRequire" ], [ /(?<![.\w$])eval\s*\(/u, "eval" ],
      [ /\bnew\s+Function\b/u, "new Function" ], [ /\bgetBuiltinModule\b/u, "getBuiltinModule" ]
    ])
    {
      if (pattern.test(code)) found.push(`${file}: ${name}`);
    }
  }
  assert.deepEqual(found, []);
});

test("a fresh file uses only blue.paths and blue.outputs of Blue's service instance (coordinator, 2026-11-29)", () =>
{
  const found = [];
  for (const file of files)
  {
    const code = codeOf(fs.readFileSync(path.join(blueDir, file), "utf8"), true);
    for (const line of code.split("\n"))
    {
      // The import names it; any other use must be `.paths` or `.outputs` (no `blue[...]`, no `{ ... } = blue`).
      if (/^\s*import\b/u.test(line)) continue;
      if (/(?<![.\w$])blue\b(?!\.(?:paths|outputs)\b)/u.test(line)) found.push(`${file}: ${line.trim()}`);
    }
  }
  assert.deepEqual(found, []);
});

test("the guard refuses what the plan rules out", () =>
{
  for (const specifier of [
    "../../npm/dist/global/graph/CjsGraph.js",
    "../../npm/dist/global/blueexposure/../graph/CjsGraph.js",
    "../../npm/dist/global/blueexposure/%2e%2e/graph/CjsGraph.js",
    "../../npm/dist/global/blueexposure/ClassInfoUI.js",
    "../../npm/dist/blue/formats/black/BlackReader.js",
    "./../../src/global/graph/CjsGraph.js",
    "../../src/blue/exposure/IRoot.js",
    "#be",
    "node:fs",
    "gl-matrix",
    "yaml"
  ])
  {
    assert.notEqual(refusal("BlackReader.js", specifier), null, specifier);
  }
  assert.equal(refusal("YamlReader.js", "yaml"), null);
  assert.equal(refusal("BlackReader.js", "./IRootReaderBase.js"), null);
  assert.deepEqual(importsOf("export * from \"../x.js\"; import{a}from'./b.js'; /* import c from \"./c.js\" */ x; import \"./d.js\";"),
    [ "../x.js", "./b.js", "./d.js" ]);
  assert.ok(/\bimport\s*\(/u.test(codeOf("const s = \"/*\"; import(\"x\"); const t = \"*/\";", true)));
  assert.ok(!/(?<![.\w$])import\s*\(/u.test(codeOf("this.import(node); // import (load)", true)));
});
