import test from "node:test";
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../src/resource/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { readBackendBlock } from "../../src/resource/format/index.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";

test("the serialized WebGPU layout preserves the V5 dynamic shadow mask's integer sample type", () =>
{
    const platform = Platform.PLATFORM_WEBGPU;
    const defines = [ new Macro("PLATFORM", GetPlatformIdString(platform)), new Macro("SHADERMODEL", "5") ];
    const results = [];
    const compilers = new Map([[platform, session =>
    {
        const compiler = new CjsFxEffectCompilerWebGPU(session);
        return {
            Create: () => compiler.Create(),
            CompileEffect(source, macros, result)
            {
                const ok = compiler.CompileEffect(source, macros, result);
                results.push(result);
                return ok;
            }
        };
    }]]);
    const { bytes, messages } = CompileEffectFile("/custom/interior/skinnedavatarbrdfsinglepassskin_double.fx",
        { read: readLibraryFile, compilers, defines });
    assert.ok(bytes, messages.join("\n"));
    const pass = results[0].techniques.find(t => t.name === "Main").passes[0];
    const bindings = readBackendBlock(pass.backendBlock).bindGroups[0].bindings;
    const mask = bindings.find(entry => entry.generatedSymbol === "EveSpaceSceneDynamicShadowMap");
    assert.equal(mask.type, "texture_2d<u32>");
    assert.equal(mask.texture.sampleType, "uint");
    assert.ok(bindings.some(entry => entry.type === "texture_2d<f32>" && entry.texture.sampleType === "float"));
});
