import test from "node:test";
import assert from "node:assert/strict";
import {blue,BluePaths,BlueResMan,CjsBlueResFileSystemFetch} from "../../../npm/dist/blue/index.js";
import {CjsAudioSystem,AudSettings,AudEmitter} from "../../../npm/dist/audio/index.js";
import {AudioBufferRes} from "../../../npm/dist/audio/resources/index.js";
import {CjsBnkFormat} from "../../../npm/dist/resource/formats/bnk/CjsBnkFormat.js";
import {FakeDynamicsCompressor,FakeAnalyser} from "../../support/webAudioNodes.js";
import {MusicEngineWith} from "../../support/audioStub.js";
import "../../support/frameLoop.js";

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

function FakeParam(value)
{
  const param = {
    value,
    cancelScheduledValues() {},
    setValueAtTime(next) { param.value = next; },
  };
  return param;
}

function FakeContext()
{
  const context = {
    currentTime: 0,
    sampleRate: 48000,
    destination: { name: "destination" },
    gains: [],
    filters: [],
    sources: [],
    createGain()
    {
      const node = {
        gain: {
          value: 1,
          cancelScheduledValues() {},
          ramps: [],
          sets: [],
          curves: [],
          setValueAtTime(v, t)
          {
            node.gain.value = v;
            node.gain.sets.push([ v, t ]);
          },
          linearRampToValueAtTime(v, t)
          {
            node.gain.ramps.push([ v, t ]);
          },
          setValueCurveAtTime(values, start, duration)
          {
            node.gain.curves.push([
              Array.from(values),
              start,
              duration,
            ]);
          }
        },
        connectedTo: null,
        disconnected: false,
        connect(target) { node.connectedTo = target; },
        disconnect() { node.disconnected = true; }
      };
      context.gains.push(node);
      return node;
    },
    createBiquadFilter()
    {
      const node = {
        type: "",
        frequency: FakeParam(0),
        Q: FakeParam(1),
        gain: FakeParam(0),
        connectedTo: null,
        disconnected: false,
        connect(target) { node.connectedTo = target; },
        disconnect() { node.disconnected = true; },
      };
      context.filters.push(node);
      return node;
    },
    createBufferSource()
    {
      const source = {
        buffer: null, onended: null, connectedTo: null,
        startedAt: null, startOffset: null, startDuration: null, stoppedAt: null,
        disconnected: false,
        connect(target) { source.connectedTo = target; },
        disconnect() { source.disconnected = true; },
        start(when, offset, duration) { source.startedAt = when; source.startOffset = offset; source.startDuration = duration; },
        stop(when) { source.stoppedAt = when; }
      };
      context.sources.push(source);
      return source;
    }
  };
  return context;
}


const text=s=>Array.from(new TextEncoder().encode(s));
const u32=n=>[n&255,n>>>8&255,n>>>16&255,n>>>24&255];
const chunk=(tag,b)=>[...text(tag),...u32(b.length),...b];
const entry=(type,id,b)=>[type,...u32(b.length+4),...u32(id),...b];
const bank=(objects,media=[])=>Uint8Array.from([...chunk("BKHD",u32(150)),
    ...chunk("HIRC",[...u32(objects.length),...objects.flat()]),
    ...(media.length?[...chunk("DIDX",media.flatMap((id,i)=>[...u32(id),...u32(i*8),...u32(8)])),
        ...chunk("DATA",media.flatMap(()=>text("OggS1234")))]:[])]);
function files({mixed=false,missing=false,duplicate=false}={})
{
    const segment=writer().u8(0).append(writeNodeBase({overrideBusId:500}));
    writeNodeTail(segment,[101]);segment.f64(3000).u32(2).u32(1).f64(0).stringZ("entry").u32(2).f64(3000).stringZ("exit");
    const track=writer().u8(0).u32(1).u32(0x40001).u8(1).u32(200).u32(8).u8(0)
        .u32(1).u32(0).u32(200).u32(0).f64(500).f64(250).f64(-250).f64(2000)
        .u32(1).u32(0).append(writeNodeBase({directParentId:100})).u8(0).s32(0);
    const action=(id,target)=>entry(3,id,[3,4,...u32(target),0,0,0,4,...u32(0),...u32(0)]);
    const sound=writer().u32(0x40001).u8(0).u32(300).u32(8).u8(0).append(writeNodeBase({overrideBusId:500}));
    const result={
        "/audio/init.bnk":bank([entry(8,500,busPayload())]),
        "/audio/common.bnk":bank([entry(4,10,[mixed?2:1,...u32(11),...(mixed?u32(12):[])]),action(11,100),...(mixed?[action(12,20)]:[])]),
        "/audio/music.bnk":bank([entry(10,100,segment.bytes()),entry(11,101,track.bytes()),...(mixed?[entry(2,20,sound.bytes())]:[])]),
        "/audio/media.bnk":bank([],missing?[]:[200,...(mixed?[300]:[])]),
    };
    if(duplicate)result["/audio/duplicate.bnk"]=bank([],[200]);
    return result;
}
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
async function turns(f,count=12)
{
    for(let i=0;i<count;i++){await blue.resMan.Wait();await new Promise(resolve=>setImmediate(resolve));f.backend.RenderAudio();}
}
async function fixture(t,{bodies=files(),beforeDecode=null,musicEngine=null}={})
{
    const previous={paths:blue.paths,resMan:blue.resMan};const calls=[];const decoded=[];
    const paths=new BluePaths();paths.RegisterFileSystem(new CjsBlueResFileSystemFetch({paths:{res:"https://bank.invalid/"},fetch:async(url,options)=>
    {
        const path=new URL(url).pathname,bytes=bodies[path];if(!bytes)return new Response(null,{status:404});
        const [,a,b]=/^bytes=(\d+)-(\d+)$/u.exec(options.headers.Range);const start=Number(a),end=Math.min(Number(b),bytes.length-1);
        calls.push({path,start,end});return new Response(bytes.slice(start,end+1),{status:206,headers:{"Content-Range":`bytes ${start}-${end}/${bytes.length}`}});
    }}));
    blue.paths=paths;blue.resMan=new BlueResMan();blue.resMan.RegisterFormat(CjsBnkFormat);blue.resMan.RegisterExtension("bnk",AudioBufferRes,CjsBnkFormat);
    const ctx=FakeContext();ctx.createDynamicsCompressor=FakeDynamicsCompressor;ctx.createAnalyser=FakeAnalyser;
    ctx.createPanner=()=>({connect(){},disconnect(){},positionX:FakeParam(0),positionY:FakeParam(0),positionZ:FakeParam(0),orientationX:FakeParam(0),orientationY:FakeParam(0),orientationZ:FakeParam(0)});
    ctx.decodeAudioData=async bytes=>{decoded.push([...new Uint8Array(bytes)]);if(beforeDecode)await beforeDecode();return {duration:10,sampleRate:48000,numberOfChannels:1};};
    const banks=["Common.bnk","Music.bnk","Media.bnk",...(bodies["/audio/duplicate.bnk"]?["Duplicate.bnk"]:[])];
    const system=new CjsAudioSystem({createContext:()=>ctx,...(musicEngine?{musicEngine}:{}),audioMetadata:{
        Events:{music:{eventID:10,maxRadiusAttenuation:500,isLoop:0,is2D:0,isVital:0,eventsStoppedBy:[],soundbanks:banks}},
        SoundBanks:Object.fromEntries(banks.map(name=>[name,{EssentialSoundBank:false}])),WemFileIDs:{}}});
    t.after(()=>{try{system.Dispose();blue.resMan.Clear();}finally{blue.paths=previous.paths;blue.resMan=previous.resMan;}});
    const settings=new AudSettings();settings.soundbankLanguage="";system.manager.UpdateSettings(settings);system.Attach();assert.equal(system.Enable(banks),true);
    const emitter=new AudEmitter();emitter.SetPosition([1,0,0],[0,1,0],[10,0,0]);emitter.Wake();
    const f={system,backend:system.backend,ctx,emitter,calls,decoded,bodies};await turns(f,3);
    for(const name of ["Init.bnk",...banks])assert.equal(system.manager.GetSoundBankStatus(name),"loaded");
    return f;
}
function finish(f)
{
    f.ctx.currentTime=4;for(const source of f.ctx.sources)source.onended?.();f.backend.RenderAudio();
}

test("normal bank music posts through AudEmitter and schedules exact parsed clip timing without a library",async t=>
{
    const f=await fixture(t);const id=f.emitter.PostEvent("music");assert.ok(id>0);await turns(f);
    assert.equal(f.ctx.sources.length,1);const source=f.ctx.sources[0];
    assert.equal(source.startedAt,0.75);assert.equal(source.startOffset,0.25);assert.equal(source.startDuration,1.5);
    assert.deepEqual(f.decoded,[text("OggS1234")]);
    assert.equal(f.system._loadMedia,null);assert.ok(f.system.musicEngine);
    assert.equal(f.system._busGraphRuntime.GetCatalog().musicRoutes["101"],0);
    finish(f);assert.equal(f.emitter.GetPlayingEvents().size,0);assert.equal(f.backend._playing.has(id),false);
});

test("mixed music and SFX bank actions refuse before any source or decode",async t=>
{
    const f=await fixture(t,{bodies:files({mixed:true})});f.emitter.PostEvent("music");await turns(f);
    assert.equal(f.ctx.sources.length,0);assert.equal(f.decoded.length,0);assert.equal(f.emitter.GetPlayingEvents().size,0);
});

for(const kind of ["missing","duplicate"])test(`bank music rejects ${kind} media ownership`,async t=>
{
    const f=await fixture(t,{bodies:files({[kind]:true})});f.emitter.PostEvent("music");await turns(f);
    assert.equal(f.ctx.sources.length,0);assert.equal(f.decoded.length,0);assert.equal(f.emitter.GetPlayingEvents().size,0);
});

for(const kind of ["stop","unload","replace","term"])test(`pending bank music ${kind} cannot revive after decode`,async t=>
{
    const gate=deferred();t.after(()=>gate.resolve());const f=await fixture(t,{beforeDecode:()=>gate.promise});
    const id=f.emitter.PostEvent("music");assert.ok(id>0);await turns(f);assert.equal(f.decoded.length,1);
    if(kind==="stop")f.emitter.StopEvent("music",0);
    else if(kind==="term")f.backend.Term();
    else{f.backend.UnloadBank("Music.bnk");if(kind==="replace")assert.equal(await new Promise(resolve=>f.backend.LoadBank("Music.bnk",resolve)),true);}
    gate.resolve();await turns(f);assert.equal(f.ctx.sources.length,0);assert.equal(f.backend._playing.has(id),false);
});

test("bank unload preserves already-created music sources including future starts",async t=>
{
    const f=await fixture(t);const id=f.emitter.PostEvent("music");await turns(f);assert.equal(f.ctx.sources.length,1);
    const source=f.ctx.sources[0];assert.ok(source.startedAt>f.ctx.currentTime);f.backend.UnloadBank("Music.bnk");await turns(f);
    assert.equal(source.stoppedAt,null);assert.equal(source.disconnected,false);assert.equal(f.backend._playing.has(id),true);
    finish(f);assert.equal(f.backend._playing.has(id),false);
});

test("custom music engine is not silently given bank-native playback",async t=>
{
    let posts=0;const engine=MusicEngineWith({HandlesEvent:()=>true,PostEvent(){posts++;return true;}});
    const f=await fixture(t,{musicEngine:engine});f.emitter.PostEvent("music");await turns(f);
    assert.equal(posts,0);assert.equal(f.ctx.sources.length,0);assert.equal(f.emitter.GetPlayingEvents().size,0);
});
