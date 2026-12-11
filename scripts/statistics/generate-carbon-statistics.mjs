// Generates test/support/carbon-statistics.json: every statistics entry Carbon declares with CCP_STATS_DECLARE
// (core/include/CcpStatistics.h:193), by name, with its reset rule, type and description and where it is declared. The
// name check (test/global/statistics/carbon-statistics-names.test.js) reads it: every entry our runtime registers under
// a Carbon name is declared as Carbon declares it.
//
// Usage: CARBON_ROOT=<Carbon checkout> node scripts/statistics/generate-carbon-statistics.mjs
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { requireCarbonRoot } from "../lib/carbon-root.js";

const root = requireCarbonRoot();
const out = join(dirname(fileURLToPath(import.meta.url)), "../../test/support/carbon-statistics.json");
const EXTENSIONS = new Set([ ".cpp", ".h", ".hpp", ".c", ".cc", ".mm", ".m", ".inl", ".cxx", ".hxx", ".ipp" ]);
const TYPES = [ "CST_COUNTER_HIGH", "CST_COUNTER_LOW", "CST_MEMORY", "CST_TIME" ];

/** Every source file under a directory, skipping version-control folders. */
function* SourceFiles(dir)
{
    for (const name of readdirSync(dir))
    {
        if (name === ".git") continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) yield* SourceFiles(path);
        else if (EXTENSIONS.has(name.slice(name.lastIndexOf(".")))) yield path;
    }
}

/** The source with comments and `#define` bodies blanked, newlines kept so offsets keep their line. */
function Clean(text)
{
    let result = "", i = 0;
    while (i < text.length)
    {
        const c = text[i], next = text[i + 1];
        if (c === "/" && next === "/") { while (i < text.length && text[i] !== "\n") { result += " "; i++; } continue; }
        if (c === "/" && next === "*")
        {
            while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) { result += text[i] === "\n" ? "\n" : " "; i++; }
            result += "  "; i += 2; continue;
        }
        if (c === "\"")
        {
            result += c; i++;
            while (i < text.length && text[i] !== "\"") { if (text[i] === "\\") { result += text[i++]; } result += text[i++]; }
            result += "\""; i++; continue;
        }
        result += c; i++;
    }
    // A macro definition's body names the macro's parameters, not an entry.
    return result.replace(/^[ \t]*#[ \t]*define\b(?:[^\n]*\\\n)*[^\n]*/gm, line => line.replace(/[^\n]/g, " "));
}

/** The arguments of a call starting at an open parenthesis: split at top-level commas. */
function Arguments(text, open)
{
    const args = [];
    let depth = 0, start = open + 1, i = open;
    for (; i < text.length; i++)
    {
        const c = text[i];
        if (c === "\"") { i++; while (text[i] !== "\"") { if (text[i] === "\\") i++; i++; } continue; }
        if (c === "(") depth++;
        else if (c === ")") { if (--depth === 0) break; }
        else if (c === "," && depth === 1) { args.push(text.slice(start, i).trim()); start = i + 1; }
    }
    args.push(text.slice(start, i).trim());
    return args;
}

/** A C++ string argument's value: adjacent literals joined, escapes read. */
function Literal(arg)
{
    const parts = [ ...arg.matchAll(/"((?:[^"\\]|\\.)*)"/g) ].map(match => match[1].replace(/\\(.)/g, (_, ch) => ch === "n" ? "\n" : ch));
    if (parts.length === 0) throw new Error(`not a string literal: ${arg}`);
    return parts.join("");
}

const byName = new Map();
for (const path of SourceFiles(root))
{
    const text = Clean(readFileSync(path, "latin1"));
    for (const match of text.matchAll(/\bCCP_STATS_DECLARE\s*\(/g))
    {
        const open = match.index + match[0].length - 1;
        const [ , name, reset, type, description ] = Arguments(text, open);
        const line = text.slice(0, match.index).split("\n").length;
        const entry = { name: Literal(name), resetPerFrame: reset === "true", type: TYPES.indexOf(type), description: Literal(description) };
        if (entry.type === -1) throw new Error(`${path}:${line}: unknown type ${type}`);
        const declared = `${relative(root, path).replaceAll("\\", "/")}:${line}`;
        const known = byName.get(entry.name);
        if (known === undefined) byName.set(entry.name, { ...entry, declared: [ declared ] });
        else
        {
            if (known.resetPerFrame !== entry.resetPerFrame || known.type !== entry.type || known.description !== entry.description)
                throw new Error(`${declared}: ${entry.name} is declared differently at ${known.declared[0]}`);
            known.declared.push(declared);
        }
    }
}

const entries = [ ...byName.values() ].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
for (const entry of entries) entry.declared.sort();
writeFileSync(out, JSON.stringify({
    generatedBy: "scripts/statistics/generate-carbon-statistics.mjs",
    source: "CCP_STATS_DECLARE (core/include/CcpStatistics.h:193) across the Carbon checkout",
    types: TYPES,
    entries
}, null, 2) + "\n");
console.log(`${entries.length} names, ${entries.reduce((sum, entry) => sum + entry.declared.length, 0)} declarations -> ${relative(process.cwd(), out)}`);
