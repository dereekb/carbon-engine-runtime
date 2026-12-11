import test from "node:test";
import assert from "node:assert/strict";
import {blue, BlueResMan, BluePaths, CjsBlueResFileSystemFetch} from "../../../npm/dist/blue/index.js";
import {CjsAudioSystem, AudSettings} from "../../../npm/dist/audio/index.js";
import {AudioBufferRes} from "../../../npm/dist/audio/resources/index.js";
import {CjsBnkFormat} from "../../../npm/dist/resource/formats/bnk/CjsBnkFormat.js";
import {wwiseIdFromName} from "../../../npm/dist/resource/formats/bnk/core/soundbanksInfo.js";
import {busRtpcCatalogUsesControl} from "../../../npm/dist/audio/internal/busRtpc.js";
import {indexBusStateCatalog, evaluateBusStateGainDb} from "../../../npm/dist/audio/internal/busState.js";
import {FakeDynamicsCompressor, FakeAnalyser} from "../../support/webAudioNodes.js";
import "../../support/frameLoop.js";

const BUS=500, PARAM=wwiseIdFromName("bank_volume"), GROUP=wwiseIdFromName("bank_damp"), ON=wwiseIdFromName("on");
const u32=n=>[n&255,n>>>8&255,n>>>16&255,n>>>24&255];
const u16=n=>[n&255,n>>>8&255];
const f32=n=>{const b=new Uint8Array(4);new DataView(b.buffer).setFloat32(0,n,true);return Array.from(b);};
const text=s=>Array.from(new TextEncoder().encode(s));
const chunk=(tag,b)=>[...text(tag),...u32(b.length),...b];
const entry=(type,id,b)=>[type,...u32(b.length+4),...u32(id),...b];
const header=chunk("BKHD",u32(150));
const hirc=entries=>chunk("HIRC",[...u32(entries.length),...entries.flat()]);
const media=text("OggS1234");

function settings(defaultValue=1,transitionMs=1000,parameter=PARAM)
{
    return [0,0,...f32(-96),0,0,0,0,...u32(1),...u32(GROUP),...u32(transitionMs),...u32(0),
        ...u32(0),...u32(1),...u32(parameter),...f32(defaultValue),...u32(0),...f32(0),...f32(0),0,...u32(0)];
}

function bus(parent=0,parameter=PARAM,withStateGroup=true)
{
    return [...u32(parent),...(parent===0?u32(0):[]),0,0,0,...u32(0),0,...u16(0),...u32(0),0,
        ...u32(0),...f32(0),...u32(0),0,0,...u16(1),...u32(parameter),0,2,4,...u32(400),2,...u16(2),
        ...f32(0),...f32(-1),...u32(4),...f32(1),...f32(0),...u32(4),
        1,4,2,1,...(withStateGroup?[1,...u32(GROUP),0,1,...u32(ON),...u16(1),...u16(4),...f32(-200)]:[0])];
}

function sound(busID=BUS)
{
    return [...u32(0x40001),0,...u32(200),...u32(media.length),0,
        0,0,0,0,...u32(busID),...u32(0),0,1,0,...f32(-6),0,0,
        0,...u32(0),0,0,0,0,0,0,0,0,0,0];
}

function files(defaultValue=1,parameter=PARAM)
{
    return {
        "/audio/init.bnk":Uint8Array.from([...header,...chunk("STMG",settings(defaultValue,1000,parameter)),...hirc([entry(8,BUS,bus(0,parameter))])]),
        "/audio/common.bnk":Uint8Array.from([...header,...hirc([entry(4,10,[1,...u32(11)]),entry(3,11,[3,4,...u32(20),0,0,0,4,...u32(0),...u32(0)])])]),
        "/audio/media.bnk":Uint8Array.from([...header,...hirc([entry(2,20,sound())]),...chunk("DIDX",[...u32(200),...u32(0),...u32(media.length)]),...chunk("DATA",media)]),
    };
}

function fakeContext()
{
    const param=()=>({value:1,events:[],setValueAtTime(value,at){this.value=value;this.events.push(["set",value,at]);},
        cancelScheduledValues(at){this.events.push(["cancel",at]);},linearRampToValueAtTime(value,at){this.events.push(["ramp",value,at]);}});
    const node=fields=>({...fields,connections:[],disconnects:0,connect(value){this.connections.push(value);},disconnect(){this.disconnects++;}});
    const ctx={currentTime:0,destination:{},sources:[],gains:[],createDynamicsCompressor:FakeDynamicsCompressor,createAnalyser:FakeAnalyser,
        createGain(){const n=node({gain:param()});this.gains.push(n);return n;},
        createPanner:()=>node({positionX:param(),positionY:param(),positionZ:param(),orientationX:param(),orientationY:param(),orientationZ:param()}),
        createBufferSource(){const n=node({playbackRate:param(),stops:0,start(){this.started=true;},stop(){this.stops++;this.onended?.();}});this.sources.push(n);return n;},
        decodeAudioData:async()=>({duration:1,sampleRate:48000,numberOfChannels:1})};
    return ctx;
}

async function fixture(t,{legacy=null,beforeMedia=null,parameter=PARAM,beforeBanks=null}={})
{
    const previous={manager:blue.resMan,paths:blue.paths};
    const bodies=files(1,parameter),calls=[],ctx=fakeContext();
    const paths=new BluePaths();
    paths.RegisterFileSystem(new CjsBlueResFileSystemFetch({paths:{res:"https://bank.invalid/"},fetch:async(url,options)=>
    {
        const path=new URL(url).pathname,bytes=bodies[path];
        if(!bytes)return new Response(null,{status:404});
        const [,a,b]=/^bytes=(\d+)-(\d+)$/u.exec(options.headers.Range);
        const start=Number(a),end=Math.min(Number(b),bytes.length-1);
        calls.push({path,start,end,signal:options.signal});
        if(beforeMedia && path==="/audio/media.bnk" && start===bytes.length-media.length)await beforeMedia();
        return new Response(bytes.slice(start,end+1),{status:206,headers:{"Content-Range":`bytes ${start}-${end}/${bytes.length}`}});
    }}));
    blue.paths=paths;blue.resMan=new BlueResMan();
    blue.resMan.RegisterFormat(CjsBnkFormat);blue.resMan.RegisterExtension("bnk",AudioBufferRes,CjsBnkFormat);
    const system=new CjsAudioSystem({createContext:()=>ctx,audioMetadata:{Events:{},SoundBanks:{},WemFileIDs:{}},...legacy});
    const config=new AudSettings();config.soundbankLanguage="";system.manager.UpdateSettings(config);
    system.Attach();system.Enable(["Common.bnk","Media.bnk"]);
    t.after(()=>{try{system.Dispose();blue.resMan.Clear();}finally{blue.resMan=previous.manager;blue.paths=previous.paths;}});
    if(beforeBanks)beforeBanks(system.backend);
    await blue.resMan.Wait();await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(system.manager.GetLoadedSoundBanks().sort(),["Common.bnk","Init.bnk","Media.bnk"].sort());
    system.backend.RegisterGameObj(7);
    return {system,backend:system.backend,ctx,bodies,calls};
}

async function settle(backend,id)
{
    for(let n=0;n<40;n++)
    {
        await blue.resMan.Wait();await new Promise(resolve=>setImmediate(resolve));
        const record=backend._playing.get(id);
        if(!record||record.loaded)return record;
    }
    assert.fail("bank post did not settle");
}
const post=backend=>backend.PostEvent(10,7,0,{EventFinishedCallback(){}},"direct");

test("bank root is projected with authored defaults and one shared fader",async t=>
{
    const {system,backend,ctx}=await fixture(t);
    const a=await settle(backend,post(backend)),b=await settle(backend,post(backend));
    assert.equal(ctx.sources.length,2);assert.ok(a.loaded&&b.loaded);
    const physical=system._busMixer._buses.get(String(BUS));
    assert.ok(physical.busGain);assert.equal(system._busMixer._buses.size,1);
    assert.equal(physical.busGain.gain.value,1);
    assert.equal(a.voices[0].sharedBusFaders,true);
    assert.equal(b.voices[0].sharedBusFaders,true);
    assert.equal(a.voices[0].busGraphRoute,b.voices[0].busGraphRoute);
});

test("pre-first-post name and numeric ID writes share one RTPC value without replacing it by authored default",async t=>
{
    const {backend,system}=await fixture(t);
    backend.SetGlobalRTPCValue("bank_volume",0.7);
    assert.equal(backend.GetGlobalRTPCValue(PARAM),0.7);
    backend.SetGlobalRTPCValue(String(PARAM),0.5);
    assert.equal(backend.GetGlobalRTPCValue("bank_volume"),0.5);
    assert.equal(backend._globalRtpcValues.size,1);
    await settle(backend,post(backend));
    assert.equal(backend.GetGlobalRTPCValue(PARAM),0.5);
    assert.ok(Math.abs(system._busMixer._buses.get(String(BUS)).busGain.gain.value-0.5)<1e-6);
});

test("bank State uses the authored one-second transition and ID query while named queries remain usable",async t=>
{
    const {backend,ctx}=await fixture(t);
    assert.equal(backend.GetGlobalState("bank_damp"),undefined);
    backend.SetGlobalState("bank_damp","on");
    assert.equal(backend._StateTransitionDuration(String(GROUP),undefined,String(ON)),1000);
    ctx.currentTime=0.5;
    const weights=backend.GetGlobalStatePropertyWeights(GROUP,0.5);
    assert.equal(weights.length,1);assert.equal(weights[0].weight,0.5);
    backend.SetGlobalState(String(GROUP),"off");
    assert.equal(backend._globalStateValues.size,1);
    assert.ok(backend.GetGlobalStatePropertyWeights("bank_damp",0.75).length>0);
});

test("graphless legacy playback and bank bus controls coexist in the same backend",async t=>
{
    let loads=0;
    const {backend,ctx,system}=await fixture(t,{legacy:{loadBuffer:async()=>{loads++;return {duration:1,sampleRate:48000,numberOfChannels:1};}}});
    backend.SetGlobalRTPCValue("bank_volume",0.75);
    assert.equal(backend.GetGlobalRTPCValue("bank_volume"),0.75);
    const legacy=backend.PostEvent(999,7,0,{EventFinishedCallback(){}},"legacy");
    await settle(backend,legacy);
    const bank=await settle(backend,post(backend));
    assert.equal(loads,1);assert.equal(ctx.sources.length,2);assert.equal(bank.voices[0].sharedBusFaders,true);
    assert.equal(system._busMixer._buses.size,1);
});

test("bus unload invalidates pending/new posts but keeps an existing physical route and sounding voice",async t=>
{
    const {backend,system,ctx}=await fixture(t);
    const first=await settle(backend,post(backend));
    const physical=system._busMixer._buses.get(String(BUS));
    const plan=backend._ResolveBankVoices(10);
    backend.UnloadBank("Init.bnk");
    await assert.rejects(backend._LoadBankEvent(10,new AbortController().signal,plan),/registration changed/u);
    assert.throws(()=>backend._ResolveBankVoices(10),/Missing.*(?:bus|object|settings)/iu);
    assert.equal(first.voices[0].ended,false);assert.equal(physical.input.disconnects,0);
    assert.equal(ctx.sources[0].started,true);
    ctx.sources[0].onended();assert.equal(backend._playing.size,0);
});

test("equivalent reload uses new bank dependency identity and the same immutable route",async t=>
{
    const {backend,system}=await fixture(t);
    const first=await settle(backend,post(backend));
    const route=first.voices[0].busGraphRoute,old=backend._bankObjects.get("init.bnk");
    backend.UnloadBank("Init.bnk");
    const loading=new Promise(resolve=>backend.LoadBank("Init.bnk",resolve));
    await blue.resMan.Wait();assert.equal(await loading,true);
    assert.notEqual(backend._bankObjects.get("init.bnk"),old);
    const next=await settle(backend,post(backend));
    assert.equal(next.voices[0].busGraphRoute,route);
    assert.equal(system._busMixer._buses.size,1);
});

test("later Sound IDs can use an installed root without an installed Sound-ID table",async t=>
{
    const {backend}=await fixture(t);
    const first=await settle(backend,post(backend));
    const original=backend._bankObjects.get("media.bnk");
    const info=original.resource.GetBankInfo();
    backend._RegisterBank("later.bnk",info.hirc.map(x=>({...x,id:21})),null,150);
    const common=backend._bankObjects.get("common.bnk");
    common.objects.get(11).targetId=21;
    const next=await settle(backend,post(backend));
    assert.ok(next.loaded);assert.ok(first.voices[0].busGraphRoute);
    assert.equal(next.voices[0].busGraphRoute,first.voices[0].busGraphRoute);
});

test("ID-first and name-first RTPC writes update one stored value",async t=>
{
    const {backend}=await fixture(t);
    backend.SetGlobalRTPCValue(PARAM,0.2);
    backend.SetGlobalRTPCValue("bank_volume",0.4);
    assert.equal(backend.GetGlobalRTPCValue(String(PARAM)),0.4);
    assert.equal(backend.GetGlobalRTPCValue("bank_volume"),0.4);
    assert.equal(backend._globalRtpcValues.size,1);
});

test("an active global RTPC transition without a stored value is read and cancelled by its ID alias",async t=>
{
    const {backend,ctx}=await fixture(t);
    backend._ApplySfxGameParameter({scope:"global",rtpc:"bank_volume",kind:"set-game-parameter",
        defaultValue:0,gameParameterValue:1,transitionMs:1000,actionTime:0},0);
    assert.equal(backend._globalRtpcValues.size,0);
    assert.equal(backend.GetGlobalRTPCValue(String(PARAM),0.5),0.5);
    ctx.currentTime=0.5;backend.SetGlobalRTPCValue(PARAM,0.25);
    assert.equal(backend._rtpcTransitions.size,0);
    assert.equal(backend.GetGlobalRTPCValue("bank_volume"),0.25);
    assert.equal(backend._globalRtpcValues.size,1);
});

test("prepared named State aliases keep named labels through numeric writes and interrupted bank queries",async t=>
{
    const off=wwiseIdFromName("off");
    const {backend,ctx}=await fixture(t,{legacy:{stateTransitions:[{groupId:String(GROUP),group:"bank_damp",
        defaultTransitionMs:1000,transitions:[],states:[{stateId:String(ON),state:"on"},{stateId:String(off),state:"off"}]}]}});
    backend.SetGlobalState(GROUP,ON);
    assert.equal(backend.GetGlobalState("bank_damp"),"on");
    ctx.currentTime=0.5;
    assert.deepEqual(backend.GetGlobalStatePropertyWeights(String(GROUP),0.5),[{state:"on",weight:0.5}]);
    assert.deepEqual(backend.GetGlobalStatePropertyWeights("bank_damp",0.5),[{state:"on",weight:0.5}]);
    backend.SetGlobalState("bank_damp","off");
    const named=backend.GetGlobalStatePropertyWeights("bank_damp",0.75);
    const ids=backend.GetGlobalStatePropertyWeights(GROUP,0.75);
    assert.deepEqual(ids,named,"numeric prepared group queries preserve existing State labels");
    assert.equal(backend._globalStateValues.size,1);assert.equal(backend._statePropertyTransitions.size,1);
});

test("bank State evaluation matches named weights without changing the reader's labels",()=>
{
    const catalog=indexBusStateCatalog({buses:{[BUS]:[{groupId:String(GROUP),group:String(GROUP),syncType:0,effectiveSyncType:0,
        states:[{stateId:String(ON),state:String(ON),gainDb:-200}]}]}});
    const weights=[{state:"on",weight:0.5}];
    assert.equal(evaluateBusStateGainDb(catalog,[String(BUS)],()=>weights),-100);
    assert.deepEqual(weights,[{state:"on",weight:0.5}]);
});

test("authored bank RTPC ownership recognizes named legacy-gain controls",()=>
{
    const name="menu_main_master_level",id=wwiseIdFromName(name);
    const catalog=new Map([[String(BUS),[{rtpc:String(id)}]]]);
    assert.equal(busRtpcCatalogUsesControl(catalog,name),true);
    assert.equal(busRtpcCatalogUsesControl(catalog,id),true);
    assert.equal(busRtpcCatalogUsesControl(catalog,"unrelated"),false);
});

test("changed bus defaults after reload reject new posts without changing an active route",async t=>
{
    const {backend,system,bodies}=await fixture(t);
    const first=await settle(backend,post(backend));
    const physical=system._busMixer._buses.get(String(BUS));
    const owner=backend._bankObjects.get("init.bnk");
    bodies["/audio/init.bnk"]=files(0.25)["/audio/init.bnk"];
    owner.resource.Reload();await blue.resMan.Ready(owner.resource);
    backend.UnloadBank("Init.bnk");
    const pending=new Promise(resolve=>backend.LoadBank("Init.bnk",resolve));
    await blue.resMan.Wait();assert.equal(await pending,true);
    assert.throws(()=>backend._ResolveBankVoices(10),/Incompatible installed bank bus/u);
    assert.equal(physical.busGain.gain.value,1);assert.equal(physical.input.disconnects,0);
    assert.equal(first.voices[0].ended,false);
});

test("conflicting STMG timing fails before a bank record replaces its pending identity",async t=>
{
    const {backend,bodies}=await fixture(t);
    bodies["/audio/conflict.bnk"]=Uint8Array.from([...header,...chunk("STMG",settings(1,2000)),...hirc([entry(4,50,[0])])]);
    const pending=new Promise(resolve=>backend.LoadBank("Conflict.bnk",resolve));
    await blue.resMan.Wait();assert.equal(await pending,false);
    assert.equal(backend._bankObjects.has("conflict.bnk"),false);
    assert.throws(()=>backend._FindBankObject(50),/Missing/u);
    assert.equal(backend._StateTransitionDuration(GROUP,undefined,ON),1000);
});

test("unsupported bus ancestry fails without publishing a graph or dry voice",async t=>
{
    const {backend,system,ctx}=await fixture(t);
    const owner=backend._bankObjects.get("init.bnk"),info=owner.resource.GetBankInfo();
    backend._RegisterBank("Init.bnk",info.hirc.map(row=>({...row,payload:Uint8Array.from(bus(BUS))})),owner.resource,150,info.globalSettings);
    assert.throws(()=>backend._ResolveBankVoices(10),/Unsupported loaded bank bus/u);
    assert.equal(system._busGraphRuntime.GetCatalog(),null);
    assert.equal(system._busMixer._buses.size,0);
    await settle(backend,post(backend));assert.equal(ctx.sources.length,0);
});

test("missing required control defaults fail before graph publication",async t=>
{
    const {backend,system}=await fixture(t);
    const owner=backend._bankObjects.get("init.bnk"),info=owner.resource.GetBankInfo();
    backend._RegisterBank("Init.bnk",info.hirc,owner.resource,150,{...info.globalSettings,rtpcParameters:[]});
    assert.throws(()=>backend._ResolveBankVoices(10),/Missing loaded bank settings/u);
    assert.equal(system._busGraphRuntime.GetCatalog(),null);
});

test("System remains the single graph/mixer disposal owner",async t=>
{
    const {backend,system,ctx}=await fixture(t);
    const record=await settle(backend,post(backend));
    const runtime=system._busGraphRuntime,mixer=system._busMixer,physical=mixer._buses.get(String(BUS));
    system.Dispose();
    const stops=ctx.sources[0].stops,disconnects=physical.input.disconnects;
    assert.equal(record.stopped,true);assert.ok(stops>0);assert.ok(disconnects>0);
    system.Dispose();
    assert.equal(ctx.sources[0].stops,stops);assert.equal(physical.input.disconnects,disconnects);
    assert.equal(mixer._buses.size,0);assert.equal(runtime.GetCatalog(),null);
    assert.equal(mixer._authoredMasterDestination,null);
});

test("bank directed State timing matches names and IDs, including interruption",async t=>
{
    const {backend,ctx}=await fixture(t);
    const owner=backend._bankObjects.get("init.bnk"),info=owner.resource.GetBankInfo();
    const off=wwiseIdFromName("off");
    // Replace the bank only after its previous timing has left this fixture's
    // control catalog; this exercises registration of a directed STMG row.
    backend._stateTransitionCatalog.clear();
    const globalSettings={...info.globalSettings,stateGroups:info.globalSettings.stateGroups.map(group=>({...group,
        transitions:[{fromId:off,toId:ON,transitionTimeMs:250},{fromId:ON,toId:off,transitionTimeMs:750}]}))};
    backend._RegisterBank("Init.bnk",info.hirc,owner.resource,150,globalSettings);
    assert.equal(backend._StateTransitionDuration(GROUP,"off","on"),250);
    assert.equal(backend._StateTransitionDuration(GROUP,off,ON),250);
    backend.SetGlobalState("bank_damp","off");ctx.currentTime=1;
    backend.SetGlobalState("bank_damp","on");
    assert.equal(backend._statePropertyTransitions.values().next().value.duration,0.25);
    ctx.currentTime=1.125;
    backend.SetGlobalState(GROUP,off);
    assert.equal(backend._statePropertyTransitions.values().next().value.duration,0.75);
    assert.equal(backend._statePropertyTransitions.size,1);
});

for(const numeric of [false,true])test(`pre-metadata ${numeric?"ID":"name"} master write preserves legacy gain without doubling authored gain`,async t=>
{
    const name="menu_main_master_level",parameter=wwiseIdFromName(name);
    const {backend,system}=await fixture(t,{parameter,
        beforeBanks:engine=>engine.SetGlobalRTPCValue(numeric?parameter:name,0.5),
        legacy:{loadBuffer:async()=>({duration:1,sampleRate:48000,numberOfChannels:1})}});
    const legacy=await settle(backend,backend.PostEvent(999,7,0,{EventFinishedCallback(){}},"legacy"));
    const bank=await settle(backend,post(backend));
    assert.ok(legacy.loaded&&bank.loaded);
    const physical=system._busMixer._buses.get(String(BUS));
    const downstream=physical.busGain.connections[0];
    const effectiveBusGain=physical.busGain.gain.value*(downstream===backend.masterGain?backend.masterGain.gain.value:1);
    assert.equal(backend.masterGain.gain.value,0.5,"legacy voice retains its one fallback attenuation");
    assert.ok(Math.abs(effectiveBusGain-0.5)<1e-6,`authored route gain ${effectiveBusGain}, expected one 0.5 stage`);
    assert.equal(legacy.voices[0].ended,false);
    assert.equal(downstream,backend._limiter);
    backend.SetGlobalRTPCValue(numeric?name:parameter,0.25);
    assert.equal(backend.masterGain.gain.value,0.25);
    assert.ok(Math.abs(physical.busGain.gain.value-0.25)<1e-6);
    assert.equal(legacy.voices[0].ended,false);
});

test("incomplete authored State projection fails before the first graph is installed",async t=>
{
    const {backend,system}=await fixture(t);
    const owner=backend._bankObjects.get("init.bnk"),info=owner.resource.GetBankInfo();
    backend._RegisterBank("Init.bnk",info.hirc.map(row=>({...row,payload:Uint8Array.from(bus(0,PARAM,false))})),owner.resource,150,info.globalSettings);
    assert.throws(()=>backend._ResolveBankVoices(10),/Bus|bus/u);
    assert.equal(system._busGraphRuntime.GetCatalog(),null);
    assert.equal(system._busMixer._buses.size,0);
});

function suppliedControl(name)
{
    return {schemaVersion:2,buses:{999:[{curveId:900,property:"bus-volume",rtpc:name,
        defaultValue:1,scaling:2,points:[{x:0,value:-1,interpolation:4},{x:1,value:0,interpolation:4}]}]}};
}

test("graphless supplied master control keeps its original fallback ownership after bank installation",async t=>
{
    const name="menu_main_master_level",parameter=wwiseIdFromName(name);
    const {backend,system}=await fixture(t,{parameter,
        beforeBanks:engine=>engine.SetGlobalRTPCValue(name,0.5),
        legacy:{busRtpcs:suppliedControl(name)}});
    assert.equal(backend.masterGain.gain.value,1);
    await settle(backend,post(backend));
    backend.SetGlobalRTPCValue(parameter,0.25);
    assert.equal(backend.masterGain.gain.value,1);
    assert.ok(Math.abs(system._busMixer._buses.get(String(BUS)).busGain.gain.value-0.25)<1e-6);
});

test("bank root without authored master menu control retains the existing master destination",async t=>
{
    const {backend,system}=await fixture(t,{beforeBanks:engine=>engine.SetGlobalRTPCValue("menu_main_master_level",0.5)});
    await settle(backend,post(backend));
    const physical=system._busMixer._buses.get(String(BUS));
    assert.equal(physical.busGain.connections[0],backend.masterGain);
    assert.equal(physical.busGain.gain.value,1);assert.equal(backend.masterGain.gain.value,0.5);
});

for(const supplied of [false,true])test(`music fallback keeps initial ${supplied?"supplied":"legacy"} ownership for name and ID writes`,async t=>
{
    const name="menu_main_music_level",id=wwiseIdFromName(name),calls=[];
    const {backend}=await fixture(t,{legacy:supplied?{busRtpcs:suppliedControl(name)}:null});
    backend.SetMusicEngine({SetMusicVolume:value=>calls.push(value),RefreshBusRtpcs(){}});
    backend.SetGlobalRTPCValue(name,0.5);
    await settle(backend,post(backend));
    backend.SetGlobalRTPCValue(id,0.25);
    assert.deepEqual(calls,supplied?[]:[0.5,0.25]);
    assert.equal(backend.GetGlobalRTPCValue(name),0.25);
    assert.equal(backend.GetGlobalRTPCValue(id),0.25);
});
