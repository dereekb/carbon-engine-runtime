// Source: trinity/trinity/Tr2DxtCompressor.h:73-89; cpp:832-1066.
import { meta } from "#schema";
import { Tr2DxtCompressionFormat, Tr2DxtCompressionSquishQuality, COMPRESS_SQUISH_QUALITY_DEFAULT } from "#consts/trinity";
import { GetBlockByteSize } from "#consts/render-context";
import { compressSurface, compressSurfaceAsync, compressionPixelFormat } from "#resource/codecs/bcn";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../global/statistics/trinityTelemetryCategory.js";

/**
 * Exposes Carbon's free compression functions and enums as a JavaScript namespace.
 * The methods delegate compression to the shared BC codec.
 */
export class Tr2DxtCompressor
{
    /** Original header enum, shared with the DDS implementation. */
    static Tr2DxtCompressionFormat = Tr2DxtCompressionFormat;
    /** Original header enum, shared with the DDS implementation. */
    static Tr2DxtCompressionSquishQuality = Tr2DxtCompressionSquishQuality;
    /** Original default quality sentinel. */
    static COMPRESS_SQUISH_QUALITY_DEFAULT = COMPRESS_SQUISH_QUALITY_DEFAULT;

    /**
     * Carbon surface call. JavaScript cannot observe a changing volatile bool
     * during synchronous execution; pre-cancellation is honored and the async
     * call uses worker termination. Private output prevents partial publication.
     * Carbon's realtime encoder is id Software LGPL code; all native RT modes
     * therefore call the MIT libsquish port, with the required channel transforms.
     *
     * @adapted
     */
    static Tr2DxtCompressSurface(format, input, width, height, output, outputPitch, cancel = false, quality = 2)
    {
        const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2DxtCompressSurface");
        try
        {
            if (cancel) return false;
            try
            {
                const temporary = new Uint8Array(output.length); // alloc: transactional output, never published on failure
                compressSurface(input, width, height, format, temporary, { outputPitch, quality });
                copySurface(temporary, output, width, height, format, outputPitch);
                return true;
            }
            catch
            {
                return false;
            }
        }
        finally
        {
            TelemetryZone.end(zone);
        }
    }

    /**
     * Browser worker adaptation of cpp:1009-1066, returning Promise<boolean>.
     * Pre-execution cancellation returns false. Carbon can return an uninitialized result if cancellation
     * removes the job before it runs (cpp:1033-1066). Failure leaves the output unchanged.
     * Carbon's id Software LGPL realtime encoder is replaced by MIT libsquish.
     * Worker construction options are the existing resource-loader injection.
     *
     * @adapted
     */
    static async Tr2DxtCompressSurfaceAsync(format, input, width, height, output, outputPitch, control, quality = -1, options = {})
    {
        if (control._abortController) throw new Error("Compression control already owns an active task");
        let succeeded = false;
        try
        {
            if (control.IsCanceling()) return false;
            control._isDone = false;
            control._abortController = new AbortController();
            const result = await compressSurfaceAsync(input, width, height, format,
                { ...options, outputPitch, quality, signal: control._abortController.signal });
            if (control.IsCanceling()) return false;
            copySurface(result.data, output, width, height, format, outputPitch);
            succeeded = true;
        }
        catch
        {
            succeeded = false;
        }
        finally
        {
            control._abortController = null;
            control.Done();
        }
        return succeeded;
    }
}

/** Copy only encoded rows, leaving caller pitch padding unchanged. */
function copySurface(source, destination, width, height, format, pitch)
{
    const rowBytes = Math.ceil(width / 4) * GetBlockByteSize(compressionPixelFormat(format));
    const rows = Math.ceil(height / 4), end = (rows - 1) * pitch + rowBytes;
    if (!Number.isSafeInteger(pitch) || pitch < rowBytes || end > source.length || end > destination.length)
        throw new RangeError("Compressed output exceeds its destination");
    for (let row = 0; row < rows; row++) destination.set(source.subarray(row * pitch, row * pitch + rowBytes), row * pitch);
}

meta.define("Tr2DxtCompressor")(Tr2DxtCompressor);

/** Carbon free-function entry point, forwarded to Tr2DxtCompressor. */
export const Tr2DxtCompressSurface = Tr2DxtCompressor.Tr2DxtCompressSurface;
/** Original Carbon asynchronous free-function door. */
export const Tr2DxtCompressSurfaceAsync = Tr2DxtCompressor.Tr2DxtCompressSurfaceAsync;

export { Tr2DxtCompressionFormat, Tr2DxtCompressionSquishQuality, COMPRESS_SQUISH_QUALITY_DEFAULT } from "#consts/trinity";
