/**
 * Depth textures a shader samples with filtering, read without it.
 *
 * D3D samples a depth buffer through any sampler. WebGPU binds one as a float texture only unfiltered, so a filtered
 * read needs the depth copied into an r32float texture first. The sun's cascade atlas is 16384x4096, 256 MB a copy, so
 * its reads load the texels and filter them here, and the backend binds the depth itself.
 */

/** The effect resources this applies to: `Tr2ShadowMap`'s cascade atlas (Tr2ShadowMap.cpp:230). */
const DEPTH_TEXTURES = new Set([ "EveSpaceSceneCascadedShadowMap" ]);

/** Carbon's sampler values (Tr2RenderContextEnum): TF_POINT, TF_LINEAR, TA_CLAMP. */
const POINT = 1, LINEAR = 2, CLAMP = 3;

/** The sample forms written as loads. */
const SAMPLE_OPCODES = new Set([ "sample", "sample_l" ]);

/** The WGSL helpers' names. */
export const DEPTH_SAMPLE = "cjsDepthSample";

/** @see DEPTH_SAMPLE */
export const DEPTH_SAMPLE_LEVEL = "cjsDepthSampleLevel";

/**
 * Whether a sampler is the one the helpers filter as: nearest when magnified, linear when minified, clamped.
 * @param {object|undefined} binding The stage's sampler binding.
 * @returns {boolean} Whether it is.
 */
function IsMinLinearClamp(binding)
{
    if (!binding || !binding.carbon) return false;
    const { isDynamic, comparison, minFilter, magFilter, mipFilter, addressU, addressV } = binding.carbon.sampler;
    return isDynamic === false && comparison === false && minFilter === LINEAR && magFilter === POINT
        && mipFilter === POINT && addressU === CLAMP && addressV === CLAMP;
}

/**
 * The program with the registers of its depth textures in `depthTextures`, where the helpers can write every read.
 * @param {object} program CJS shader IR.
 * @param {object[]} semanticBindings The stage's effect-description bindings.
 * @returns {object} The program, or a copy that names them.
 */
export function withDepthTextureReads(program, semanticBindings)
{
    const registers = semanticBindings
        .filter((binding) => binding.kind === "resource" && DEPTH_TEXTURES.has(binding.metadataName))
        .map((binding) => binding.registerIndex)
        .filter((register) => program.instructions.every((instruction) =>
        {
            if (instruction.isDeclaration) return true;
            const reads = instruction.operands.some((operand) => operand.typeName === "resource" && operand.registerIndex === register);
            if (!reads) return true;
            if (!SAMPLE_OPCODES.has(instruction.opcodeName)) return false;
            const sampler = instruction.operands[3].registerIndex;
            return IsMinLinearClamp(semanticBindings.find((binding) => binding.kind === "sampler" && binding.registerIndex === sampler));
        }));

    return registers.length ? { ...program, depthTextures: registers } : program;
}

/**
 * Whether a texture register is read through the helpers.
 * @param {object} program CJS shader IR.
 * @param {number} registerIndex The texture register.
 * @returns {boolean} Whether it is.
 */
export function IsDepthTextureRead(program, registerIndex)
{
    return program.depthTextures !== undefined && program.depthTextures.includes(registerIndex);
}

/**
 * The helper functions a module uses.
 *
 * The texture has one mip, so its level of detail only says whether it is minified: above 0 it is, and the sampler
 * filters linearly; at or below 0 it takes the nearest texel.
 * @param {Set<string>} used The helper names the module's code has.
 * @returns {string[]} WGSL source lines.
 */
export function DepthTextureReadHelpers(used)
{
    const lines = [
        `fn ${DEPTH_SAMPLE_LEVEL}(depth: texture_2d<f32>, uv: vec2<f32>, level: f32) -> vec4<f32>`,
        "{",
        "    let size = vec2<i32>(textureDimensions(depth));",
        "    let last = size - vec2<i32>(1);",
        "    let texel = uv * vec2<f32>(size);",
        "    if (level <= 0.0) { return textureLoad(depth, clamp(vec2<i32>(floor(texel)), vec2<i32>(0), last), 0); }",
        "    let corner = floor(texel - 0.5);",
        "    let weight = texel - 0.5 - corner;",
        "    let low = clamp(vec2<i32>(corner), vec2<i32>(0), last);",
        "    let high = clamp(vec2<i32>(corner) + vec2<i32>(1), vec2<i32>(0), last);",
        "    let top = mix(textureLoad(depth, low, 0), textureLoad(depth, vec2<i32>(high.x, low.y), 0), weight.x);",
        "    let bottom = mix(textureLoad(depth, vec2<i32>(low.x, high.y), 0), textureLoad(depth, high, 0), weight.x);",
        "    return mix(top, bottom, weight.y);",
        "}",
        ""
    ];

    if (used.has(DEPTH_SAMPLE)) lines.push(
        `fn ${DEPTH_SAMPLE}(depth: texture_2d<f32>, uv: vec2<f32>) -> vec4<f32>`,
        "{",
        "    let size = vec2<f32>(textureDimensions(depth));",
        "    let across = dpdx(uv) * size;",
        "    let down = dpdy(uv) * size;",
        `    return ${DEPTH_SAMPLE_LEVEL}(depth, uv, 0.5 * log2(max(dot(across, across), dot(down, down))));`,
        "}",
        ""
    );

    return lines;
}
