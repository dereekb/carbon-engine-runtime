import assert from "node:assert/strict";
import test from "node:test";
import "../../npm/dist/blue/index.js";
import { TnyShip } from "../../npm/dist/wrap/objects/TnyShip.js";
import { EveShip2 } from "../../npm/dist/trinity/eve/spaceObject/EveShip2.js";
import { Tr2ExternalParameter } from "../../npm/dist/trinity/core/binding/Tr2ExternalParameter.js";
import { TriTextureParameter } from "../../npm/dist/trinity/shader/parameter/TriTextureParameter.js";
import { Tr2FloatParameter } from "../../npm/dist/trinity/shader/parameter/Tr2FloatParameter.js";

/**
 * A ship as the SOF builds its banners: one ImageMap per banner, each aimed at by an external parameter named by
 * its usage (two alliance banners, one corporation banner).
 * @returns {{native: EveShip2, maps: TriTextureParameter[]}}
 */
function bannerShip()
{
    const native = new EveShip2(), maps = [];
    for (const [ name, path ] of [ [ "AllianceLogoResPath", "res:/a.dds" ], [ "CorpLogoResPath", "res:/c.dds" ], [ "AllianceLogoResPath", "res:/b.dds" ] ])
    {
        const map = new TriTextureParameter();
        map.name = "ImageMap";
        map.resourcePath = path;
        const externalParameter = new Tr2ExternalParameter();
        externalParameter.SetName(name);
        externalParameter.SetDestinationObject(map);
        externalParameter.SetDestinationAttribute("resourcePath");
        externalParameter.Initialize();
        native.externalParameters.Append(externalParameter);
        maps.push(map);
    }
    return { native, maps };
}

test("discovery makes one item per name, in the object's order, and the first parameter's path reaches every one of its name", () =>
{
    const { native, maps } = bannerShip();
    const ship = TnyShip.fromWrapped(native);
    const items = ship.GetValues({ skipGUIDs: true }).externalParameters;
    assert.deepEqual(items.map(item => [ item._type, item.name, item.resFilePath ]), [
        [ "TnyExternalParameter", "AllianceLogoResPath", "res:/a.dds" ],
        [ "TnyExternalParameter", "CorpLogoResPath", "res:/c.dds" ]
    ]);
    assert.equal(ship.externalParameters[0]._externalParameters.length, 2, "both alliance banners");
    assert.equal(ship.externalParameters[1]._externalParameters.length, 1, "the corporation banner");
    assert.deepEqual(maps.map(map => map.resourcePath), [ "res:/a.dds", "res:/c.dds", "res:/a.dds" ]);
});

test("an invalid parameter, a number or a string that is not a path makes no item and is not bound", () =>
{
    const { native, maps } = bannerShip();
    const unbound = new Tr2ExternalParameter();
    unbound.SetName("AllianceLogoResPath");
    unbound.Initialize();
    const scalar = new Tr2FloatParameter(), scaling = new Tr2ExternalParameter();
    scaling.SetName("Scale");
    scaling.SetDestinationObject(scalar);
    scaling.SetDestinationAttribute("value");
    scaling.Initialize();
    const label = new Tr2ExternalParameter();
    label.SetName("Label");
    label.SetDestinationObject(new TriTextureParameter());
    label.SetDestinationAttribute("name");
    label.Initialize();
    assert.ok(!unbound.IsValid(), "no destination");
    assert.ok(scaling.IsValid(), "a float destination");
    assert.ok(label.IsValid(), "a string that is not a path");
    native.externalParameters.Insert(0, unbound);
    native.externalParameters.Append(scaling);
    native.externalParameters.Append(label);

    const ship = TnyShip.fromWrapped(native);
    assert.deepEqual(ship.externalParameters.map(item => [ item.name, item._externalParameters.length ]), [
        [ "AllianceLogoResPath", 2 ],
        [ "CorpLogoResPath", 1 ]
    ]);
    const values = ship.GetValues();
    values.externalParameters[0].resFilePath = "res:/alliance.dds";
    ship.SetValues(values);
    assert.deepEqual(maps.map(map => map.resourcePath), [ "res:/alliance.dds", "res:/c.dds", "res:/alliance.dds" ]);
});

test("saved values reach every native parameter of a name when loaded", () =>
{
    const saved = TnyShip.fromWrapped(bannerShip().native);
    saved.externalParameters[0].resFilePath = "res:/alliance.dds";
    const values = saved.GetValues({ skipGUIDs: true });

    const { native, maps } = bannerShip();
    const ship = TnyShip.fromWrapped(native);
    ship.SetValues(values);
    assert.deepEqual(maps.map(map => map.resourcePath), [ "res:/alliance.dds", "res:/c.dds", "res:/alliance.dds" ]);
});

test("a later edit pushes to every native parameter of that name only", () =>
{
    const { native, maps } = bannerShip();
    const ship = TnyShip.fromWrapped(native);
    const values = ship.GetValues();
    values.externalParameters[1].resFilePath = "res:/corp.dds";
    ship.SetValues(values);
    assert.deepEqual(maps.map(map => map.resourcePath), [ "res:/a.dds", "res:/corp.dds", "res:/a.dds" ]);
    assert.equal(ship.externalParameters[1].resFilePath, "res:/corp.dds");
});

test("discovery again keeps the items and their paths, binding them to the new object's parameters", () =>
{
    const ship = TnyShip.fromWrapped(bannerShip().native);
    const items = [ ...ship.externalParameters ];
    ship.externalParameters[0].resFilePath = "res:/alliance.dds";
    ship.externalParameters[0].OnModified("resFilePath");

    const { native, maps } = bannerShip();
    ship.wrapped = native;
    ship._Discover(null);
    assert.equal(ship.externalParameters.length, 2);
    assert.ok(ship.externalParameters.every((item, i) => item === items[i]), "the same items");
    assert.equal(items[0]._externalParameters.length, 2, "only the new object's alliance banners");
    assert.deepEqual(maps.map(map => map.resourcePath), [ "res:/alliance.dds", "res:/c.dds", "res:/alliance.dds" ]);
});