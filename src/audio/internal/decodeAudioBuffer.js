/**
 * Decodes selected encoded audio using the existing format readers and a borrowed WebAudio context.
 * @adapted WebAudio realizes WEM/Ogg/PCM bytes; acquisition and retention belong to the caller/resource.
 * @param {AudioContext} context Borrowed, enabled context.
 * @param {Uint8Array} bytes Selected encoded bytes.
 * @param {string} type Detected media format.
 * @returns {Promise<AudioBuffer>} Decoded buffer.
 */
export async function decodeAudioBuffer(context, bytes, type)
{
    if (type === "wem")
    {
        const { CjsWemFormat } = await import(
            "#resource/formats/wem"
        );
        const metadata = CjsWemFormat.inspect(bytes);

        if (metadata.codec === "wwise-vorbis")
        {
            const ogg = CjsWemFormat.toOgg(bytes);

            return DecodeAudioData(context, ogg.bytes);
        }
        if (CjsWemFormat.canDecodePcm(metadata.codec))
        {
            return CreatePcmAudioBuffer(
                context,
                CjsWemFormat.toPcm(bytes),
            );
        }
        // PTADPCM without a registered decoder: fail this media here, so
        // the voice resolves to no buffer, rather than handing raw Wwise
        // bytes to the browser decoder.
        if (metadata.codec === "wwise-ptadpcm")
        {
            const error = new Error("Audio media uses PTADPCM and no PTADPCM decoder is registered");
            error.code = "CJS_FORMAT_OUTPUT_NOT_SUPPORTED";
            throw error;
        }
    }

    return DecodeAudioData(context, bytes);
}

/**
 * Copies decoded PCM channels into the supplied context's buffer.
 * @param {AudioContext} context Borrowed context.
 * @param {object} payload Existing PCM reader result.
 * @returns {AudioBuffer} Decoded buffer.
 */
export function CreatePcmAudioBuffer(context, payload)
{
    if (!context)
    {
        throw new TypeError("An enabled AudioContext is required for decoded WEM PCM");
    }

    const channelData = payload.channelData;
    const channels = Number(payload.channels ?? channelData.length);
    const sampleRate = Number(payload.sampleRate);
    const sampleCount = Number(
        payload.sampleCount ?? channelData[0]?.length ?? 0,
    );
    const buffer = context.createBuffer(channels, sampleCount, sampleRate);

    for (let channel = 0; channel < channels; channel++)
    {
        if (typeof buffer.copyToChannel === "function")
        {
            buffer.copyToChannel(channelData[channel], channel);
        }
        else
        {
            buffer.getChannelData(channel).set(channelData[channel]);
        }
    }

    return buffer;
}


function DecodeAudioData(context, bytes)
{
    if (!context)
    {
        return Promise.reject(new TypeError(
            "An enabled AudioContext is required for encoded media",
        ));
    }

    const input = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
    );

    return new Promise((resolve, reject) =>
    {
        let result;

        try
        {
            result = context.decodeAudioData(input, resolve, reject);
        }
        catch (error)
        {
            reject(error);
            return;
        }

        if (result && typeof result.then === "function")
        {
            result.then(resolve, reject);
        }
    });
}
