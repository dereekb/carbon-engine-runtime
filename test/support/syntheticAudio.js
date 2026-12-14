// Synthetic Wwise data for tests: banks, .wem files and a SoundbanksInfo document, built byte by byte so no shipped
// content is needed. Layouts follow what CjsBnkFormat and CjsWemFormat read.

const encoder = new TextEncoder();

/**
 * A minimal RIFF/WAVE `.wem`: a `fmt ` chunk with the given format tag, then a `data` chunk of `dataLength` bytes
 * filled from `seed`.
 *
 * @param {number} formatTag The fmt format tag (0xFFFF Wwise Vorbis, 0x8311 PTADPCM, 0x0001 PCM).
 * @param {number} [dataLength=32] Bytes in the data chunk.
 * @param {number} [seed=1] First byte value of the data.
 * @returns {Uint8Array} The file.
 */
export function makeWem(formatTag, dataLength = 32, seed = 1)
{
    const fmt = new Uint8Array(16);
    const view = new DataView(fmt.buffer);
    view.setUint16(0, formatTag, true);
    view.setUint16(2, 1, true);
    view.setUint32(4, 48000, true);
    view.setUint32(8, 96000, true);
    view.setUint16(12, 2, true);
    view.setUint16(14, 16, true);

    const data = new Uint8Array(dataLength);
    for (let i = 0; i < dataLength; i++) data[i] = (seed + i) & 0xff;

    const body = concat([ encoder.encode("WAVE"), chunk("fmt ", fmt), chunk("data", data) ]);
    return chunk("RIFF", body);
}

/**
 * A soundbank: BKHD, then DIDX and DATA when there are members (each member 16-byte aligned, padding between),
 * then HIRC holding one sound object per id in `hircIds` (type 2, id only) and then each of `hircObjects`.
 *
 * @param {object} options Bank contents.
 * @param {number} options.bankId The bank id.
 * @param {number} [options.languageId=0] The language id.
 * @param {Array<{id: number, bytes: Uint8Array}>} [options.members=[]] Embedded media, in DATA order.
 * @param {number[]} [options.hircIds=[]] HIRC sound object ids.
 * @param {Array<{type: number, id: number, body: Uint8Array}>} [options.hircObjects=[]] HIRC objects: type, id and
 *   the body after the id.
 * @returns {{bytes: Uint8Array, dataOffset: number, members: Array<{id: number, offset: number, length: number}>}}
 *   The bank, DATA's body offset, and each member's offset within DATA.
 */
export function makeBank({ bankId, languageId = 0, members = [], hircIds = [], hircObjects = [] })
{
    const bkhd = new Uint8Array(16);
    const header = new DataView(bkhd.buffer);
    header.setUint32(0, 150, true);
    header.setUint32(4, bankId, true);
    header.setUint32(8, languageId, true);

    const parts = [ chunk("BKHD", bkhd) ];
    const layout = [];
    let dataOffset = 0;

    if (members.length)
    {
        const dataParts = [];
        let at = 0;
        for (const member of members)
        {
            const padded = Math.ceil(at / 16) * 16;
            if (padded > at) dataParts.push(new Uint8Array(padded - at).fill(0xee));
            layout.push({ id: member.id, offset: padded, length: member.bytes.byteLength });
            dataParts.push(member.bytes);
            at = padded + member.bytes.byteLength;
        }

        const didx = new Uint8Array(layout.length * 12);
        const index = new DataView(didx.buffer);
        layout.forEach((entry, i) =>
        {
            index.setUint32(i * 12, entry.id, true);
            index.setUint32(i * 12 + 4, entry.offset, true);
            index.setUint32(i * 12 + 8, entry.length, true);
        });

        parts.push(chunk("DIDX", didx));
        dataOffset = parts.reduce((sum, part) => sum + part.byteLength, 0) + 8;
        parts.push(chunk("DATA", concat(dataParts)));
    }

    const all = [ ...hircIds.map(id => ({ type: 2, id, body: new Uint8Array(0) })), ...hircObjects ];
    const count = new Uint8Array(4);
    new DataView(count.buffer).setUint32(0, all.length, true);
    const objects = all.map(object =>
    {
        const out = new Uint8Array(9 + object.body.byteLength);
        const view = new DataView(out.buffer);
        out[0] = object.type;
        view.setUint32(1, 4 + object.body.byteLength, true);
        view.setUint32(5, object.id, true);
        out.set(object.body, 9);
        return out;
    });
    parts.push(chunk("HIRC", concat([ count, ...objects ])));

    return { bytes: concat(parts), dataOffset, members: layout };
}

/**
 * An event object's body: the action count (one byte, as Wwise writes counts below 128) and the action ids.
 *
 * @param {number[]} actionIds The actions.
 * @returns {Uint8Array} The body.
 */
export function makeEventBody(actionIds)
{
    const body = new Uint8Array(1 + actionIds.length * 4);
    body[0] = actionIds.length;
    actionIds.forEach((id, i) => new DataView(body.buffer).setUint32(1 + i * 4, id, true));
    return body;
}

/**
 * A SoundbanksInfo document in Wwise's JSON shape.
 *
 * @param {Array<object>} banks Entries of `SoundBanks`: `{ Id, Language, ShortName, Path, Hash, Media, Events }`.
 * @returns {Uint8Array} The JSON bytes.
 */
export function makeSoundbanksInfo(banks)
{
    return encoder.encode(JSON.stringify({ SoundBanksInfo: { SchemaVersion: "16", SoundBankVersion: "150", SoundBanks: banks } }));
}

/** One chunk: four-character id, little-endian u32 size, body. */
function chunk(id, body)
{
    const out = new Uint8Array(8 + body.byteLength);
    out.set(encoder.encode(id), 0);
    new DataView(out.buffer).setUint32(4, body.byteLength, true);
    out.set(body, 8);
    return out;
}

/** The arrays joined end to end. */
export function concat(arrays)
{
    const out = new Uint8Array(arrays.reduce((sum, array) => sum + array.byteLength, 0));
    let at = 0;
    for (const array of arrays)
    {
        out.set(array, at);
        at += array.byteLength;
    }
    return out;
}
