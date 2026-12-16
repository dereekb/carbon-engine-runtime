import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";

test("every Blue source file parses, with decorators as the build reads them", () =>
{
    const root = fileURLToPath(new URL("../../src/blue/", import.meta.url));
    for (const relative of fs.readdirSync(root, {recursive: true}).filter(name => name.endsWith(".js")))
    {
        const source = fs.readFileSync(path.join(root, relative), "utf8");
        assert.doesNotThrow(() => parse(source, {sourceType: "module", plugins: [ "decorators" ]}), relative);
    }
});
