// Source: trinity/shadercompiler/EffectData.h:758-785

import { StageData } from "./StageData.js";

/**
 * A ray-tracing library of a technique: Carbon's `Library`. As with
 * `StageInput`, `shaderData` holds the program and the writer derives
 * Carbon's `shaderSize` and `shaderDataStr`.
 */
export class Library
{
    /** Stable name independent of minification; no registry is required. */
    static className = "Library";

    /** payloadSize (uint32_t) */
    payloadSize = 0;

    /** @type {string|Uint8Array|null} */
    shaderData = null;

    /** @type {import("./ShaderExport.js").ShaderExport[]} */
    exports = [];

    /** hitGroupName (StringReference) */
    hitGroupName = "";

    /** globalInputs (StageData) */
    globalInputs = new StageData();

    /** localInputs (StageData) */
    localInputs = new StageData();

    /** source (std::string): not persisted, for testing and debugging only */
    source = "";
}
