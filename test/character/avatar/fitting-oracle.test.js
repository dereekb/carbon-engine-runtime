// The fitting weights against the client's own: each character-select character's `blendshapes.yaml`
// (`res:/graphics/character/unique/characterselect/<name>/`) is the client's morph weights for the outfit its recipe
// (`res:/graphics/character/dnafiles/characterselect/<name>.prs`) describes. The client's paper doll is Python and not
// in Carbon, so these files are the evidence for the fitting rule (`CjsAvatarRules.resolveUtilityShapes`). `aam` has
// no recipe; its outfit is the nude male, the sex's default.
//
// Each character's names compared are our fitting's, the client's utility shapes (the names both sexes'
// `utilityshapes/modifiernames.yaml` list) and the character's pinned names. A pinned name in `differing` is known to
// differ for a reason outside the combining rule: our weight must still be the pinned one and the client's must differ,
// so a fix takes it off the list. The models load too (`LoadModels`), so a nude carrier a worn part copies is not worn
// (`CjsAvatarRules.carrierCopied`): the female legs under trousers, which the client's recipes do not list.
//
// The second test compares what the same recipes' face and body shapes and archetypes bake at (`CjsAvatarFactory.ReadRecipe`:
// the archetype part's sculpt and strength) with the same files, its known differences in `differingShapes`.
//
// Game files are never committed (org rule). The test reads through tools-core's service and skips when it is not
// running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarDataMgr, CjsAvatarFactory } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/**
 * The names known to differ from the client's, by character: our weight for each name (undefined where ours has none)
 * and the reason.
 * @type {Array<{ characters: string[], ours: Object<string, number|undefined>, reason: string }>}
 */
const differing = [
    {
        characters: [ "achura", "amarr", "brutor", "civire", "deteis", "gallente", "intaki", "jinmei", "khanid", "nikunni", "sebiestor", "vherokior" ].map(name => name + "femaleclothing"),
        ours: { loosechestshape: 0.3 },
        reason: "every female shirt asks for loosechestshape###0.3 and nothing else names it; the client has 1"
    },
    {
        characters: [ "amarrfemaleclothing", "khanidfemaleclothing", "nikunnifemaleclothing" ],
        ours: { pushhemhighshape: 0.35 },
        reason: "pantsaf01 asks for PushHemhighShape###0.35 and nothing else names it; the client has 0.25"
    },
    {
        characters: [ "amarrmaleclothing", "khanidmaleclothing", "nikunnimaleclothing" ],
        ours: { pinchhipsshape: 0.19999999999999996 },
        reason: "the recipe's own dependants/drape/standard entry (no worn part lists a drape) adds the drape's #0.01; "
            + "the reader keeps a recipe's dependant entries unapplied"
    },
    {
        characters: [ "vherokiormaleclothing" ],
        ours: { pinchtuckshape: -1 },
        reason: "the recipe lists bottominner/legs_nude, which the client keeps under the trousers; its occlusion counts"
    }
];

/**
 * The recipe shapes known to differ from the client's, by character: our weight for each name (undefined where ours has
 * none) and the reason.
 * @type {Array<{ characters: string[], ours: Object<string, number|undefined>, reason: string }>}
 */
const differingShapes = [
    {
        characters: [ "achura", "intaki", "jinmei", "nikunni", "vherokior" ].map(name => name + "femaleclothing"),
        ours: { lashes_upshape: 1 },
        reason: "the recipe's face shape is 1, and the eyeliner's metadata asks for the utility shape of that name, which the client bakes "
            + "(0.4 or 0.7); the reader gives way only to the utility shapes the recipe itself lists"
    },
    {
        characters: [ "civiremaleclothing" ],
        ours: { ccshape: undefined },
        reason: "the recipe names its bloodline only by its head, whose metadata asks for archetypes/ccshape###1.2; the reader reads the "
            + "archetype from the recipe's own entries"
    }
];

/** A shipped file's bytes from the service. */
async function Bytes(path)
{
    const response = await fetch(base + "/resources/" + path.replace(/^res:\//u, ""));
    if (!response.ok) throw new Error(path + ": " + response.status);
    return new Uint8Array(await response.arrayBuffer());
}

/** A shipped text file. */
async function Text(path)
{
    return new TextDecoder().decode(await Bytes(path));
}

/** Blue's services reading the character content through tools-core, put back after the test; a catalogue and factory. */
async function Setup(t)
{
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths, resMan });
    t.after(() =>
    {
        Object.assign(blue, previous);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    return { mgr, factory };
}

/** The characters: every character-select folder with a blendshapes.yaml. */
function Characters()
{
    const folder = "res:/graphics/character/unique/characterselect/";
    const names = Array.from(blue.paths.Filter(folder + "*/blendshapes.yaml")).map(path => path.slice(folder.length, path.lastIndexOf("/"))).sort();
    assert.equal(names.length, 25);
    return { folder, names };
}

/** The client's morph weights for a character, by name. */
async function ClientWeights(character)
{
    const client = {};
    for (const match of (await Text(character + "/blendshapes.yaml")).replace(/[{}\n]/gu, " ").matchAll(/([A-Za-z0-9_]+):\s*(-?[0-9.e+-]+)/gu))
        client[match[1]] = Number(match[2]);
    return client;
}

test("the fitting weights of the 25 character-select characters are the client's", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const { mgr, factory } = await Setup(t);

    // The utility shapes' names, both sexes'.
    const utility = new Set();
    for (const sex of mgr.GetGenericData().sexes)
    {
        const listed = await Text(sex.root + mgr.GetGenericData().utilityShapeFolder + "/modifiernames.yaml");
        for (const line of listed.split(/\r?\n/u)) if (line.trim() !== "") utility.add(line.trim().toLowerCase());
    }

    const { folder, names } = Characters();

    const known = new Map();
    for (const entry of differing) for (const character of entry.characters) for (const name of Object.keys(entry.ours))
        known.set(character + "|" + name, { name, ours: entry.ours[name], reason: entry.reason });

    let exact = 0, compared = 0, pinned = 0;
    for (const character of names)
    {
        const recipe = "res:/graphics/character/dnafiles/characterselect/" + character + ".prs";
        const definition = Array.from(blue.paths.Filter(recipe)).length ? await factory.ReadRecipe(recipe) : factory.ReadDefault("male");
        await factory.LoadRecords(definition);
        await factory.LoadModels(definition);
        const ours = factory.ApplyRules(definition).fitting.weights;

        const client = await ClientWeights(folder + character);

        let same = true;
        const pins = Array.from(known.entries()).filter(([ key ]) => key.startsWith(character + "|")).map(([ , pin ]) => pin.name);
        for (const name of new Set([ ...Object.keys(ours), ...Object.keys(client).filter(key => utility.has(key)), ...pins ]))
        {
            compared++;
            const pin = known.get(character + "|" + name);
            if (pin === undefined) assert.equal(ours[name], client[name], character + " " + name);
            else
            {
                pinned++;
                assert.equal(ours[name], pin.ours, character + " " + name + " moved from its pinned weight (" + pin.reason + ")");
                assert.notEqual(ours[name], client[name], character + " " + name + " now matches; take it off the list (" + pin.reason + ")");
                same = false;
            }
        }
        if (same) exact++;
    }
    t.diagnostic(exact + " of 25 characters match exactly; " + compared + " names compared, " + pinned + " pinned");
    assert.equal(pinned, known.size);
    assert.equal(pinned, 19);
});

test("the recipe shapes and archetypes of the 24 character-select recipes bake at the client's weights", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const { mgr, factory } = await Setup(t);
    const { folder, names } = Characters();

    const known = new Map();
    for (const entry of differingShapes) for (const character of entry.characters) for (const name of Object.keys(entry.ours))
        known.set(character + "|" + name, { ours: entry.ours[name], reason: entry.reason });

    let recipes = 0, compared = 0, pinned = 0;
    for (const character of names)
    {
        const recipe = "res:/graphics/character/dnafiles/characterselect/" + character + ".prs";
        if (Array.from(blue.paths.Filter(recipe)).length === 0) continue;
        recipes++;
        const definition = await factory.ReadRecipe(recipe), part = definition.GetPart("archetype");
        await factory.LoadRecords(definition);

        // Ours: the sculpt, and the archetype's morph at its strength. The client's: every one of those names it weights,
        // and every archetype's morph, so a bloodline the reader missed shows.
        const root = mgr.GetGenericData().sexes.find(sex => sex.name === definition.sex).root;
        const ours = Object.fromEntries(part.sculpt.map(row => [ row.name, row.value ]));
        ours[mgr.GetArchetypeMorphName(definition.sex, root + part.option)] = part.strength;
        const client = await ClientWeights(folder + character);
        const archetypes = mgr.ListArchetypeMorphNames(definition.sex).filter(name => client[name] !== undefined);

        const pins = Array.from(known.keys()).filter(key => key.startsWith(character + "|")).map(key => key.slice(character.length + 1));
        // The default archetype of a character whose bloodline is pinned as missed is not one its recipe names.
        const missed = pins.some(name => archetypes.includes(name));
        for (const name of new Set([ ...Object.keys(ours).filter(key => !missed || key !== mgr.GetArchetypeMorphName(definition.sex, root + part.option)), ...archetypes, ...pins ]))
        {
            compared++;
            const pin = known.get(character + "|" + name), wanted = client[name] === undefined ? undefined : Math.fround(client[name]);
            if (pin === undefined) assert.equal(ours[name], wanted, character + " " + name);
            else
            {
                pinned++;
                assert.equal(ours[name], pin.ours, character + " " + name + " moved from its pinned weight (" + pin.reason + ")");
                assert.notEqual(ours[name], wanted, character + " " + name + " now matches; take it off the list (" + pin.reason + ")");
            }
        }
    }
    t.diagnostic(recipes + " recipes; " + compared + " names compared, " + pinned + " pinned");
    assert.equal(recipes, 24);
    assert.equal(pinned, known.size);
});
