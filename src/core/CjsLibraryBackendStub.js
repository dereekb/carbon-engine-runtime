import { Backend } from "../global/blueexposure/meta.js";
import { Failed } from "../trinityal/ALResult.js";
import { Tr2RenderContextALStub } from "../trinityal/stub/Tr2RenderContextALStub/Tr2RenderContextALStub.js";

/**
 * Realizes Carbon's real data-bearing stub as the library's backend, without touching graphics APIs.
 * Modelled on: Tr2RenderContextAL::CreateDevice (trinity/trinityal/stub/Tr2RenderContextStub.cpp:230-261)
 * and SetPresentParameters, in the same lines.
 */
export class CjsLibraryBackendStub
{
    /**
     * Creates the stub AL and its sized back buffer.
     * @adapted The browser library can own a stub with an optional sizing canvas.
     * @param {import("./CjsLibraryBackend.js").CjsLibraryBackend} backend The library's backend, which receives the AL.
     * @param {object} options Selected acquisition inputs.
     * @param {object|null} options.canvas Optional sizing canvas.
     * @returns {object} Realization evidence: none for the stub.
     */
    static create(backend, { canvas })
    {
        backend.name = Backend.GPU_FREE;
        backend.al = new Tr2RenderContextALStub();
        const mode = canvas === null ? { width: 1, height: 1 } : { width: canvas.width, height: canvas.height };
        if (Failed(backend.al.CreateDevice({ mode })))
            throw new Error(`${Backend.GPU_FREE} device creation failed`);
        return {};
    }

    /**
     * The `effects` configuration the stub draws: only the shader model `/effect/` paths resolve to, in
     * Carbon's stub build's tree; nothing is translated for it.
     * @param {object} _entry The selected candidate.
     * @param {string} shaderModel The shader model `/effect/` paths resolve to.
     * @returns {object} The configuration's `effects` section.
     */
    /**
     * The compressed formats texture loads may produce on the stub: none, as it draws nothing.
     * @param {object} _evidence Unused: the stub has no probe.
     * @param {Iterable<string>} _enabledFeatures Unused: the stub has no device features.
     * @returns {{texture2D: string[], texture3D: string[], unaligned: boolean}} No compressed formats.
     */
    static getCompressedFormats(_evidence, _enabledFeatures)
    {
        return { texture2D: [], texture3D: [], unaligned: false };
    }

    static getEffectConfiguration(_entry, shaderModel)
    {
        return { shaderModel };
    }
}
