import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../src/blue/index.js";
import { CjsLibrary } from "../../src/core/CjsLibrary.js";
import { Tny } from "../../src/wrap/services/Tny.js";
import { TnyServiceAPI } from "../../src/wrap/services/TnyServiceAPI.js";
import { TnyScene } from "../../src/wrap/TnyScene.js";
import { TnySpaceObject } from "../../src/wrap/objects/TnySpaceObject.js";
import { TnyShip } from "../../src/wrap/objects/TnyShip.js";
import { TnySkinIdentity } from "../../src/wrap/objects/TnySkinIdentity.js";
import { EveShip2 } from "../../src/trinity/eve/spaceObject/EveShip2.js";
import { EveSpaceScene } from "../../src/trinity/eve/scene/EveSpaceScene.js";

const RIFTER = "mf4_t1:minmatarbase:minmatar";
const SKINNED = "mf4_t1:minmatarbase:minmatar:mesh?mat_a;mat_b;none;none";

/** The bare type's record as tools-core's `dna/resolve` sends it: IDs as strings. */
const BARE = { target: "eve", build: "1", typeID: "587", graphicID: "46", skinID: null, skinMaterialID: null,
    materialSetID: null, graphicMaterialSetID: null, typeName: "Rifter", dna: RIFTER };

/** The type in one of its skins, as tools-core sends it. */
const SKIN = { ...BARE, skinID: "1234", skinMaterialID: "5", materialSetID: "6", graphicMaterialSetID: "6",
    skinName: "Rifter Rust", materialSetName: "rust", dna: SKINNED };

/** A SOF catalog that knows every hull, faction and race: enough for EveSOFDNA's own parse of a DNA string. */
const CATALOG = { GetHullData: () => ({}), GetFactionData: () => ({}), GetRaceData: () => ({}), GetPatternData: () => null,
    GetGenericData: () => ({}) };

/**
 * A TnyServiceAPI over a stand-in transport that answers each URL as `answer` says.
 * @param {Function} answer Called with the request URL; returns `{ status, body }`.
 * @returns {{service: TnyServiceAPI, urls: URL[]}}
 */
function api(answer)
{
    const urls = [];
    const fetcher = async url =>
    {
        urls.push(new URL(url));
        const { status = 200, body } = answer(urls.at(-1));
        return new Response(JSON.stringify(body), { status });
    };
    return { urls, service: new TnyServiceAPI(null, { url: "https://example.invalid", fetcher, tables: {} }) };
}

/**
 * Publishes a client holding the given API service as Tny.instance, a library whose Fetch builds one native ship,
 * and a SOF whose catalog the DNA parse reads.
 * @param {object} t The test context.
 * @param {TnyServiceAPI|null} [service=null] The client's API service.
 * @returns {{native: EveShip2, fetched: string[], client: Tny}}
 */
function setup(t, service = null)
{
    const previous = blue.sof;
    t.after(() =>
    {
        blue.sof = previous;
    });
    blue.sof = { dataMgr: CATALOG };
    const native = new EveShip2(), fetched = [];
    t.mock.getter(CjsLibrary, "instance", () => ({ Fetch: async source =>
    {
        fetched.push(source);
        return native;
    } }));
    const client = new Tny().SetApiService(service);
    t.after(() => client.Close());
    t.mock.getter(Tny, "instance", () => client);
    return { native, fetched, client };
}

test("a type in one of its skins resolves through the API service, and the record fills the identity", async t =>
{
    const { urls, service } = api(() => ({ body: SKIN }));
    const { fetched } = setup(t, service);
    const ship = await TnyShip.fetch({ typeID: 587, skinID: 1234 });

    assert.deepEqual(fetched, [ SKINNED ], "the record's DNA is built");
    assert.equal(urls.length, 1, "the resolving record is the identity record");
    assert.equal(urls[0].pathname, "/eve/latest/dna/resolve");
    assert.equal(urls[0].searchParams.get("typeID"), "587");
    assert.equal(urls[0].searchParams.get("skinID"), "1234");

    const { identity } = ship;
    assert.deepEqual([ identity.typeID, identity.typeName, identity.graphicID, identity.dna ], [ 587, "Rifter", 46, SKINNED ]);
    assert.deepEqual([ identity.hull, identity.faction, identity.race ], [ "mf4_t1", "minmatarbase", "minmatar" ]);
    assert.equal(identity.skin.constructor, TnySkinIdentity);
    assert.deepEqual([ identity.skin.skinID, identity.skin.name, identity.skin.material ], [ 1234, "Rifter Rust", "mat_a;mat_b;none;none" ],
        "the material is the DNA's own material clause");
});

test("resolve answers a type's DNA and record without building it", async t =>
{
    const { service } = api(() => ({ body: BARE }));
    const { fetched } = setup(t, service);
    const resolved = await TnySpaceObject.resolve({ typeID: 587 });
    assert.equal(resolved.dna, RIFTER);
    assert.equal(resolved.resPath, null);
    assert.equal(resolved.record.typeID, 587);
    assert.equal(resolved.record.skinID, null);
    assert.deepEqual(fetched, []);
});

test("a type without an API service, or one the service does not know, rejects before building", async t =>
{
    const { fetched, client } = setup(t);
    await assert.rejects(TnyShip.fetch({ typeID: 587 }), /API service to resolve a typeID/);

    const { service } = api(() => ({ status: 404, body: { error: "TypeID 9 not found", selection: { typeID: "9" } } }));
    client.SetApiService(service);
    await assert.rejects(TnyShip.fetch({ typeID: 9 }), /DNA HTTP 404: TypeID 9 not found/);
    assert.deepEqual(fetched, []);
});

test("a DNA fetch takes its identity record from the API service", async t =>
{
    const { urls, service } = api(() => ({ body: BARE }));
    const { fetched } = setup(t, service);
    const ship = await TnyShip.fetch({ dna: RIFTER });

    assert.deepEqual(fetched, [ RIFTER ]);
    assert.equal(urls[0].pathname, "/eve/latest/dna/identify");
    assert.equal(urls[0].searchParams.get("dna"), RIFTER);
    assert.deepEqual([ ship.identity.typeID, ship.identity.typeName, ship.identity.graphicID ], [ 587, "Rifter", 46 ]);
    assert.equal(ship.identity.skin, null, "the bare type wears no skin");
});

test("a DNA fetch keeps the SOF-only identity with no API service, and when the type is not known", async t =>
{
    const unknown = api(() => ({ status: 404, body: { error: `DNA "${RIFTER}" not found`, selection: { dna: RIFTER } } }));
    const { client } = setup(t);
    for (const service of [ null, unknown.service ])
    {
        client.SetApiService(service);
        const { identity } = await TnyShip.fetch({ dna: RIFTER });
        assert.deepEqual([ identity.typeID, identity.typeName, identity.graphicID, identity.dna ], [ -1, "", -1, RIFTER ]);
        assert.deepEqual([ identity.hull, identity.faction, identity.race ], [ "mf4_t1", "minmatarbase", "minmatar" ]);
        assert.equal(identity.skin, null);
    }
    assert.equal(unknown.urls.length, 1);
});

test("a DNA 404 that is not the type-not-known answer rejects", async t =>
{
    const { service } = api(() => ({ status: 404, body: { error: "DNA route not found" } }));
    const { fetched } = setup(t, service);
    await assert.rejects(TnyShip.fetch({ dna: RIFTER }), /DNA HTTP 404: DNA route not found/);
    assert.deepEqual(fetched, []);
});

test("a scene fetch passes the resolved DNA and record through to the wrapper", async t =>
{
    const { service } = api(() => ({ body: SKIN }));
    const { native } = setup(t, service);
    const nativeScene = new EveSpaceScene();
    t.after(() => nativeScene.Destruct());
    const ship = await TnyScene.fromWrapped(nativeScene).Fetch({ typeID: 587, skinID: 1234 });
    assert.equal(ship.constructor, TnyShip);
    assert.equal(ship.wrapped, native);
    assert.equal(ship.identity.dna, SKINNED);
    assert.equal(ship.identity.skin.skinID, 1234);
    assert.equal(nativeScene.objects[0], native);
});

test("saved values set their scalars before the controllers start; dna and identity stay the load's", async t =>
{
    const { native } = setup(t);
    let started = null;
    t.mock.method(native, "StartControllers", () =>
    {
        started = [ native.activationStrength, native.displayKillCounterValue ];
    });
    const ship = await TnyShip.fetch({ dna: RIFTER, values: { dna: "other:faction:race", activationStrength: 0.25, killCount: 3,
        identity: { _type: "TnyShipIdentity", typeID: 1, typeName: "Saved" } } });
    assert.deepEqual(started, [ 0.25, 3 ]);
    assert.equal(ship.activationStrength, 0.25);
    assert.equal(ship.identity.dna, RIFTER);
    assert.equal(ship.identity.typeID, -1);
    assert.equal(ship.identity.typeName, "");
});

test("saved values carrying a list member throw before the controllers start", async t =>
{
    const { native } = setup(t);
    const start = t.mock.method(native, "StartControllers");
    for (const key of [ "controllerVariables", "externalParameters", "slots" ])
        await assert.rejects(TnyShip.fetch({ dna: RIFTER, values: { killCount: 3, [key]: [] } }), new RegExp(`saved list ${key}`));
    assert.equal(start.mock.callCount(), 0);
});
