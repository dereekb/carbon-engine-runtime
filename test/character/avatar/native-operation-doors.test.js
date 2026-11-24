import assert from "node:assert/strict";
import test from "node:test";
import { CjsAvatarFactory } from "../../../npm/dist/character/avatar/CjsAvatarFactory.js";
import { Tr2Effect, Tr2Vector4Parameter, TriTextureParameter } from "../../../npm/dist/trinity/index.js";

test("avatar effect setup retains typed lists and attaches new parameters without acquiring resources", t =>
{
    t.mock.method(TriTextureParameter.prototype, "Initialize", () => assert.fail("setup must not initialize textures"));
    t.mock.method(Tr2Effect.prototype, "Initialize", () => assert.fail("setup must not initialize the effect"));
    const effect = new Tr2Effect();
    const texture = new TriTextureParameter();
    texture.name = "Existing";
    effect.resources.Append(texture);
    const parameter = new Tr2Vector4Parameter();
    parameter.name = "Tint";
    effect.parameters.Append(parameter);
    const resources = effect.resources, parameters = effect.parameters;
    const setup = {
        textures: { Existing: "res:/test/existing.dds", Added: "res:/test/added.dds" },
        parameters: { Tint: [1, 2, 3, 4], Added: [5, 6, 7, 8] }
    };
    CjsAvatarFactory.setupEffect(effect, setup);
    assert.equal(effect.resources, resources);
    assert.equal(effect.parameters, parameters);
    assert.equal(effect.resources[0], texture);
    assert.equal(effect.parameters[0], parameter);
    assert.equal(texture.resourcePath, setup.textures.Existing);
    assert.equal(effect.resources[1].resourcePath, setup.textures.Added);
    assert.ok(effect.resources[1]._materials.includes(effect), "native insertion attaches the material");
    assert.deepEqual(Array.from(parameter.value), setup.parameters.Tint);
    assert.deepEqual(Array.from(effect.parameters[1].value), setup.parameters.Added);
    CjsAvatarFactory.setupEffect(effect, setup);
    assert.equal(effect.resources.length, 2);
    assert.equal(effect.parameters.length, 2);
    assert.equal(effect.resources[1]._materials.filter(value => value === effect).length, 1);
    assert.equal(effect.insideStartUpdate, false);
});
