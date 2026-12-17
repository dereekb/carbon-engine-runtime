// Setting names: `be.setting` describes a setting Carbon registers (TRI_REGISTER_SETTING), `meta.setting` one of ours.
//
// Every setting the built library registers is compared with Carbon's names (TriSettingNames, global/consts/trinity.js):
// one marked as Carbon's must be on the list, and one of ours must not be. It reads the registered records, so a name
// made in a loop or passed to registerSetting directly is checked as a decorator's is.
//
// Every module under src that declares a setting is loaded, since the root does not load them all (the WebGPU backend and
// the character layer load later). The library is read from CJS_DIST or npm/dist, which this needs. There is no baseline: every finding fails.

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isUnshippedSource } from "./lib/unshipped-source.js";

/**
 * The settings whose mark disagrees with Carbon's list.
 *
 * @param {Array<{name: string, carbon: boolean}>} records The registered settings.
 * @param {string[]} carbonNames The names Carbon registers.
 * @returns {string[]} One line per finding.
 */
export function findSettingNameHits(records, carbonNames)
{
    const names = new Set(carbonNames);
    return records.filter(record => record.carbon !== names.has(record.name)).map(record => record.carbon
        ? `be.setting "${record.name}": Carbon registers no setting by this name; use meta.setting.`
        : `meta.setting "${record.name}": the name is Carbon's; use be.setting.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const dist = process.env.CJS_DIST ? path.resolve(process.env.CJS_DIST) : path.join(root, "npm", "dist");
    const load = file => import(pathToFileURL(path.join(dist, file)).href);

    await load("index.js");
    for (const entry of fs.readdirSync(path.join(root, "src"), { recursive: true, withFileTypes: true }))
    {
        const file = path.join(entry.parentPath, entry.name);
        if (!entry.isFile() || !entry.name.endsWith(".js") || isUnshippedSource(path.relative(root, file))) continue;
        if (/\.setting\(|\bregisterSetting\(/u.test(fs.readFileSync(file, "utf8"))) await load(path.relative(path.join(root, "src"), file));
    }

    const { getSettings } = await load("global/blueexposure/meta.js");
    const { TriSettingNames } = await load("global/consts/trinity.js");

    const hits = findSettingNameHits(getSettings(), TriSettingNames);
    for (const hit of hits) console.error(hit);
    console.log(`Setting names: ${getSettings().length} settings, ${hits.length} finding(s).`);
    process.exit(hits.length ? 1 : 0);
}
