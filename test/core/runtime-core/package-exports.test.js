import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";


const packageRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../..",
);

test("the core subpaths are import-inert and share package identities", () =>
{
    const probe = spawnSync(process.execPath, [
        "--input-type=module",
        "--eval",
        `
            const guarded = [ "document", "window", "navigator", "screen", "Worker", "AudioContext", "webkitAudioContext" ];
            for (const name of guarded)
            {
                Object.defineProperty(globalThis, name, {
                    configurable: true,
                    get()
                    {
                        throw new Error(\`Core import touched \${name}\`);
                    }
                });
            }

            const core = await import("@carbonenginejs/runtime/core");
            const platform = await import("@carbonenginejs/runtime/core/platform");
            const root = await import("@carbonenginejs/runtime");

            const blue = await import("@carbonenginejs/runtime/blue");
            const audio = await import("@carbonenginejs/runtime/audio");
            for (const name of ["CjsBlue", "BlueResMan", "BlueClasses"])
            {
                if (root[name] !== blue[name] || typeof root[name] !== "function")
                    throw new Error("Blue identity mismatch: " + name);
            }
            for (const name of ["ICjsWwiseSoundEngine", "CjsWwiseSoundEngineStub"])
            {
                if (root[name] !== audio[name] || typeof root[name] !== "function")
                    throw new Error("Shared audio identity mismatch: " + name);
            }

            if ("default" in core || typeof core.CjsLibrary !== "function")
            {
                throw new Error("Core exports CjsLibrary by name only, with no default");
            }
            if (root.CjsLibrary !== core.CjsLibrary)
            {
                throw new Error("CjsLibrary must retain its core identity at the aggregate root");
            }
            for (const name of [
                "CjsWebGLProbe",
                "Tr2DisplayMode",
                "Tr2PlatformInfo",
                "Tr2VideoAdapter",
                "Tr2VideoAdapters",
                "Tr2VideoDriver"
            ])
            {
                if (platform[name] === undefined)
                {
                    throw new Error(\`Missing core platform export: \${name}\`);
                }
                if (core[name] !== platform[name] || root[name] !== platform[name])
                {
                    throw new Error(\`Core platform identity mismatch: \${name}\`);
                }
            }
        `,
    ], {
        cwd: path.join(packageRoot, "npm"),
        encoding: "utf8",
    });

    assert.equal(probe.status, 0, probe.stderr || probe.stdout);
});

test("the built package exports the source package's subpaths, each at its built file", () =>
{
    const read = file => JSON.parse(readFileSync(path.join(packageRoot, file), "utf8")).exports;
    const source = read("package.json"), built = read("npm/package.json");
    assert.deepEqual(Object.keys(built), Object.keys(source));
    for (const [ key, target ] of Object.entries(source))
    {
        // A null target blocks the subpath in both; the source maps src (or the built tree) where the package maps dist.
        const expected = target === null ? null : target.replace(/^\.\/(?:src|npm\/dist)\//u, "./dist/");
        assert.equal(built[key], expected, key);
        if (expected === null) continue;
        const file = expected.includes("*") ? expected.slice(0, expected.indexOf("*")) : expected;
        assert.ok(existsSync(path.join(packageRoot, "npm", file)), `${key} -> ${expected}`);
    }
});