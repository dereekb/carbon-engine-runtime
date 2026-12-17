import assert from "node:assert/strict";
import test from "node:test";
import { GLSL_BACKEND_STAGE, GLSL_BACKEND_BINDING_KIND, GLSL_BACKEND_CONSTANT_BUFFER_STYLE, GLSL_BACKEND_BUFFER_TEXTURE_FORMAT, GLSL_LOCAL_LIGHT_ROLE, EMITTER_LIGHT_SEMANTIC } from "../../../../../npm/dist/resource/format/carbonEffect/glslBackendBlock.js";

test("GLSL_BACKEND_STAGE preserves every original ordinal wire value", () =>
{
    const values = GLSL_BACKEND_STAGE;
    const originalNames = ["vertex","pixel","compute"];
    assert.equal(Object.keys(values).length, originalNames.length);
    for (const [index, name] of originalNames.entries())
    {
        assert.equal(values[name], index, name);
        assert.equal(Object.keys(values)[index], name);
    }
});

test("GLSL_BACKEND_BINDING_KIND preserves every original ordinal wire value", () =>
{
    const values = GLSL_BACKEND_BINDING_KIND;
    const originalNames = ["constantBuffer","resource","bufferTexture","structuredTexture","structuredUbo","uavTexture","dispatchUniform"];
    assert.equal(Object.keys(values).length, originalNames.length);
    for (const [index, name] of originalNames.entries())
    {
        assert.equal(values[name], index, name);
        assert.equal(Object.keys(values)[index], name);
    }
});

test("GLSL_BACKEND_CONSTANT_BUFFER_STYLE preserves every original ordinal wire value", () =>
{
    const values = GLSL_BACKEND_CONSTANT_BUFFER_STYLE;
    const originalNames = ["array","std140"];
    assert.equal(Object.keys(values).length, originalNames.length);
    for (const [index, name] of originalNames.entries())
    {
        assert.equal(values[name], index, name);
        assert.equal(Object.keys(values)[index], name);
    }
});

test("GLSL_BACKEND_BUFFER_TEXTURE_FORMAT preserves every original ordinal wire value", () =>
{
    const values = GLSL_BACKEND_BUFFER_TEXTURE_FORMAT;
    const originalNames = ["RGBA32F","R32F","R32UI"];
    assert.equal(Object.keys(values).length, originalNames.length);
    for (const [index, name] of originalNames.entries())
    {
        assert.equal(values[name], index, name);
        assert.equal(Object.keys(values)[index], name);
    }
});

test("GLSL_LOCAL_LIGHT_ROLE preserves every original ordinal wire value", () =>
{
    const values = GLSL_LOCAL_LIGHT_ROLE;
    const originalNames = ["packed-texture","constant-buffer"];
    assert.equal(Object.keys(values).length, originalNames.length);
    for (const [index, name] of originalNames.entries())
    {
        assert.equal(values[name], index, name);
        assert.equal(Object.keys(values)[index], name);
    }
});

test("EMITTER_LIGHT_SEMANTIC preserves every original ordinal wire value", () =>
{
    const values = EMITTER_LIGHT_SEMANTIC;
    const originalNames = ["packedLocalLights","localLights"];
    assert.equal(Object.keys(values).length, originalNames.length);
    for (const [index, name] of originalNames.entries())
    {
        assert.equal(values[name], index, name);
        assert.equal(Object.keys(values)[index], name);
    }
});
