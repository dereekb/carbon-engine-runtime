import assert from "node:assert/strict";
import test from "node:test";
import { CjsBnkChunkWalker } from "../../../../../src/resource/formats/bnk/core/CjsBnkChunkWalker.js";
import { readHircListing } from "../../../../../src/resource/formats/bnk/core/helpers.js";
import { makeBank, makeWem } from "../../../../support/syntheticAudio.js";

const MEMBERS = [
    { id: 101, bytes: makeWem(0xffff, 37, 1) },
    { id: 202, bytes: makeWem(0x8311, 5, 50) },
    { id: 303, bytes: makeWem(0xffff, 64, 99) }
];

function walk(bytes, pieceSize)
{
    const walker = new CjsBnkChunkWalker();
    const events = [];
    for (let at = 0; at < bytes.byteLength; at += pieceSize)
    {
        events.push(...walker.Push(bytes.subarray(at, Math.min(at + pieceSize, bytes.byteLength))));
    }
    return { walker, events };
}

test("reports the header, media index, each member and HIRC in bank order", () =>
{
    const bank = makeBank({ bankId: 7, languageId: 9, members: MEMBERS, hircIds: [ 0x1111, 0x2222 ] });
    const { walker, events } = walk(bank.bytes, bank.bytes.byteLength);

    assert.deepEqual(events.map(event => event.type === "chunk" ? event.id : event.type),
        [ "header", "mediaIndex", "data", "member", "member", "member", "HIRC" ]);
    assert.deepEqual(events[0], { type: "header", bankVersion: 150, bankId: 7, languageId: 9 });
    assert.deepEqual(events[1].entries, bank.members);
    assert.equal(events[2].dataOffset, bank.dataOffset);
    assert.equal(events[2].indexed, true);
    assert.equal(walker.GetPosition(), bank.bytes.byteLength);
    assert.equal(walker.IsBetweenChunks(), true);

    const hirc = events[6];
    const objects = readHircListing(hirc.bytes, 0, hirc.size, 150);
    assert.deepEqual(objects.map(object => object.id), [ 0x1111, 0x2222 ]);
});

test("cuts each member into a buffer of its own, without the padding, at any piece size", () =>
{
    const bank = makeBank({ bankId: 7, members: MEMBERS });

    for (const pieceSize of [ 1, 3, 7, 16, 64, 4096 ])
    {
        const members = walk(bank.bytes, pieceSize).events.filter(event => event.type === "member");
        assert.deepEqual(members.map(member => member.id), [ 101, 202, 303 ], `piece ${pieceSize}`);
        members.forEach((member, i) =>
        {
            assert.deepEqual(member.bytes, MEMBERS[i].bytes, `piece ${pieceSize} member ${member.id}`);
            assert.equal(member.bytes.byteOffset, 0);
            assert.equal(member.bytes.buffer.byteLength, MEMBERS[i].bytes.byteLength);
        });
    }
});

test("reports each member as soon as its last byte arrives", () =>
{
    const bank = makeBank({ bankId: 7, members: MEMBERS });
    const second = bank.members[1];
    const walker = new CjsBnkChunkWalker();

    const head = walker.Push(bank.bytes.subarray(0, bank.dataOffset + second.offset + second.length - 1));
    assert.deepEqual(head.filter(event => event.type === "member").map(event => event.id), [ 101 ]);

    const next = walker.Push(bank.bytes.subarray(walker.GetPosition(), walker.GetPosition() + 1));
    assert.deepEqual(next.map(event => event.id), [ 202 ]);
});

test("a bank with no media reports no data and no members", () =>
{
    const bank = makeBank({ bankId: 8, hircIds: [ 5 ] });
    const { events } = walk(bank.bytes, 5);

    assert.deepEqual(events.map(event => event.type === "chunk" ? event.id : event.type), [ "header", "HIRC" ]);
});
