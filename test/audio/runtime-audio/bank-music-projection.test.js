import assert from "node:assert/strict";
import test from "node:test";
import { CjsBnkFormat } from "../../../npm/dist/resource/formats/bnk/index.js";
import { createBankMusicProjection } from "../../../npm/dist/audio/internal/bankMusicProjection.js";
import { createBankBusProjection } from "../../../npm/dist/audio/internal/bankBusProjection.js";

function writer()
{
    const bytes = [];
    const scratch = new DataView(new ArrayBuffer(8));
    return {
        u8(value) { bytes.push(value & 0xff); return this; },
        u16(value) { bytes.push(value & 0xff, (value >> 8) & 0xff); return this; },
        u32(value) { bytes.push(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff); return this; },
        s32(value) { return this.u32(value >>> 0); },
        f32(value) { scratch.setFloat32(0, value, true); for (let i = 0; i < 4; i++) bytes.push(scratch.getUint8(i)); return this; },
        f64(value) { scratch.setFloat64(0, value, true); for (let i = 0; i < 8; i++) bytes.push(scratch.getUint8(i)); return this; },
        fill(count) { for (let i = 0; i < count; i++) bytes.push(0xaa); return this; },
        variable(value) {
            const groups = [ value & 0x7f ];
            let remaining = Math.floor(value / 128);
            while (remaining)
            {
                groups.unshift((remaining & 0x7f) | 0x80);
                remaining = Math.floor(remaining / 128);
            }
            bytes.push(...groups);
            return this;
        },
        append(value) { bytes.push(...value); return this; },
        stringZ(text) { for (const char of text) bytes.push(char.charCodeAt(0)); bytes.push(0); return this; },
        bytes() { return new Uint8Array(bytes); }
    };
}

function writeNodeBase({ overrideBusId = 0, directParentId = 0 } = {})
{
    return writer()
        .u8(0).u8(0) // effects
        .u8(0).u8(0) // metadata
        .u32(overrideBusId)
        .u32(directParentId)
        .u8(0) // priority
        .u8(0).u8(0) // properties and ranges
        .u8(0) // positioning
        .u8(0).u32(0) // aux
        .u8(0).u8(0).u16(0).u8(0).u8(0) // advanced
        .variable(0).variable(0) // state chunk
        .u16(0) // RTPCs
        .bytes();
}

function writeNodeTail(w, children)
{
    w.u32(children.length);
    for (const child of children) w.u32(child);
    w.f64(1000).f64(0).f32(120).u8(4).u8(4); // AkMeterInfo: grid/offset/tempo/4/4
    w.u8(1);   // meter override flag
    w.u32(0);  // stingers
}


function busPayload({
    parentId = 0,
    outputDeviceId = 0,
    properties = [],
    auxIds = [],
    reflectionsAuxBusId = 0,
    policyFlags = 0,
    maxInstances = 0,
    channelConfig = 0,
    hdrFlags = 0,
    recoveryTime = 0,
    maxDuckVolume = 0,
    ducks = [],
    bypassAll = false,
    effects = [],
    metadata = [],
    rtpcs = [],
    stateProperties = [],
    stateGroups = [],
} = {})
{
    const bytes = [];
    const scratch = new DataView(new ArrayBuffer(4));
    const u8 = value => bytes.push(value & 0xff);
    const u16 = value => bytes.push(value & 0xff, (value >>> 8) & 0xff);
    const u32 = (value) =>
    {
        bytes.push(
            value & 0xff,
            (value >>> 8) & 0xff,
            (value >>> 16) & 0xff,
            (value >>> 24) & 0xff,
        );
    };
    const f32 = (value) =>
    {
        scratch.setFloat32(0, value, true);
        for (let index = 0; index < 4; index++)
        {
            bytes.push(scratch.getUint8(index));
        }
    };
    const variable = (value) =>
    {
        const groups = [ value & 0x7f ];
        let remaining = Math.floor(value / 128);

        while (remaining)
        {
            groups.unshift((remaining & 0x7f) | 0x80);
            remaining = Math.floor(remaining / 128);
        }
        bytes.push(...groups);
    };

    u32(parentId);
    if (parentId === 0) u32(outputDeviceId);
    bytes.push(properties.length, ...properties.map(property => property.id));
    for (const property of properties) f32(property.value);

    u8(0); // positioning flags
    u8(auxIds.length ? 0x08 : 0);
    for (const auxId of auxIds) u32(auxId);
    u32(reflectionsAuxBusId);
    u8(policyFlags);
    u16(maxInstances);
    u32(channelConfig);
    u8(hdrFlags);
    u32(recoveryTime);
    f32(maxDuckVolume);
    u32(ducks.length);
    for (const duck of ducks)
    {
        u32(duck.busId);
        f32(duck.volume);
        u32(duck.fadeOutTime);
        u32(duck.fadeInTime);
        u8(duck.curve);
        u8(duck.targetPropertyId);
    }
    u8(effects.length);
    if (effects.length) u8(bypassAll ? 1 : 0);
    for (const effect of effects)
    {
        u8(effect.index);
        u32(effect.fxId);
        u8(effect.flags);
    }
    u8(metadata.length);
    for (const item of metadata)
    {
        u8(item.index);
        u32(item.fxId);
        u8(item.shareSet ? 1 : 0);
    }
    u16(rtpcs.length);
    for (const rtpc of rtpcs)
    {
        u32(rtpc.controlId);
        u8(rtpc.controlType);
        u8(rtpc.accumulation);
        variable(rtpc.parameterId);
        u32(rtpc.curveId);
        u8(rtpc.scaling);
        u16(rtpc.points.length);
        for (const point of rtpc.points)
        {
            f32(point.from);
            f32(point.to);
            u32(point.interpolation);
        }
    }
    variable(stateProperties.length);
    for (const property of stateProperties)
    {
        variable(property.propertyId);
        u8(property.accumulation);
        u8(property.inDb ? 1 : 0);
    }
    variable(stateGroups.length);
    for (const group of stateGroups)
    {
        u32(group.groupId);
        u8(group.syncType);
        variable(group.states.length);
        for (const state of group.states)
        {
            u32(state.stateId);
            u16(state.values.length);
            for (const value of state.values) u16(value.propertyId);
            for (const value of state.values) f32(value.value);
        }
    }
    return Uint8Array.from(bytes);
}

function fixture({ flags = 0, automation = 0 } = {})
{
    const s = writer().u8(0).append(writeNodeBase({ overrideBusId: 500 }));
    writeNodeTail(s, [20]); s.f64(3000).u32(2).u32(1).f64(200).stringZ("entry").u32(2).f64(2800).stringZ("exit");
    const segment = { id: 10, type: "music-segment", ...CjsBnkFormat.wwise.parseMusicSegment(s.bytes(), new Set([20])) };
    const t = writer().u8(flags).u32(1).u32(0x00040001).u8(1).u32(200).u32(8).u8(0)
        .u32(1).u32(0).u32(200).u32(0).f64(100).f64(50).f64(-10).f64(2000).u32(1).u32(automation);
    for (let i = 0; i < automation; i++) t.u32(0).u32(1).u32(0);
    t.append(writeNodeBase({ directParentId: 10 })).u8(0).s32(0);
    const track = { id: 20, type: "music-track", ...CjsBnkFormat.wwise.parseMusicTrack(t.bytes()) };
    return { segment, track, tracks: new Map([[20, track]]) };
}

test("bank music projection preserves parsed clip, marker and meter data without NodeBase views", () =>
{
    const {segment, track, tracks} = fixture();
    const before = structuredClone({segment, track});
    const p = createBankMusicProjection("music", segment, tracks);
    assert.deepEqual(p.graph.eventTargets, {music: [10]});
    assert.deepEqual([...p.mediaIDs], [200]);
    assert.deepEqual(p.trackRoutes, [["20", "500"]]);
    assert.deepEqual(p.graph.nodes[20].clips, track.clips);
    assert.deepEqual(p.graph.nodes[10].markers, segment.markers);
    assert.deepEqual(p.graph.nodes[10].meter, segment.meter);
    assert.equal(p.graph.nodes[20].nodeBase, undefined);
    assert.equal(p.graph.nodes[10].nodeBase, undefined);
    assert.deepEqual({segment, track}, before);
});

test("bank music projection refuses automation, track flags and unsupported track modes", () =>
{
    for (const options of [{automation:1},{flags:2}])
    {
        const {segment, tracks} = fixture(options);
        assert.throws(() => createBankMusicProjection("music", segment, tracks), /Unsupported loaded bank music track/);
    }
    const {segment, track, tracks} = fixture(); track.trackType=1;
    assert.throws(() => createBankMusicProjection("music", segment, tracks), /Unsupported loaded bank music track/);
});

test("bank music projection refuses missing references, processing and event clips before returning a graph", () =>
{
    const a=fixture(); a.tracks.clear();
    assert.throws(() => createBankMusicProjection("music",a.segment,a.tracks), /Unsupported loaded bank music track/);
    const b=fixture(); b.track.nodeBase.rtpcs.push({});
    assert.throws(() => createBankMusicProjection("music",b.segment,b.tracks), /NodeBase/);
    const c=fixture(); c.track.clips[0].eventId=77;
    assert.throws(() => createBankMusicProjection("music",c.segment,c.tracks), /music clip/);
    const d=fixture(); d.track.clips[0].sourceId=99;
    assert.throws(() => createBankMusicProjection("music",d.segment,d.tracks), /music clip/);
    const e=fixture(); e.segment.stingers.push({});
    assert.throws(() => createBankMusicProjection("music",e.segment,e.tracks), /music segment/);
});

test("bank music projection permits an empty timing Segment and resolves explicit Track bus overrides", () =>
{
    const a=fixture(); a.segment.children=[];
    const empty=createBankMusicProjection("empty",a.segment,new Map());
    assert.deepEqual([...empty.mediaIDs],[]); assert.deepEqual(empty.trackRoutes,[]);
    const b=fixture(); b.track.nodeBase.overrideBusId=600;
    assert.deepEqual(createBankMusicProjection("override",b.segment,b.tracks).trackRoutes,[["20","600"]]);
});

test("bank bus projection records music routes separately while preserving existing SFX routes", () =>
{
    const bus={id:500,type:"audio-bus",...CjsBnkFormat.wwise.parseBusNode(busPayload())};
    const p=createBankBusProjection(new Map([[500,bus]]),{rtpcParameters:[],stateGroups:[]},[["30","500"]],[["20","500"]]);
    assert.deepEqual(p.graph.sfxRoutes,{"30":0});
    assert.deepEqual(p.graph.musicRoutes,{"20":0});
    assert.equal(p.graph.routes.length,1);
});
