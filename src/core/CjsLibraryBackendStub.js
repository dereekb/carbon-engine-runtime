import { Backend } from "../global/blueexposure/meta.js";
import { CjsBrowserBackend } from "./platform/CjsBrowserBackend.js";
import { Tr2RenderContextALStub } from "../trinityal/stub/Tr2RenderContextALStub/Tr2RenderContextALStub.js";

/**
 * Composes Carbon's real data-bearing stub as a device-facing library backend.
 * Modelled on: Tr2RenderContextAL::CreateDevice and SetPresentParameters
 * (trinity/trinityal/stub/Tr2RenderContextStub.cpp:230-261).
 */
export class CjsLibraryBackendStub
{
    static className = "CjsLibraryBackendStub";

    /**
     * Creates the stub AL and its sized back buffer without touching graphics APIs.
     * @adapted The browser library can own a stub with an optional sizing canvas.
     * @param {object} options Selected acquisition inputs.
     * @param {object|null} options.canvas Optional sizing canvas.
     * @returns {CjsBrowserBackend} The real stub backend.
     */
    static create({ canvas })
    {
        const backend = new CjsBrowserBackend();
        backend.name = Backend.GPU_FREE;
        backend.canvas = canvas;
        try
        {
            backend.al = new Tr2RenderContextALStub();
            return CjsBrowserBackend._createRaster(backend);
        }
        catch (error)
        {
            backend.Destroy();
            throw error;
        }
    }
}
