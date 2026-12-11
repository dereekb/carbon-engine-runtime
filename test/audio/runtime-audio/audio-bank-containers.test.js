import test from "node:test";
import assert from "node:assert/strict";
import {blue, BlueResMan, BluePaths, CjsBlueResFileSystemFetch} from "../../../npm/dist/blue/index.js";
import {CjsAudioSystem, CjsWebAudioSoundEngine, AudStaticDataRepository, AudSettings, wwiseIdFromName} from "../../../npm/dist/audio/index.js";
import {AudioBufferRes} from "../../../npm/dist/audio/resources/index.js";
import {CjsBnkFormat} from "../../../npm/dist/resource/formats/bnk/CjsBnkFormat.js";
import {FakeDynamicsCompressor, FakeAnalyser} from "../../support/webAudioNodes.js";
import "../../support/frameLoop.js";

const u32=n=>[n&255,n>>>8&255,n>>>16&255,n>>>24&255];
const u16=n=>[n&255,n>>>8&255];
const f32=n=>{const b=new Uint8Array(4);new DataView(b.buffer).setFloat32(0,n,true);return Array.from(b);};
const text=s=>Array.from(new TextEncoder().encode(s));
const chunk=(tag,b)=>[...text(tag),...u32(b.length),...b];
const entry=(type,id,b)=>[type,...u32(b.length+4),...u32(id),...b];
const header=chunk("BKHD",u32(150));
const media=text("OggS1234");
const bank=(entries,data=[])=>Uint8Array.from([...header,...chunk("HIRC",[...u32(entries.length),...entries.flat()]),
    ...(data.length?[...chunk("DIDX",data.flatMap((id,i)=>[...u32(id),...u32(i*media.length),...u32(media.length)])),
        ...chunk("DATA",data.flatMap(()=>media))]:[])]);
const base=({parent=0,bus=0,props=[]}={})=>[0,0,0,0,...u32(bus),...u32(parent),0,props.length,...props.map(p=>p[0]),...props.flatMap(p=>f32(p[1])),
    0,0,0,...u32(0),0,0,0,0,0,0,0,0,0,0];
const sound=(id,options={})=>[...u32(0x40001),0,...u32(id),...u32(media.length),0,...base(options)];
const step=({children=[20,21],mode=1,randomMode=0,flags=0,props=[],parent=0,playlist=[],loopCount=1,
    loopMin=0,loopMax=0,transitionMode=0,transitionMs=0,transitionMin=0,transitionMax=0}={})=>[
    ...base({props,parent}),...u16(loopCount),...u16(loopMin),...u16(loopMax),...f32(transitionMs),...f32(transitionMin),...f32(transitionMax),...u16(1),transitionMode,randomMode,mode,flags,
    ...u32(children.length),...children.flatMap(u32),...u16(playlist.length),...playlist.flatMap(([id,w])=>[...u32(id),...u32(w)])];
const event=(id,target)=>[entry(4,id,[1,...u32(id+1)]),entry(3,id+1,[3,4,...u32(target),0,0,0,4,...u32(0),...u32(0)])];
function files(options={})
{
    return {
        "/audio/common.bnk":bank([...event(10,30),...event(12,31)]),
        "/audio/container.bnk":bank([entry(5,30,step(options))]),
        "/audio/other.bnk":bank([entry(5,31,step({children:[22,23]}))]),
        "/audio/media.bnk":bank([entry(2,20,sound(200,{parent:30})),entry(2,21,sound(201,{parent:30})),
            entry(2,22,sound(202,{parent:31})),entry(2,23,sound(203,{parent:31}))],[200,201,202,203]),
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

async function fixture(t,{bodies=files(),loadMedia=true,beforeMedia=null,useSystem=false}={})
{
    const previous={manager:blue.resMan,paths:blue.paths};
    const calls=[],ctx=fakeContext(),paths=new BluePaths();
    paths.RegisterFileSystem(new CjsBlueResFileSystemFetch({paths:{res:"https://bank.invalid/"},fetch:async(url,options)=>
    {
        const path=new URL(url).pathname,bytes=bodies[path];
        if(!bytes)return new Response(null,{status:404});
        const [,a,b]=/^bytes=(\d+)-(\d+)$/u.exec(options.headers.Range);
        const start=Number(a),end=Math.min(Number(b),bytes.length-1);
        calls.push({path,start,end,signal:options.signal});
        if(beforeMedia && path==="/audio/media.bnk" && end===bytes.length-1)await beforeMedia();
        return new Response(bytes.slice(start,end+1),{status:206,headers:{"Content-Range":`bytes ${start}-${end}/${bytes.length}`}});
    }}));
    blue.paths=paths;blue.resMan=new BlueResMan();
    blue.resMan.RegisterFormat(CjsBnkFormat);blue.resMan.RegisterExtension("bnk",AudioBufferRes,CjsBnkFormat);
    const repository=new AudStaticDataRepository();repository.Initialize({Events:{},SoundBanks:{},WemFileIDs:{}});
    const config=new AudSettings();config.soundbankLanguage="";
    let system=null,backend;
    if(useSystem)
    {
        system=new CjsAudioSystem({createContext:()=>ctx,audioMetadata:{Events:{},SoundBanks:{},WemFileIDs:{}}});
        system.manager.UpdateSettings(config);system.Attach();system.Enable([]);backend=system.backend;
        await blue.resMan.Wait();await new Promise(resolve=>setImmediate(resolve));
        assert.equal(system.manager.GetSoundBankStatus("Init.bnk"),"loaded");
    }
    else {backend=new CjsWebAudioSoundEngine({context:ctx,repository});backend.Init(config);}
    backend.RegisterGameObj(7);
    t.after(()=>{try{if(system)system.Dispose();else backend.Term();blue.resMan.Clear();}finally{blue.resMan=previous.manager;blue.paths=previous.paths;}});
    const load=async name=>{let done=false,ok;backend.LoadBank(name,value=>{done=true;ok=value;});
        for(let n=0;n<40&&!done;n++){await blue.resMan.Wait();await new Promise(r=>setImmediate(r));}
        assert.equal(done,true);assert.equal(ok,true);};
    await load("Common.bnk");await load("Container.bnk");if(loadMedia)await load("Media.bnk");
    const plan=(id=10,obj=7)=>backend._ResolveBankVoices(id,backend._CreateSfxControls(obj));
    return {backend,system,ctx,calls,bodies,load,plan};
}

test("normal banks execute step sequence with per-object history",async t=>
{
    const {plan,backend}=await fixture(t);
    assert.equal(plan().selections[0].mediaID,200);
    assert.equal(plan().selections[0].mediaID,201);
    assert.equal(plan(10,8).selections[0].mediaID,200);
    assert.ok(backend._bankObjects.get("container.bnk").sfxNodes.has(30));
});

test("late child bank is resolved before selection without reparsing parent",async t=>
{
    const {plan,backend,load,calls}=await fixture(t,{loadMedia:false});
    const parent=backend._bankObjects.get("container.bnk");
    assert.throws(()=>plan(),/Missing loaded bank object 20/u);
    const before=calls.filter(c=>c.path==="/audio/container.bnk").length;
    await load("Media.bnk");
    assert.equal(backend._bankObjects.get("container.bnk"),parent);
    assert.equal(calls.filter(c=>c.path==="/audio/container.bnk").length,before);
    assert.equal(plan().selections[0].mediaID,200);
});

test("unrelated loads preserve history and unloading resets only its container",async t=>
{
    const {plan,load,backend}=await fixture(t);
    assert.equal(plan().selections[0].mediaID,200);
    await load("Other.bnk");
    assert.equal(plan(12).selections[0].mediaID,202);
    assert.equal(plan().selections[0].mediaID,201);
    backend.UnloadBank("Container.bnk");await load("Container.bnk");
    assert.equal(plan().selections[0].mediaID,200);
    assert.equal(plan(12).selections[0].mediaID,203);
});

test("playable and hierarchy ancestry applies static terms once",async t=>
{
    const bodies=files({props:[[0,-3],[1,100],[34,0.2]],parent:40});
    bodies["/audio/container.bnk"]=bank([entry(5,30,step({props:[[0,-3],[1,100],[34,0.2]],parent:40})),
        entry(7,40,[...base({props:[[0,-2],[1,300],[34,0.3]]}),...u32(1),...u32(30)])]);
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{parent:30,props:[[0,-6],[1,200],[34,0.1]]})),
        entry(2,21,sound(201,{parent:30}))],[200,201]);
    const {plan}=await fixture(t,{bodies});
    const d=plan().selections[0].descriptor;
    assert.ok(Math.abs(d.gain-10**(-11/20))<1e-10);
    assert.ok(Math.abs(d.playbackRate-2**(600/1200))<1e-10);
    assert.ok(Math.abs(d.delayMs-600)<0.001);
    assert.deepEqual(new Set(d.matchIds),new Set(["30","40","20"]));
});

for(const [label,options,pattern] of [
    ["missing sibling",{children:[20,99]},/Missing loaded bank object 99/u],
    ["cycle",{children:[20,30]},/cycle/u],
    ["unsupported continuous",{flags:8},/Unsupported.*container/u],
])
test(`${label} fails before a step selection`,async t=>
{
    const {plan}=await fixture(t,{bodies:files(options)});
    assert.throws(()=>plan(),pattern);
});

test("duplicate child bank cannot become partial playback",async t=>
{
    const {plan,bodies,load}=await fixture(t);
    bodies["/audio/duplicate.bnk"]=bank([entry(2,21,sound(201,{parent:30}))]);await load("Duplicate.bnk");
    assert.throws(()=>plan(),/Ambiguous loaded bank object 21/u);
});

test("pending selected plan rejects unload and re-registration without stopping shared load",async t=>
{
    const {plan,backend,load}=await fixture(t);
    const selected=plan();backend.UnloadBank("Container.bnk");await load("Container.bnk");
    await assert.rejects(backend._LoadBankEvent(10,new AbortController().signal,selected),/registration changed/u);
});


test("weighted and shuffle selection use the existing interpreter and global history",async t=>
{
    const bodies=files({mode:0,flags:17,playlist:[[20,0],[21,5]]});
    const {plan,backend,load}=await fixture(t,{bodies});
    backend._bankSfxEngine._random=()=>0;
    assert.equal(plan().selections[0].mediaID,201);
    bodies["/audio/shuffle.bnk"]=bank([entry(5,32,step({children:[24,25],mode:0,randomMode:1,flags:16})),
        ...event(14,32),entry(2,24,sound(204,{parent:32})),entry(2,25,sound(205,{parent:32}))],[204,205]);
    await load("Shuffle.bnk");
    assert.equal(plan(14,7).selections[0].mediaID,204);
    assert.equal(plan(14,8).selections[0].mediaID,205);
    assert.equal(plan(14,9).selections[0].mediaID,204);
});

test("a wrong-type child and cyclic ancestry are explicit refusals",async t=>
{
    const bodies=files({children:[20,10]});
    const {plan,backend,load}=await fixture(t,{bodies});
    assert.throws(()=>plan(),/Unsupported loaded bank target 10/u);
    bodies["/audio/cycle.bnk"]=bank([...event(14,32),entry(5,32,step({children:[24],parent:40})),
        entry(7,40,[...base({parent:32}),...u32(1),...u32(32)]),entry(2,24,sound(204,{parent:32}))],[204]);
    await load("Cycle.bnk");
    assert.throws(()=>plan(14),/ancestry cycle/u);
    assert.equal(backend._bankSfxEngine._sequencePositions.size,0);
});

test("unsupported unselected sibling cannot consume the first sequence choice",async t=>
{
    const bodies=files();
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{parent:30})),
        entry(2,21,sound(201,{parent:30,props:[[57,1]]}))],[200,201]);
    const {plan,backend}=await fixture(t,{bodies});
    assert.throws(()=>plan(),/Unsupported loaded bank node properties 21/u);
    assert.equal(backend._bankSfxEngine._sequencePositions.size,0);
});

test("normal PostEvent realizes consecutive step selections and preserves active voice on unload",async t=>
{
    const {backend,ctx}=await fixture(t);
    const post=()=>backend.PostEvent(10,7,0,{EventFinishedCallback(){}},"step");
    const settle=async id=>{for(let n=0;n<40;n++){
        await blue.resMan.Wait();await new Promise(r=>setImmediate(r));
        const record=backend._playing.get(id);if(!record||record.loaded)return record;
    }assert.fail("post did not settle");};
    const a=await settle(post()),b=await settle(post());
    assert.ok(a.loaded&&b.loaded);assert.equal(ctx.sources.length,2);
    assert.ok(ctx.sources.every(source=>source.started));
    backend.UnloadBank("Container.bnk");
    assert.ok(ctx.sources.every(source=>source.stops===0));
    const failed=backend.PostEvent(10,7,0,{EventFinishedCallback(){}},"missing");
    assert.equal(await settle(failed),undefined);assert.equal(ctx.sources.length,2);
});

test("stopped pending post does not abort shared selected member and consumes its valid choice",async t=>
{
    let release;const gate=new Promise(resolve=>{release=resolve;});t.after(()=>release());
    const {backend,plan,calls}=await fixture(t,{beforeMedia:()=>gate});
    const selected=plan();const controller=new AbortController();
    const pending=backend._LoadBankEvent(10,controller.signal,selected);
    const rejected=assert.rejects(pending,{name:"AbortError"});
    const member=blue.resMan.GetResource(selected.selections[0].resource.GetFilePath()+"?mediaid=200");
    const shared=blue.resMan.Ready(member);
    controller.abort();release();await Promise.all([rejected,shared,blue.resMan.Wait()]);
    assert.equal((await member.GetByteView()).byteLength,media.length);
    assert.equal(plan().selections[0].mediaID,201);
    assert.ok(calls.every(call=>!call.signal.aborted));
});


test("a shared playable child cannot silently omit an ancestor on a second direct root",async t=>
{
    const bodies=files({props:[[0,-6]]});
    bodies["/audio/common.bnk"]=bank([entry(4,10,[2,...u32(11),...u32(13)]),
        entry(3,11,[3,4,...u32(30),0,0,0,4,...u32(0),...u32(0)]),
        entry(3,13,[3,4,...u32(20),0,0,0,4,...u32(0),...u32(0)])]);
    const {plan,backend}=await fixture(t,{bodies});
    assert.throws(()=>plan(),/Unsupported loaded bank playable ancestry/u);
    assert.equal(backend._bankSfxEngine._sequencePositions.size,0);
});

test("inherited authored root route qualifies all container alternatives before selection",async t=>
{
    const bodies=files();
    // Existing real bus reader shape: a root with no static/dynamic processing.
    const root=[...u32(0),...u32(0),0,0,0,...u32(0),0,...u16(0),...u32(0),0,
        ...u32(0),...f32(0),...u32(0),0,0,...u16(0),0,0];
    bodies["/audio/init.bnk"]=bank([entry(8,500,root)]);
    const tail=step().slice(base().length);
    bodies["/audio/container.bnk"]=bank([entry(5,30,[...base({bus:500}),...tail])]);
    const {plan,system,backend}=await fixture(t,{bodies,useSystem:true});
    const selected=plan().selections[0];
    assert.ok(selected.descriptor.busGraphRoute,"qualified actual route, not a dry pass");
    assert.deepEqual(selected.descriptor.busPathIds,["500"]);
    assert.ok(system._busMixer._buses.has("500"));
    assert.equal(plan().selections[0].mediaID,201);
    backend.UnloadBank("Init.bnk");
    assert.throws(()=>plan(),/Missing loaded bank object 500/u);
});


test("existing direct Sound scalar gains and pitch keep their prior range",async t=>
{
    const bodies=files();
    bodies["/audio/common.bnk"]=bank(event(10,20));
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{props:[[0,20],[1,3600]]}))],[200]);
    const {plan}=await fixture(t,{bodies});
    const d=plan().selections[0].descriptor;
    assert.equal(d.gain,10);assert.equal(d.playbackRate,8);
});


test("nested step containers and hierarchy-only intermediates inherit once",async t=>
{
    const bodies=files();
    bodies["/audio/container.bnk"]=bank([
        entry(5,30,step({children:[32],props:[[0,-3]]})),
        entry(7,40,[...base({parent:30,props:[[0,-1]]}),...u32(1),...u32(32)]),
        entry(5,32,step({children:[20,21],parent:40,props:[[0,-2]]})),
    ]);
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{parent:32,props:[[0,-6]]})),
        entry(2,21,sound(201,{parent:32,props:[[0,-6]]}))],[200,201]);
    const {plan}=await fixture(t,{bodies});
    const a=plan().selections[0],b=plan().selections[0];
    assert.equal(a.mediaID,200);assert.equal(b.mediaID,201);
    assert.ok(Math.abs(a.descriptor.gain-10**(-12/20))<1e-10);
    assert.ok(Math.abs(b.descriptor.gain-10**(-12/20))<1e-10);
});


test("parentless direct descriptor keeps raw filters and absent optional fields",async t=>
{
    const bodies=files();
    bodies["/audio/common.bnk"]=bank([...event(10,20),...event(12,21)]);
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{props:[[0,20],[1,3600],[2,150],[3,-10]]})),
        entry(2,21,sound(201))],[200,201]);
    const {plan}=await fixture(t,{bodies});
    assert.deepEqual(plan().selections[0].descriptor,{delayMs:0,fadeInMs:0,fadeCurve:4,spatial:false,
        gain:10,playbackRate:8,lowPass:150,highPass:-10});
    assert.deepEqual(plan(12).selections[0].descriptor,{delayMs:0,fadeInMs:0,fadeCurve:4,spatial:false});
});

test("mixed direct and container actions keep authored order and direct descriptor semantics",async t=>
{
    const bodies=files();
    bodies["/audio/common.bnk"]=bank([entry(4,10,[3,...u32(11),...u32(13),...u32(15)]),
        entry(3,11,[3,4,...u32(20),0,0,0,4,...u32(0),...u32(0)]),
        entry(3,13,[3,4,...u32(32),0,0,0,4,...u32(0),...u32(0)]),
        entry(3,15,[3,4,...u32(21),0,0,0,4,...u32(0),...u32(0)])]);
    bodies["/audio/container.bnk"]=bank([entry(5,32,step({children:[24]}))]);
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{props:[[1,3600]]})),
        entry(2,21,sound(201)),entry(2,24,sound(204,{parent:32}))],[200,201,204]);
    const {plan}=await fixture(t,{bodies});
    const selected=plan().selections;
    assert.deepEqual(selected.map(value=>value.mediaID),[200,204,201]);
    assert.deepEqual(selected[0].descriptor,{delayMs:0,fadeInMs:0,fadeCurve:4,spatial:false,playbackRate:8});
    assert.equal(selected[1].descriptor.actionIndex,1);
    assert.deepEqual(selected[2].descriptor,{delayMs:0,fadeInMs:0,fadeCurve:4,spatial:false});
});


for(const replacement of ["LoadBank","registration"])
test(`same-name ${replacement} clears outgoing container history only`,async t=>
{
    const {plan,backend,load}=await fixture(t);await load("Other.bnk");
    assert.equal(plan().selections[0].mediaID,200);assert.equal(plan(12).selections[0].mediaID,202);
    const old=backend._bankObjects.get("container.bnk");
    if(replacement==="LoadBank")await load("Container.bnk");
    else
    {
        const info=old.resource.GetBankInfo();
        backend._RegisterBank("Container.bnk",info.hirc,old.resource,info.bankVersion,info.globalSettings);
    }
    assert.notEqual(backend._bankObjects.get("container.bnk"),old);
    assert.equal(plan().selections[0].mediaID,200);
    assert.equal(plan(12).selections[0].mediaID,203);
});


test("bank Random repeat history belongs to the existing selector and posting object",async t=>
{
    const {plan,backend}=await fixture(t,{bodies:files({mode:0})});
    backend._bankSfxEngine._random=()=>0;
    assert.equal(plan().selections[0].mediaID,200);assert.equal(plan().selections[0].mediaID,201);
    assert.equal(plan(10,8).selections[0].mediaID,200);
    backend.UnregisterGameObj(7);backend.RegisterGameObj(7);
    assert.equal(plan().selections[0].mediaID,200);
    assert.equal(plan(10,8).selections[0].mediaID,201);
});


test("fully unparented child inherits traversal terms while a standalone direct post stays local",async t=>
{
    const bodies=files({props:[[0,-6]]});
    bodies["/audio/common.bnk"]=bank([...event(10,30),...event(14,20)]);
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200)),entry(2,21,sound(201))],[200,201]);
    const {plan}=await fixture(t,{bodies});
    assert.ok(Math.abs(plan().selections[0].descriptor.gain-10**(-6/20))<1e-10);
    assert.equal("gain" in plan(14).selections[0].descriptor,false);
});

// One-shot Switch fixtures use real NodeBase/tail bytes and the normal bank route.
const controlId = wwiseIdFromName;
const switchNode = ({children=[20,21],assignments=[[controlId("a"),[20]],[controlId("b"),[21]]],
    group=controlId("mode"),groupType=0,defaultValue=controlId("a"),continuous=false,parameters=[],props=[],parent=0}={}) => [
    ...base({props,parent}),groupType,...u32(group),...u32(defaultValue),Number(continuous),
    ...u32(children.length),...children.flatMap(u32),...u32(assignments.length),
    ...assignments.flatMap(([value,ids])=>[...u32(value),...u32(ids.length),...ids.flatMap(u32)]),
    ...u32(parameters.length),...parameters.flatMap(p=>[...u32(p.id),p.flags??0,p.mode??0,...u32(p.out??0),...u32(p.into??0)])];
function switchFiles(options={})
{
    const bodies=files();bodies["/audio/container.bnk"]=bank([entry(6,30,switchNode(options))]);return bodies;
}

test("bank Switch accepts named and ID controls without changing another object",async t=>
{
    const {backend,plan}=await fixture(t,{bodies:switchFiles()});
    backend.SetSwitch("mode","b",7);
    assert.equal(plan().selections[0].mediaID,201);
    assert.equal(plan(10,8).selections[0].mediaID,200);
    backend.SetSwitch(String(controlId("mode")),controlId("a"),7);
    assert.equal(plan().selections[0].mediaID,200);
    assert.equal(backend._objectSwitchValues.get(7).size,1);
    assert.equal(backend.GetSwitchValue(controlId("mode"),7),String(controlId("a")));
});

test("bank State Switch matches named values and retains public labels",async t=>
{
    const {backend,plan}=await fixture(t,{bodies:switchFiles({groupType:1})});
    backend.SetGlobalState("mode","b");
    assert.equal(plan().selections[0].mediaID,201);
    assert.equal(backend.GetGlobalState(controlId("mode")),"b");
    backend.SetGlobalState(controlId("mode"),controlId("a"));
    assert.equal(plan().selections[0].mediaID,200);
});

test("bank Switch parallel and empty assignments use transient disjoint graph keys",async t=>
{
    const {backend,plan}=await fixture(t,{bodies:switchFiles({assignments:[[controlId("a"),[20,21]],[controlId("b"),[]]]})});
    const p=plan();assert.deepEqual(p.selections.map(x=>x.mediaID),[200,201]);
    for (const [i,x] of p.selections.entries()) {
        assert.ok(x.descriptor.matchIds.includes("30"));assert.ok(x.descriptor.matchIds.includes(String(20+i)));
        assert.ok(x.descriptor.matchIds.some(id=>id.startsWith("switch:30:")));
    }
    assert.equal(backend._bankObjects.size,3);
    backend.SetSwitch("mode","b",7);assert.deepEqual(plan().selections,[]);
    backend.SetSwitch("mode","unknown",7);assert.equal(plan().selections.length,2);
});

test("bank Switch missing default is silence and stale parameter-only ID is not a dependency",async t=>
{
    const {plan}=await fixture(t,{bodies:switchFiles({defaultValue:123,parameters:[{id:999}]})});
    assert.deepEqual(plan().selections,[]);
});

test("bank zero-group empty Switch is silence",async t=>
{
    const {plan}=await fixture(t,{bodies:switchFiles({children:[],assignments:[],group:0,defaultValue:0})});
    assert.deepEqual(plan().selections,[]);
});

test("bank assignment-only late children are qualified without parent reparse",async t=>
{
    const {plan,backend,load,calls}=await fixture(t,{bodies:switchFiles({children:[]}),loadMedia:false});
    assert.throws(()=>plan(),/Missing loaded bank object/u);
    const old=backend._bankObjects.get("container.bnk"),count=calls.filter(x=>x.path==="/audio/container.bnk").length;
    await load("Media.bnk");assert.equal(plan().selections[0].mediaID,200);
    assert.equal(backend._bankObjects.get("container.bnk"),old);
    assert.equal(calls.filter(x=>x.path==="/audio/container.bnk").length,count);
});

test("bank Switch validates unselected alternatives before selection and route publication",async t=>
{
    const bodies=switchFiles({children:[20],assignments:[[controlId("a"),[20]],[controlId("b"),[999]]]});
    const {plan,backend}=await fixture(t,{bodies});
    assert.throws(()=>plan(),/Missing loaded bank object 999/u);
    assert.deepEqual(backend._bankSfxGraph.nodes,{});
});

test("bank step Switch refuses continuous validation and transition parameters",async t=>
{
    const {plan,backend}=await fixture(t,{bodies:switchFiles({continuous:true})});
    assert.throws(()=>plan(),/Unsupported loaded bank.*switch/u);
    const node=backend._bankObjects.get("container.bnk").sfxNodes.get(30);
    node.continuousValidation=false;node.parameters=[{firstOnly:false,continuePlayback:false,fadeInMs:1,fadeOutMs:0}];
    assert.throws(()=>plan(),/Unsupported loaded bank.*switch/u);
});

test("bank Switch nested inheritance is applied once, and parent0 remains valid",async t=>
{
    const bodies=switchFiles({props:[[0,-3]],children:[31],assignments:[[controlId("a"),[31]]]});
    bodies["/audio/container.bnk"]=bank([entry(6,30,switchNode({props:[[0,-3]],children:[31],assignments:[[controlId("a"),[31]]]})),
        entry(5,31,step({parent:30,children:[20],props:[[0,-2]]}))]);
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{parent:0,props:[[0,-1]]}))],[200]);
    const {plan}=await fixture(t,{bodies});
    assert.ok(Math.abs(plan().selections[0].descriptor.gain-10**(-6/20))<1e-10);
});

test("bank Switch assignment ancestry conflicts refuse before graph publication",async t=>
{
    const bodies=switchFiles({children:[]});
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{parent:21})),entry(2,21,sound(201))],[200,201]);
    const {plan,backend}=await fixture(t,{bodies});
    assert.throws(()=>plan(),/Unsupported loaded bank playable ancestry/u);
    assert.deepEqual(backend._bankSfxGraph.nodes,{});
});

test("bank Switch captures choice before pending decode and invalidates replacement",async t=>
{
    const {plan,backend,ctx,load}=await fixture(t,{bodies:switchFiles()});
    let release,started;const entered=new Promise(r=>started=r);ctx.decodeAudioData=()=>{started();return new Promise(r=>release=r);};
    const selected=plan();const pending=backend._LoadBankEvent(10,new AbortController().signal,selected);
    await blue.resMan.Wait();await entered;
    backend.SetSwitch("mode","b",7);release({duration:1});
    assert.equal((await pending).voices[0].matchIds.includes("20"),true);
    const stale=plan();await load("Container.bnk");
    await assert.rejects(backend._LoadBankEvent(10,new AbortController().signal,stale),/registration changed/u);
});

test("mixed direct and Switch actions preserve order, raw direct values and omissions",async t=>
{
    const bodies=switchFiles({children:[24],assignments:[[controlId("a"),[24]]]});
    bodies["/audio/common.bnk"]=bank([entry(4,10,[3,...u32(11),...u32(13),...u32(15)]),
        entry(3,11,[3,4,...u32(20),0,0,0,4,...u32(0),...u32(0)]),
        entry(3,13,[3,4,...u32(30),0,0,0,4,...u32(0),...u32(0)]),
        entry(3,15,[3,4,...u32(21),0,0,0,4,...u32(0),...u32(0)])]);
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{props:[[1,3600],[2,150],[3,-10]]})),
        entry(2,21,sound(201)),entry(2,24,sound(204,{parent:30}))],[200,201,204]);
    const {plan}=await fixture(t,{bodies});const result=plan().selections;
    assert.deepEqual(result.map(x=>x.mediaID),[200,204,201]);
    assert.deepEqual(result[0].descriptor,{delayMs:0,fadeInMs:0,fadeCurve:4,spatial:false,playbackRate:8,lowPass:150,highPass:-10});
    assert.equal(result[1].descriptor.actionIndex,1);
    assert.deepEqual(result[2].descriptor,{delayMs:0,fadeInMs:0,fadeCurve:4,spatial:false});
});

test("unselected Switch cycle refuses without consuming a sibling Sequence choice",async t=>
{
    const bodies=switchFiles({children:[20],assignments:[[controlId("a"),[20]],[controlId("b"),[30]]]});
    bodies["/audio/common.bnk"]=bank([entry(4,10,[2,...u32(11),...u32(15)]),
        entry(3,11,[3,4,...u32(31),0,0,0,4,...u32(0),...u32(0)]),
        entry(3,15,[3,4,...u32(30),0,0,0,4,...u32(0),...u32(0)]),...event(12,31)]);
    const {plan,load,backend}=await fixture(t,{bodies});await load("Other.bnk");
    assert.throws(()=>plan(),/container cycle/u);
    assert.deepEqual(backend._bankSfxGraph.nodes,{});
    assert.equal(plan(12).selections[0].mediaID,202);
});

for (const form of ["empty case","missing default","empty switch"])
test(`normal Switch PostEvent completes ${form} once without a voice`,async t=>
{
    const options=form==="empty case" ? {assignments:[[controlId("a"),[]]]}
        : form==="missing default" ? {defaultValue:123}
        : {children:[],assignments:[],group:0,defaultValue:0};
    const {backend,ctx}=await fixture(t,{bodies:switchFiles(options)});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"silence");assert.ok(id>0);
    for(let n=0;n<40&&backend._playing.has(id);n++){
        await blue.resMan.Wait();await new Promise(r=>setImmediate(r));
    }
    assert.equal(backend._playing.has(id),false);assert.equal(ctx.sources.length,0);assert.equal(finished,1);
    backend.RenderAudio();await new Promise(r=>setImmediate(r));assert.equal(finished,1);
});

test("normal multi-child Switch PostEvent finishes after both realized sources",async t=>
{
    const {backend,ctx}=await fixture(t,{bodies:switchFiles({assignments:[[controlId("a"),[20,21]]]})});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"parallel");
    for(let n=0;n<40&&!backend._playing.get(id)?.loaded;n++){
        await blue.resMan.Wait();await new Promise(r=>setImmediate(r));
    }
    assert.equal(ctx.sources.length,2);assert.ok(ctx.sources.every(source=>source.started));
    assert.equal(finished,0);ctx.sources[0].onended();assert.equal(finished,0);assert.equal(backend._playing.has(id),true);
    ctx.sources[1].onended();assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
});


const LAYER_PARAMETER=wwiseIdFromName("layer_blend");
function layer({children=[20,21],controlId=LAYER_PARAMETER,controlType=0,continuous=false,
    associations=[[20,[[0,1,4],[1,0,4]]],[21,[[0,0,4],[1,1,4]]]],props=[],initial=[]}={})
{
    return [...base({props}),...u32(children.length),...children.flatMap(u32),...u32(1),...u32(700),
        ...u16(initial.length),...initial.flat(),...u32(controlId),controlType,...u32(associations.length),
        ...associations.flatMap(([id,points])=>[...u32(id),...u32(points.length),...points.flatMap(([x,y,i])=>[...f32(x),...f32(y),...u32(i)])]),
        continuous?1:0];
}
function layerSettings(rows=[{id:LAYER_PARAMETER,defaultValue:0.25}])
{
    return chunk("STMG",[0,0,...f32(-96),0,0,0,0,...u32(0),...u32(0),...u32(rows.length),
        ...rows.flatMap(row=>[...u32(row.id),...f32(row.defaultValue),...u32(row.rampType??0),
            ...f32(row.rampUp??0),...f32(row.rampDown??0),row.builtInParameter??0]),...u32(0)]);
}
function layerFiles(options={},rows=undefined)
{
    const bodies=files();
    bodies["/audio/container.bnk"]=bank([entry(9,30,layer(options))]);
    bodies["/audio/settings.bnk"]=Uint8Array.from([...header,...layerSettings(rows)]);
    return bodies;
}
async function layerSettle(backend,id)
{
    for(let n=0;n<40;n++){
        await blue.resMan.Wait();await new Promise(r=>setImmediate(r));
        const record=backend._playing.get(id);if(!record||record.loaded)return record;
    }assert.fail("Layer post did not settle");
}
const layerPost=(backend,obj=7)=>backend.PostEvent(10,obj,0,{EventFinishedCallback(){}},"layer");
test("Layer normal banks use authored default and live object/global gain without a bus",async t=>
{
    const {backend,ctx,load,calls}=await fixture(t,{bodies:layerFiles()});await load("Settings.bnk");
    const record=await layerSettle(backend,layerPost(backend));
    assert.ok(record?.loaded);assert.equal(record.voices.length,2);assert.equal(ctx.sources.length,2);
    assert.equal(record.voices[0].gain.gain.value,0.75);assert.equal(record.voices[1].gain.gain.value,0.25);
    assert.equal(backend._globalRtpcValues.size,0);assert.equal(backend._objectRtpcValues.size,0);
    const before=calls.length;
    backend.SetGlobalRTPCValue("layer_blend",1);
    assert.equal(record.voices[0].gain.gain.value,0);assert.equal(record.voices[1].gain.gain.value,1);
    backend.SetRTPCValue(String(LAYER_PARAMETER),0,7);
    assert.equal(record.voices[0].gain.gain.value,1);assert.equal(record.voices[1].gain.gain.value,0);
    backend.SetRTPCValue("layer_blend",0.5,7);
    assert.equal(record.voices[0].gain.gain.value,0.5);assert.equal(record.voices[1].gain.gain.value,0.5);
    assert.equal(calls.length,before);assert.equal(ctx.sources.length,2);
});
test("Layer rejects duplicate STMG rows in one bank before selection",async t=>
{
    const rows=[{id:LAYER_PARAMETER,defaultValue:0.25},{id:LAYER_PARAMETER,defaultValue:0.75}];
    const {plan,load,backend}=await fixture(t,{bodies:layerFiles({},rows)});await load("Settings.bnk");
    assert.throws(()=>plan(),/Ambiguous loaded bank settings/u);
    assert.equal(backend._bankSfxEngine._sequencePositions.size,0);
});

function layerBus(parameter=LAYER_PARAMETER)
{
    return [...u32(0),...u32(0),0,0,0,...u32(0),0,...u16(0),...u32(0),0,
        ...u32(0),...f32(0),...u32(0),0,0,...u16(1),...u32(parameter),0,2,4,...u32(400),2,...u16(2),
        ...f32(0),...f32(-1),...u32(4),...f32(1),...f32(0),...u32(4),0,0];
}
for(const duplicate of [false,true])
test(`existing bus default lookup ${duplicate?"rejects duplicate rows":"retains valid authored default"}`,async t=>
{
    const bodies=files();
    const rows=[{id:LAYER_PARAMETER,defaultValue:0.5}];
    if(duplicate)rows.push({id:LAYER_PARAMETER,defaultValue:0.75});
    bodies["/audio/init.bnk"]=Uint8Array.from([...bank([entry(8,500,layerBus())]),...layerSettings(rows)]);
    bodies["/audio/container.bnk"]=bank([entry(5,30,[...base({bus:500}),...step().slice(base().length)])]);
    const {plan,system,backend}=await fixture(t,{bodies,useSystem:true});
    if(duplicate){
        assert.throws(()=>plan(),/Ambiguous loaded bank settings/u);
        assert.equal(backend._bankSfxEngine._sequencePositions.size,0);
        assert.equal(system._busMixer._buses.size,0);
    }else{
        assert.ok(plan().selections[0].descriptor.busGraphRoute);
        assert.ok(Math.abs(system._busMixer._buses.get("500").busGain.gain.value-0.5)<1e-6);
        assert.equal(backend._globalRtpcValues.size,0);
    }
});


test("Layer late child registration preserves parsed parent and named prewrites",async t=>
{
    const {backend,load,plan,calls}=await fixture(t,{bodies:layerFiles(),loadMedia:false});await load("Settings.bnk");
    const parent=backend._bankObjects.get("container.bnk");
    assert.ok(parent.sfxNodes.has(30));assert.throws(()=>plan(),/Missing loaded bank object 20/u);
    const before=calls.filter(value=>value.path==="/audio/container.bnk").length;
    backend.SetGlobalRTPCValue("layer_blend",0.8);backend.SetRTPCValue("layer_blend",0.4,7);
    await load("Media.bnk");
    assert.equal(backend._bankObjects.get("container.bnk"),parent);
    assert.equal(calls.filter(value=>value.path==="/audio/container.bnk").length,before);
    const record=await layerSettle(backend,layerPost(backend));
    assert.ok(Math.abs(record.voices[0].gain.gain.value-0.6)<1e-10);
    assert.equal(record.voices[1].gain.gain.value,0.4);
});
test("Layer decode retains original selection controls and responds to pending updates",async t=>
{
    const {backend,ctx,load}=await fixture(t,{bodies:layerFiles()});await load("Settings.bnk");
    let release;const gate=new Promise(resolve=>{release=resolve;});t.after(()=>release());let decoded=0;
    ctx.decodeAudioData=async()=>{decoded++;await gate;return {duration:1,sampleRate:48000,numberOfChannels:1};};
    const id=layerPost(backend);
    for(let n=0;n<40&&decoded<2;n++){await blue.resMan.Wait();await new Promise(r=>setImmediate(r));}
    assert.equal(decoded,2);assert.equal(ctx.sources.length,0);
    backend.SetRTPCValue("layer_blend",0.9,7);release();
    const record=await layerSettle(backend,id);
    assert.ok(Math.abs(record.voices[0].gain.gain.value-0.1)<1e-10);
    assert.equal(record.voices[1].gain.gain.value,0.9);assert.equal(decoded,2);
});
test("Layer simultaneous objects and later working graphs retain independent live curves",async t=>
{
    const {backend,load,plan,ctx}=await fixture(t,{bodies:layerFiles()});await load("Settings.bnk");
    backend.RegisterGameObj(8);backend.SetRTPCValue(LAYER_PARAMETER,0.2,7);backend.SetRTPCValue("layer_blend",0.7,8);
    const a=await layerSettle(backend,layerPost(backend,7)),b=await layerSettle(backend,layerPost(backend,8));
    await load("Other.bnk");assert.equal(plan(12).selections.length,1);
    backend.SetRTPCValue("layer_blend",0.3,7);
    assert.equal(a.voices[1].gain.gain.value,0.3);assert.equal(b.voices[1].gain.gain.value,0.7);
    assert.equal(ctx.sources.length,4);
});
test("Layer physical voices retain retired object value during object ID reuse",async t=>
{
    const {backend,load,ctx}=await fixture(t,{bodies:layerFiles()});await load("Settings.bnk");
    backend.SetRTPCValue("layer_blend",0.4,7);
    const a=await layerSettle(backend,layerPost(backend));
    backend.UnregisterGameObj(7);backend.RegisterGameObj(7);backend.SetRTPCValue(LAYER_PARAMETER,0.8,7);
    const b=await layerSettle(backend,layerPost(backend));backend.SetGlobalRTPCValue("layer_blend",0.9);
    assert.equal(a.voices[1].gain.gain.value,0.4);assert.equal(b.voices[1].gain.gain.value,0.8);
    assert.equal(ctx.sources.length,4);assert.ok(ctx.sources.every(source=>source.stops===0));
});
for(const dependency of ["Settings.bnk","Container.bnk","Media.bnk"])
test(`Layer pending ${dependency} replacement rejects old plan while active voices keep data`,async t=>
{
    const {backend,plan,load,ctx}=await fixture(t,{bodies:layerFiles()});await load("Settings.bnk");
    const active=await layerSettle(backend,layerPost(backend));const selected=plan();
    backend.UnloadBank(dependency);await load(dependency);
    await assert.rejects(backend._LoadBankEvent(10,new AbortController().signal,selected),/registration changed/u);
    backend.SetRTPCValue("layer_blend",0.6,7);
    assert.equal(active.voices[1].gain.gain.value,0.6);assert.equal(ctx.sources.length,2);
    assert.ok(ctx.sources.every(source=>source.stops===0));
});
for(const [label,options,rows,pattern] of [
    ["missing default",{},[],/Missing loaded bank settings/u],
    ["ramp",{},[{id:LAYER_PARAMETER,defaultValue:0.5,rampType:1}],/Unsupported or missing loaded bank parameter/u],
    ["built in",{},[{id:LAYER_PARAMETER,defaultValue:0.5,builtInParameter:1}],/Unsupported or missing loaded bank parameter/u],
    ["control type",{controlType:1},undefined,/Unsupported loaded bank Layer/u],
    ["Continuous",{continuous:true},undefined,/Unsupported loaded bank Layer/u],
    ["InitialRTPC",{initial:[[...u32(LAYER_PARAMETER),0,2,0,...u32(800),0,...u16(0)]]},undefined,/Unsupported loaded bank Layer/u],
    ["unordered curve",{associations:[[20,[[1,0,4],[0,1,4]]]]},undefined,/Invalid loaded bank Layer curve/u],
    ["gain outside range",{associations:[[20,[[0,0,4],[1,2,4]]]]},undefined,/Invalid loaded bank Layer curve/u],
])
test(`Layer ${label} refuses before consuming sibling sequence or installing graph`,async t=>
{
    const {backend,plan,load}=await fixture(t,{bodies:layerFiles(options,rows)});await load("Settings.bnk");
    const previous=backend._bankSfxGraph.nodes;
    assert.throws(()=>plan(),pattern);
    assert.equal(backend._bankSfxGraph.nodes,previous);assert.equal(backend._bankSfxEngine._sequencePositions.size,0);
});
test("Layer definition in two loaded banks is ambiguous",async t=>
{
    const bodies=layerFiles();bodies["/audio/duplicate.bnk"]=bodies["/audio/settings.bnk"];
    const {plan,load}=await fixture(t,{bodies});await load("Settings.bnk");await load("Duplicate.bnk");
    assert.throws(()=>plan(),/Ambiguous loaded bank settings/u);
});
test("Layer empty associations remain ordinary parallel without authored parameter data",async t=>
{
    const {backend,ctx}=await fixture(t,{bodies:layerFiles({associations:[[20,[]]]},[])});
    const record=await layerSettle(backend,layerPost(backend));
    assert.equal(record.voices.length,2);assert.ok(record.voices.every(voice=>voice.gain.gain.value===1));
    assert.equal(ctx.sources.length,2);
});
test("Layer edge gain does not leak into direct sibling and preserves hierarchy once",async t=>
{
    const bodies=layerFiles({props:[[0,-6],[1,300]]});
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{props:[[0,-6],[1,300]]})),
        entry(2,21,sound(201))],[200,201]);
    bodies["/audio/common.bnk"]=bank([entry(4,10,[2,...u32(11),...u32(13)]),
        entry(3,11,[3,4,...u32(20),0,0,0,4,...u32(0),...u32(0)]),
        entry(3,13,[3,4,...u32(30),0,0,0,4,...u32(0),...u32(0)])]);
    const {backend,plan,load}=await fixture(t,{bodies});await load("Settings.bnk");
    const selected=plan();const direct=selected.selections[0].descriptor;
    assert.deepEqual(direct,{delayMs:0,fadeInMs:0,fadeCurve:4,spatial:false,gain:10**(-6/20),playbackRate:2**(300/1200)});
    const leaf=selected.selections[1].leaf;assert.equal(leaf.actionIndex,1);
    const record=await layerSettle(backend,layerPost(backend));
    assert.equal(record.voices.length,3);
    assert.ok(Math.abs(record.voices[1].gain.gain.value-0.75*10**(-12/20))<1e-10);
    assert.ok(Math.abs(record.voices[1].playbackRate-2**(600/1200))<1e-10);
    backend.SetRTPCValue("layer_blend",1,7);
    assert.ok(Math.abs(record.voices[0].gain.gain.value-10**(-6/20))<1e-10);
    assert.equal(record.voices[1].gain.gain.value,0);
});
test("Layer qualified physical route survives descriptor projection without double bus gain",async t=>
{
    const bodies=layerFiles({props:[[0,-6]]});
    bodies["/audio/init.bnk"]=Uint8Array.from([...bank([entry(8,500,layerBus())]),...layerSettings([{id:LAYER_PARAMETER,defaultValue:0.5}])]);
    bodies["/audio/container.bnk"]=bank([entry(9,30,[...base({bus:500,props:[[0,-6]]}),...layer().slice(base().length)])]);
    const {backend,system}=await fixture(t,{bodies,useSystem:true});
    const record=await layerSettle(backend,layerPost(backend));
    assert.equal(record.voices.length,2);
    for(const voice of record.voices){
        assert.ok(voice.busGraphRoute);assert.equal(voice.sharedBusFaders,true);
        assert.ok(Math.abs(voice.gain.gain.value-0.5*10**(-6/20))<1e-10);
    }
    assert.ok(Math.abs(system._busMixer._buses.get("500").busGain.gain.value-0.5)<1e-6);
});

test("Layer preserves existing non-decreasing gain-curve x contract",async t=>
{
    const {plan,load}=await fixture(t,{bodies:layerFiles({associations:[[20,[[0,0,4],[0.5,0.4,4],[0.5,0.6,4],[1,1,4]]]]})});
    await load("Settings.bnk");
    const selected=plan().selections[0];
    assert.deepEqual(selected.leaf.gainCurves[0].points.map(point=>point.x),[0,0.5,0.5,1]);
});


test("multiple non-direct Play roots remain separate ordered operations",async t=>
{
    const bodies=files();
    bodies["/audio/common.bnk"]=bank([entry(4,10,[2,...u32(11),...u32(13)]),
        entry(3,11,[3,4,...u32(30),0,0,0,4,...u32(0),...u32(0)]),
        entry(3,13,[3,4,...u32(31),0,0,0,4,...u32(0),...u32(0)])]);
    const {plan,load}=await fixture(t,{bodies});await load("Other.bnk");
    assert.deepEqual(plan().selections.map(value=>value.mediaID),[200,202]);
    assert.deepEqual(plan().selections.map(value=>value.mediaID),[201,203]);
});
test("normal bank Continuous sequence advances on completion through existing program slots",async t=>
{
    const {backend,ctx}=await fixture(t,{bodies:files({flags:10})});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"continuous");
    const record=await layerSettle(backend,id);
    assert.ok(record?.sfxProgram);assert.equal(ctx.sources.length,1);assert.equal(finished,0);
    ctx.currentTime=1;ctx.sources[0].onended();
    for(let n=0;n<40&&ctx.sources.length<2;n++){await blue.resMan.Wait();await new Promise(r=>setImmediate(r));}
    assert.equal(ctx.sources.length,2);assert.equal(finished,0);
    ctx.currentTime=2;ctx.sources[1].onended();
    await new Promise(r=>setImmediate(r));
    assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
});

async function waitForSources(ctx,count)
{
    for(let n=0;n<40&&ctx.sources.length<count;n++){await blue.resMan.Wait();await new Promise(r=>setImmediate(r));}
    assert.equal(ctx.sources.length,count);
}
test("mixed direct static and Continuous roots keep all slot identities and complete once",async t=>
{
    const bodies=files();
    bodies["/audio/common.bnk"]=bank([entry(4,10,[4,...[11,13,15,17].flatMap(u32)]),
        ...[20,31,30,21].map((target,i)=>entry(3,[11,13,15,17][i],[3,4,...u32(target),0,0,0,4,...u32(0),...u32(0)]))]);
    bodies["/audio/container.bnk"]=bank([entry(5,30,step({children:[24,25],flags:10})),entry(5,31,step({children:[22,23]}))]);
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{props:[[0,60],[1,3600]]})),entry(2,21,sound(201)),
        entry(2,22,sound(202,{parent:31})),entry(2,23,sound(203,{parent:31})),
        entry(2,24,sound(204,{parent:30})),entry(2,25,sound(205,{parent:30}))],[200,201,202,203,204,205]);
    const {backend,ctx}=await fixture(t,{bodies});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"mixed");
    const record=await layerSettle(backend,id);
    assert.equal(record.programSlots.size,4);assert.equal(ctx.sources.length,4);
    assert.deepEqual(record.voices.map(v=>v.programSlotId),["0:0","1:0","2:c0","3:0"]);
    assert.equal(record.voices[0].getGain(),1000);assert.equal(record.voices[0].playbackRate,8);
    assert.equal(record.programSlots.get("2:c0").continuation.actionIndex,2);
    ctx.currentTime=1;
    for(const source of [...ctx.sources])source.onended();
    await waitForSources(ctx,5);assert.equal(finished,0);
    const last=record.voices.find(v=>v.source===ctx.sources[4]);
    assert.equal(last.programSlotId,"2:c0");assert.equal(last.programBatchId,"2:c0:b1");
    ctx.currentTime=2;ctx.sources[4].onended();await new Promise(r=>setImmediate(r));
    assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
});
test("fixed Continuous delay uses the existing context completion boundary",async t=>
{
    const {backend,ctx}=await fixture(t,{bodies:files({flags:10,transitionMode:3,transitionMs:125})});
    const record=await layerSettle(backend,layerPost(backend));
    ctx.currentTime=3;ctx.sources[0].onended();await waitForSources(ctx,2);
    const next=record.voices.find(v=>v.source===ctx.sources[1]);
    assert.equal(next.startContextTime,3.125);
});
test("infinite completion traversal stops once and reset=true starts a new playlist",async t=>
{
    const {backend,ctx}=await fixture(t,{bodies:files({flags:10,loopCount:0})});let finished=0;
    const post=()=>backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"infinite");
    const first=post();await layerSettle(backend,first);
    ctx.currentTime=1;ctx.sources[0].onended();await waitForSources(ctx,2);
    ctx.currentTime=2;ctx.sources[1].onended();await waitForSources(ctx,3);
    backend.ExecuteActionOnPlayingID("stop",first,0);await new Promise(r=>setImmediate(r));
    assert.equal(finished,1);assert.equal(backend._playing.has(first),false);
    const second=post();const record=await layerSettle(backend,second);
    assert.equal(record.bankPlan.selections[0].mediaID,200);assert.equal(ctx.sources.length,4);
    backend.ExecuteActionOnPlayingID("stop",second,0);assert.equal(finished,2);
});
for(const [label,options] of [
    ["reset disabled",{flags:8}], ["crossfade modulation",{flags:10,transitionMode:1,transitionMin:1}],
    ["trigger rate modulation",{flags:10,transitionMode:5,transitionMs:100,transitionMin:1}], ["reverse",{flags:14}],
    ["loop modulation",{flags:10,loopMin:1}], ["delay modulation",{flags:10,transitionMode:3,transitionMin:1}],
    ["negative delay",{flags:10,transitionMode:3,transitionMs:-1}], ["large loop count",{flags:10,loopCount:32768}],
])test(`bank Continuous ${label} refuses before graph publication`,async t=>
{
    const {backend,plan}=await fixture(t,{bodies:files(options)});const nodes=backend._bankSfxGraph.nodes;
    assert.throws(()=>plan(),/Unsupported loaded bank/u);assert.equal(backend._bankSfxGraph.nodes,nodes);
    assert.equal(backend._bankSfxEngine._sequencePositions.size,0);
});
test("unselected nested Continuous is refused before any selection",async t=>
{
    const bodies=files({flags:10,children:[20,31]});
    bodies["/audio/container.bnk"]=bank([entry(5,30,step({flags:10,children:[20,31]})),
        entry(5,31,step({flags:10,parent:30,children:[21]}))]);
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{parent:30})),entry(2,21,sound(201,{parent:31}))],[200,201]);
    const {plan,backend}=await fixture(t,{bodies});assert.throws(()=>plan(),/Nested loaded bank Continuous/u);
    assert.equal(backend._bankSfxEngine._sequencePositions.size,0);
});
for(const replacement of [false,true])
test(`Continuous invalidation before selection preserves token cursor (${replacement})`,async t=>
{
    const {backend,ctx,load}=await fixture(t,{bodies:files({flags:10})});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"invalidated");
    const record=await layerSettle(backend,id),token=[...record.programSlots.values()][0].continuation;
    const position=token.sequencePosition;
    backend.UnloadBank("Container.bnk");if(replacement)await load("Container.bnk");
    ctx.currentTime=1;ctx.sources[0].onended();await new Promise(r=>setImmediate(r));
    assert.equal(token.sequencePosition,position);assert.equal(ctx.sources.length,1);
    assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
});
test("two bank posts keep captured tables after unrelated graph replacement",async t=>
{
    const {backend,ctx,load,plan}=await fixture(t,{bodies:files({flags:10})});backend.RegisterGameObj(8);
    const a=await layerSettle(backend,layerPost(backend,7)),b=await layerSettle(backend,layerPost(backend,8));
    await load("Other.bnk");assert.equal(plan(12).selections[0].mediaID,202);
    ctx.currentTime=1;ctx.sources[0].onended();ctx.sources[1].onended();await waitForSources(ctx,4);
    assert.ok(a.programSlots.get("0:c0").exhausted);assert.ok(b.programSlots.get("0:c0").exhausted);
    assert.notEqual(a.bankPlan,b.bankPlan);assert.notEqual(a.bankPlan.program[0].continuations[0].token.nodes,b.bankPlan.program[0].continuations[0].token.nodes);
});
for(const stop of [false,true])
test(`pending successor cannot publish after ${stop?"Stop":"bank replacement"}`,async t=>
{
    const {backend,ctx,load,calls}=await fixture(t,{bodies:files({flags:10})});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"pending");
    await layerSettle(backend,id);
    let release;const gate=new Promise(r=>release=r);t.after(()=>release());let entered=false;
    ctx.decodeAudioData=async()=>{entered=true;await gate;return {duration:1,sampleRate:48000,numberOfChannels:1};};
    ctx.currentTime=1;ctx.sources[0].onended();
    for(let n=0;n<40&&!entered;n++){await blue.resMan.Wait();await new Promise(r=>setImmediate(r));}
    assert.equal(entered,true);
    if(stop)backend.ExecuteActionOnPlayingID("stop",id,0);else {backend.UnloadBank("Container.bnk");await load("Container.bnk");}
    release();for(let n=0;n<5;n++)await new Promise(r=>setImmediate(r));
    assert.equal(ctx.sources.length,1);assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
    assert.ok(calls.every(c=>!c.signal?.aborted));
});
test("bank identity is checked again between decode return and successor realization",async t=>
{
    const {backend,ctx}=await fixture(t,{bodies:files({flags:10})});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"settlement");
    await layerSettle(backend,id);
    const original=backend._LoadBankEvent;
    backend._LoadBankEvent=async function(...args){const result=await original.apply(this,args);this.UnloadBank("Container.bnk");return result;};
    ctx.currentTime=1;ctx.sources[0].onended();
    for(let n=0;n<10;n++){await blue.resMan.Wait();await new Promise(r=>setImmediate(r));}
    assert.equal(ctx.sources.length,1);assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
});
test("unregistered reused object does not advance its old bank token",async t=>
{
    const {backend,ctx}=await fixture(t,{bodies:files({flags:10})});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"retired");await layerSettle(backend,id);
    backend.UnregisterGameObj(7);backend.RegisterGameObj(7);
    assert.equal(ctx.sources[0].stops,0);ctx.currentTime=1;ctx.sources[0].onended();
    await new Promise(r=>setImmediate(r));assert.equal(ctx.sources.length,1);assert.equal(finished,1);
});


test("Continuous Layer batch keeps live gains and waits for every leaf before advancing",async t=>
{
    const bodies=files();
    bodies["/audio/container.bnk"]=bank([entry(5,30,step({children:[32,22],flags:10})),entry(9,32,layer())]);
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{parent:32})),entry(2,21,sound(201,{parent:32})),
        entry(2,22,sound(202,{parent:30}))],[200,201,202]);
    bodies["/audio/settings.bnk"]=Uint8Array.from([...header,...layerSettings()]);
    const {backend,ctx,load}=await fixture(t,{bodies});await load("Settings.bnk");let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"continuous_layer");
    const record=await layerSettle(backend,id);
    assert.deepEqual(record.voices.map(v=>v.programSlotId),["0:c0","0:c0"]);
    assert.deepEqual(record.voices.map(v=>v.gain.gain.value),[0.75,0.25]);
    backend.SetRTPCValue("layer_blend",0.6,7);
    assert.deepEqual(record.voices.map(v=>v.gain.gain.value),[0.4,0.6]);
    ctx.currentTime=1;ctx.sources[0].onended();await new Promise(r=>setImmediate(r));
    assert.equal(ctx.sources.length,2);assert.equal(finished,0);
    ctx.sources[1].onended();await waitForSources(ctx,3);
    assert.equal(record.voices.find(v=>v.source===ctx.sources[2]).programBatchId,"0:c0:b1");
    ctx.currentTime=2;ctx.sources[2].onended();await new Promise(r=>setImmediate(r));
    assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
});

test("empty successor exhausts its Continuous slot without a pending record",async t=>
{
    const bodies=files();
    bodies["/audio/container.bnk"]=bank([entry(5,30,step({children:[20,32,21],flags:10})),
        entry(6,32,switchNode({children:[],assignments:[],group:0,defaultValue:0,parent:30}))]);
    const {backend,ctx,plan}=await fixture(t,{bodies});let finished=0;
    assert.equal(plan().selections[0].mediaID,200);
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"empty_successor");
    await layerSettle(backend,id);ctx.currentTime=1;ctx.sources[0].onended();
    for(let n=0;n<5;n++)await new Promise(r=>setImmediate(r));
    assert.equal(ctx.sources.length,1);assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
    backend.RenderAudio();assert.equal(finished,1);
});

test("Term settles pending Continuous media without publishing or aborting shared acquisition",async t=>
{
    const {backend,ctx,calls}=await fixture(t,{bodies:files({flags:10})});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"term_pending");
    await layerSettle(backend,id);
    let release;const gate=new Promise(r=>release=r);t.after(()=>release());let entered=false;
    ctx.decodeAudioData=async()=>{entered=true;await gate;return {duration:1,sampleRate:48000,numberOfChannels:1};};
    ctx.currentTime=1;ctx.sources[0].onended();
    for(let n=0;n<40&&!entered;n++){await blue.resMan.Wait();await new Promise(r=>setImmediate(r));}
    assert.equal(entered,true);backend.Term();release();
    for(let n=0;n<5;n++)await new Promise(r=>setImmediate(r));
    assert.equal(ctx.sources.length,1);assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
    assert.ok(calls.every(c=>!c.signal?.aborted));
});


function triggerFiles(options={})
{
    const bodies=files({children:[20,21,22],flags:10,transitionMode:5,transitionMs:100,...options});
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{parent:30})),entry(2,21,sound(201,{parent:30})),
        entry(2,22,sound(202,{parent:30}))],[200,201,202]);
    return bodies;
}

test("normal bank Trigger Rate overlaps finite batches and completes after all tails",async t=>
{
    const {backend,ctx,plan}=await fixture(t,{bodies:triggerFiles()});let finished=0;
    assert.equal(plan().program[0].continuations[0].advance,"trigger-rate");
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"trigger");
    const record=await layerSettle(backend,id);
    ctx.currentTime=0.1;backend.RenderAudio();await waitForSources(ctx,2);
    ctx.currentTime=0.2;backend.RenderAudio();await waitForSources(ctx,3);
    assert.deepEqual(record.voices.map(v=>v.programBatchId),["0:c0:b0","0:c0:b1","0:c0:b2"]);
    assert.equal(ctx.sources[0].stops,0);assert.equal(finished,0);
    ctx.currentTime=2;ctx.sources[0].onended();ctx.sources[2].onended();
    assert.equal(finished,0);ctx.sources[1].onended();await new Promise(r=>setImmediate(r));
    assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
});

test("zero bank Trigger Rate interval issues only one batch per render",async t=>
{
    const {backend,ctx,plan}=await fixture(t,{bodies:triggerFiles({loopCount:0,transitionMs:0})});let finished=0;
    assert.equal(plan().program[0].continuations[0].delayMs,0);
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"zero_trigger");
    const record=await layerSettle(backend,id);assert.equal(ctx.sources.length,1);
    backend.RenderAudio();assert.equal(record.programSlots.get("0:c0").batches.size,2);await waitForSources(ctx,2);
    await new Promise(r=>setImmediate(r));assert.equal(ctx.sources.length,2);
    backend.RenderAudio();assert.equal(record.programSlots.get("0:c0").batches.size,3);await waitForSources(ctx,3);
    backend.ExecuteActionOnPlayingID("stop",id,0);assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
});


async function waitForTrigger(predicate)
{
    for(let n=0;n<40&&!predicate();n++){await blue.resMan.Wait();await new Promise(r=>setImmediate(r));}
    assert.equal(predicate(),true);
}

test("mixed Trigger batches retain action prefixes and independent signals when decode resolves backwards",async t=>
{
    const bodies=triggerFiles();
    bodies["/audio/common.bnk"]=bank([entry(4,10,[3,...[11,13,15].flatMap(u32)]),
        ...[23,30,24].map((id,i)=>entry(3,[11,13,15][i],[3,4,...u32(id),0,0,0,4,...u32(0),...u32(0)]))]);
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{parent:30})),entry(2,21,sound(201,{parent:30})),
        entry(2,22,sound(202,{parent:30})),entry(2,23,sound(203,{props:[[1,3600]]})),entry(2,24,sound(204))],[200,201,202,203,204]);
    const {backend,ctx}=await fixture(t,{bodies});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"mixed_trigger");
    const record=await layerSettle(backend,id);assert.equal(record.voices[0].playbackRate,8);
    const pending=[],signals=[];t.after(()=>pending.forEach(p=>p.release()));
    ctx.decodeAudioData=()=>new Promise(resolve=>pending.push({release:()=>resolve({duration:1,sampleRate:48000,numberOfChannels:1})}));
    const original=backend._LoadBankEvent;
    backend._LoadBankEvent=function(...args){signals.push(args[1]);return original.apply(this,args);};
    ctx.currentTime=0.1;backend.RenderAudio();ctx.currentTime=0.2;backend.RenderAudio();
    await waitForTrigger(()=>pending.length===2);
    const slot=record.programSlots.get("1:c0");
    assert.notEqual(signals[0],signals[1]);
    assert.equal(signals[0],slot.batches.get("1:c0:b1").controller.signal);
    assert.equal(signals[1],slot.batches.get("1:c0:b2").controller.signal);
    pending[1].release();await waitForSources(ctx,4);pending[0].release();await waitForSources(ctx,5);
    assert.deepEqual(record.voices.map(v=>v.programSlotId),["0:0","1:c0","2:0","1:c0","1:c0"]);
    assert.deepEqual(record.voices.slice(3).map(v=>v.programBatchId),["1:c0:b2","1:c0:b1"]);
    assert.ok(signals.every(signal=>!signal.aborted));assert.equal(finished,0);
    ctx.currentTime=3;for(const source of [...ctx.sources])source.onended();
    assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
});

test("late Trigger pump advances once and rebases the next deadline without catch-up",async t=>
{
    const {backend,ctx}=await fixture(t,{bodies:triggerFiles({loopCount:0})});
    const record=await layerSettle(backend,layerPost(backend));
    ctx.currentTime=10;backend.RenderAudio();await waitForSources(ctx,2);
    const slot=record.programSlots.get("0:c0");assert.equal(slot.nextTriggerContextTime,10.1);
    backend.RenderAudio();await new Promise(r=>setImmediate(r));assert.equal(ctx.sources.length,2);
    ctx.currentTime=10.1;backend.RenderAudio();await waitForSources(ctx,3);
});

for(const bankName of ["Common.bnk","Container.bnk","Media.bnk"])
for(const replace of [false,true])
test(`Trigger ${bankName} ${replace?"replacement":"unload"} rejects next selection and preserves published tail`,async t=>
{
    const {backend,ctx,load}=await fixture(t,{bodies:triggerFiles()});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"invalidated_trigger");
    const record=await layerSettle(backend,id),slot=record.programSlots.get("0:c0"),token=slot.continuation;
    const cursor=token.sequencePosition;backend.UnloadBank(bankName);if(replace)await load(bankName);
    ctx.currentTime=0.1;backend.RenderAudio();await new Promise(r=>setImmediate(r));
    assert.equal(token.sequencePosition,cursor);assert.equal(ctx.sources.length,1);assert.equal(ctx.sources[0].stops,0);
    assert.equal(slot.nextTriggerContextTime,null);assert.equal(finished,0);
    ctx.currentTime=2;ctx.sources[0].onended();assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
});

test("Trigger authored-default bank is a continuation dependency without seeding controls",async t=>
{
    const bodies=triggerFiles({children:[32,22]});
    bodies["/audio/container.bnk"]=bank([entry(5,30,step({children:[32,22],flags:10,transitionMode:5,transitionMs:100})),entry(9,32,layer())]);
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{parent:32})),entry(2,21,sound(201,{parent:32})),entry(2,22,sound(202,{parent:30}))],[200,201,202]);
    bodies["/audio/settings.bnk"]=Uint8Array.from([...header,...layerSettings()]);
    const {backend,ctx,load}=await fixture(t,{bodies});await load("Settings.bnk");
    const record=await layerSettle(backend,layerPost(backend));
    assert.deepEqual(record.voices.map(v=>v.gain.gain.value),[0.75,0.25]);
    assert.equal(backend._globalRtpcValues.size,0);backend.UnloadBank("Settings.bnk");
    ctx.currentTime=0.1;backend.RenderAudio();assert.equal(ctx.sources.length,2);
    assert.equal(record.programSlots.get("0:c0").continuation,null);
    assert.ok(ctx.sources.every(source=>source.stops===0));
});

for(const action of ["replace","stop","term"])
test(`Trigger pending decode cannot publish after ${action}`,async t=>
{
    const {backend,ctx,load,calls}=await fixture(t,{bodies:triggerFiles()});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"pending_trigger");
    const record=await layerSettle(backend,id);
    let release;const gate=new Promise(r=>release=r);t.after(()=>release());let entered=false;
    ctx.decodeAudioData=async()=>{entered=true;await gate;return {duration:1,sampleRate:48000,numberOfChannels:1};};
    ctx.currentTime=0.1;backend.RenderAudio();await waitForTrigger(()=>entered);
    if(action==="replace"){backend.UnloadBank("Container.bnk");await load("Container.bnk");}
    else if(action==="stop")backend.ExecuteActionOnPlayingID("stop",id,0);
    else backend.Term();
    release();for(let n=0;n<8;n++)await new Promise(r=>setImmediate(r));
    assert.equal(ctx.sources.length,1);assert.ok(calls.every(c=>!c.signal?.aborted));
    if(action==="replace"){
        assert.equal(ctx.sources[0].stops,0);assert.equal(finished,0);ctx.currentTime=2;ctx.sources[0].onended();
    }
    assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
    if(action==="term"){
        assert.equal(record.stopped,true);
        assert.ok([...record.programSlots.values()].every(slot=>[...slot.batches.values()].every(batch=>batch.controller.signal.aborted)));
    }
    else assert.ok([...record.programSlots.values()].every(slot=>[...slot.batches.values()].every(batch=>batch.state!=="loading")));
});

test("Trigger rejects registration change between loader return and source publication",async t=>
{
    const {backend,ctx}=await fixture(t,{bodies:triggerFiles()});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"settled_trigger");await layerSettle(backend,id);
    const original=backend._LoadBankEvent;
    backend._LoadBankEvent=async function(...args){const result=await original.apply(this,args);this.UnloadBank("Container.bnk");return result;};
    ctx.currentTime=0.1;backend.RenderAudio();
    for(let n=0;n<10;n++){await blue.resMan.Wait();await new Promise(r=>setImmediate(r));}
    assert.equal(ctx.sources.length,1);assert.equal(ctx.sources[0].stops,0);assert.equal(finished,0);
    ctx.sources[0].onended();assert.equal(finished,1);
});

test("Trigger published future-start voice survives unload while pending cadence is invalidated",async t=>
{
    const bodies=triggerFiles();
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{parent:30})),
        entry(2,21,sound(201,{parent:30,props:[[34,2]]})),entry(2,22,sound(202,{parent:30}))],[200,201,202]);
    const {backend,ctx}=await fixture(t,{bodies});
    const record=await layerSettle(backend,layerPost(backend));
    ctx.currentTime=0.1;backend.RenderAudio();await waitForSources(ctx,2);
    assert.equal(record.voices[1].startContextTime,2.1);assert.equal(ctx.sources[1].started,true);
    backend.UnloadBank("Container.bnk");ctx.currentTime=record.programSlots.get("0:c0").nextTriggerContextTime;
    backend.RenderAudio();assert.equal(ctx.sources.length,2);assert.equal(ctx.sources[1].stops,0);
});

test("Trigger object reuse invalidates the old token without stopping its tail",async t=>
{
    const {backend,ctx}=await fixture(t,{bodies:triggerFiles()});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"retired_trigger");await layerSettle(backend,id);
    backend.UnregisterGameObj(7);backend.RegisterGameObj(7);ctx.currentTime=0.1;backend.RenderAudio();
    assert.equal(ctx.sources.length,1);assert.equal(ctx.sources[0].stops,0);
    ctx.currentTime=2;ctx.sources[0].onended();assert.equal(finished,1);
});

test("stopping one pending Trigger post leaves the other record and shared resource loads alive",async t=>
{
    const {backend,ctx,calls}=await fixture(t,{bodies:triggerFiles()});backend.RegisterGameObj(8);
    const finished=[],post=obj=>backend.PostEvent(10,obj,0,{EventFinishedCallback(id){finished.push(id);}},"separate_trigger");
    const a=post(7);await layerSettle(backend,a);const b=post(8);await layerSettle(backend,b);
    const pending=[];t.after(()=>pending.forEach(resolve=>resolve({duration:1,sampleRate:48000,numberOfChannels:1})));
    ctx.decodeAudioData=()=>new Promise(resolve=>pending.push(resolve));ctx.currentTime=0.1;backend.RenderAudio();
    await waitForTrigger(()=>pending.length===2);backend.ExecuteActionOnPlayingID("stop",a,0);
    for(const resolve of pending)resolve({duration:1,sampleRate:48000,numberOfChannels:1});await waitForSources(ctx,3);
    assert.deepEqual(finished,[a]);assert.equal(backend._playing.has(b),true);
    assert.equal(ctx.sources[1].stops,0);assert.ok(calls.every(c=>!c.signal?.aborted));
});

test("empty Trigger child consumes one deadline and preserves later cadence without a busy loop",async t=>
{
    const bodies=triggerFiles({children:[20,32,21]});
    bodies["/audio/container.bnk"]=bank([entry(5,30,step({children:[20,32,21],flags:10,transitionMode:5,transitionMs:100})),
        entry(6,32,switchNode({children:[],assignments:[],group:0,defaultValue:0,parent:30}))]);
    const {backend,ctx}=await fixture(t,{bodies});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"silent_trigger");
    const record=await layerSettle(backend,id);
    ctx.currentTime=0.1;backend.RenderAudio();assert.equal(ctx.sources.length,1);
    assert.equal(record.programSlots.get("0:c0").nextTriggerContextTime,0.2);
    backend.RenderAudio();assert.equal(ctx.sources.length,1);
    ctx.currentTime=0.2;backend.RenderAudio();await waitForSources(ctx,2);
    ctx.currentTime=2;ctx.sources.forEach(source=>source.onended());assert.equal(finished,1);
});

test("Trigger read failure cancels pending cadence while its prior tail finishes once",async t=>
{
    const {backend,ctx,bodies}=await fixture(t,{bodies:triggerFiles()});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"failed_trigger");
    const record=await layerSettle(backend,id);delete bodies["/audio/media.bnk"];
    ctx.currentTime=0.1;backend.RenderAudio();
    await waitForTrigger(()=>record.programSlots.get("0:c0").continuation===null);
    assert.equal(ctx.sources.length,1);assert.equal(ctx.sources[0].stops,0);assert.equal(finished,0);
    ctx.currentTime=2;ctx.sources[0].onended();assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
});


for (const [mode,label] of [[1,"amplitude"],[2,"power"]])
test(`normal bank Crossfade ${label} schedules one transactional successor`,async t=>
{
    const {backend,ctx,plan}=await fixture(t,{bodies:files({flags:10,transitionMode:mode,transitionMs:200})});
    const projected=plan();assert.equal(projected.program[0].continuations[0].advance,"crossfade");
    assert.equal(projected.program[0].continuations[0].crossfadeMode,`crossfade-${label}`);
    let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"bank_crossfade");
    const record=await layerSettle(backend,id);await waitForSources(ctx,2);
    const slot=record.programSlots.get("0:c0"),batch=slot.preparedBatch;
    assert.ok(batch.transaction);assert.equal(ctx.sources[0].stops,0);
    assert.ok(Math.abs(record.voices[1].startContextTime-record.voices[0].startContextTime-0.8)<1e-10);
    assert.ok(Math.abs(record.voices[0].transitionFadeDuration-0.2)<1e-10);
    assert.equal(record.voices[1].transitionFadeMode,`crossfade-${label}`);
    ctx.currentTime=record.voices[1].startContextTime;backend.RenderAudio();assert.equal(batch.transaction,null);
    ctx.currentTime=2;for(const source of ctx.sources)source.onended();
    assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
});

async function crossfadeFixture(t,{pending=false,...options}={})
{
    const f=await fixture(t,{bodies:files({flags:10,transitionMode:1,transitionMs:200,...options})});
    let decodes=0,release;
    const gate=new Promise(resolve=>release=resolve);t.after(()=>release());
    f.ctx.decodeAudioData=async()=>{if(++decodes===2&&pending)await gate;return {duration:1,sampleRate:48000,numberOfChannels:1};};
    let finished=0;const notices=[];
    const id=f.backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;for(const fn of notices)fn();}},"crossfade_owner");
    const record=await layerSettle(f.backend,id);
    if(pending)await waitForTrigger(()=>decodes===2);else await waitForSources(f.ctx,2);
    const slot=record.programSlots.get("0:c0"),batch=[...slot.batches.values()][1];
    return {...f,id,record,slot,batch,release,notices,finished:()=>finished};
}

function observeTransaction(batch)
{
    const transaction=batch.transaction,counts={commit:0,rollback:0};
    for(const name of ["commit","rollback"])
    {
        const original=transaction[name];transaction[name]=()=>{counts[name]++;return original();};
    }
    return {transaction,counts};
}

for(const operation of ["unload","replace","register","clear"])
test(`bank Crossfade ${operation} withdraws unheard history without stopping scheduled sources`,async t=>
{
    const f=await crossfadeFixture(t,{mode:0,randomMode:1});
    const {backend,ctx,slot,batch,record}=f,old=backend._bankObjects.get("container.bnk");
    const {counts,transaction}=observeTransaction(batch),engine=backend._bankSfxEngine,token=slot.continuation;
    const envelopes=record.voices.map(v=>({at:v.startContextTime,events:structuredClone(v.transitionGain.gain.events)}));
    const originalRelease=engine.ReleaseNodes;let cleared=0;
    engine.ReleaseNodes=function(ids){assert.equal(batch.transaction,null);assert.equal(counts.rollback,1);cleared++;return originalRelease.call(this,ids);};
    if(operation==="unload")backend.UnloadBank("Container.bnk");
    else if(operation==="replace")await f.load("Container.bnk");
    else if(operation==="register")backend._RegisterBank("Container.bnk",[...old.objects.values()]);
    else backend.ClearBanks();
    assert.equal(counts.commit,0);assert.equal(counts.rollback,1);assert.equal(batch.transaction,null);
    assert.equal(engine._selectionLedger._leasedTokens.has(token),false);
    assert.equal(engine._selectionLedger._selectionReservations.size,0);
    assert.equal(slot.continuation,null);assert.ok(ctx.sources.every(source=>source.stops===0));
    assert.deepEqual(record.voices.map(v=>({at:v.startContextTime,events:v.transitionGain.gain.events})),envelopes);
    engine.ReleaseNodes=originalRelease;
    if(operation!=="clear")assert.ok(cleared>0);
    await f.load("Container.bnk");
    if(operation==="clear"){await f.load("Common.bnk");await f.load("Media.bnk");}
    f.plan();const history=structuredClone([...engine._shufflePools]);
    transaction.commit();assert.deepEqual([...engine._shufflePools],history,"retired commit cannot write the new same-ID history");
    ctx.currentTime=5;backend.RenderAudio();assert.equal(ctx.sources.length,2);
    for(const source of ctx.sources)source.onended();assert.equal(f.finished(),1);
});

test("clock-heard bank Crossfade commits before history clear even without RenderAudio",async t=>
{
    const f=await crossfadeFixture(t,{mode:0});const {backend,ctx,slot,batch}=f;
    const {counts}=observeTransaction(batch),engine=backend._bankSfxEngine;
    ctx.currentTime=[...batch.voices][0].startContextTime+10;
    const original=engine.ReleaseNodes;
    engine.ReleaseNodes=function(ids){assert.equal(counts.commit,1);assert.equal(counts.rollback,0);return original.call(this,ids);};
    backend.UnloadBank("Container.bnk");engine.ReleaseNodes=original;
    assert.equal(batch.transaction,null);assert.equal(slot.continuation,null);assert.ok(ctx.sources.every(s=>s.stops===0));
    backend.RenderAudio();assert.equal(counts.commit,1);assert.equal(ctx.sources.length,2);
});

for(const bankName of ["Container.bnk","Common.bnk","Media.bnk"])
test(`pending Crossfade ${bankName} removal aborts only its batch and preserves outgoing tail`,async t=>
{
    const f=await crossfadeFixture(t,{pending:true});const {backend,ctx,batch,slot}=f;
    const {counts}=observeTransaction(batch),token=slot.continuation;
    backend.UnloadBank(bankName);assert.equal(batch.controller.signal.aborted,true);
    assert.equal(counts.rollback,1);assert.equal(backend._bankSfxEngine._selectionLedger._leasedTokens.has(token),false);
    assert.ok(f.calls.every(call=>!call.signal.aborted));assert.equal(ctx.sources[0].stops,0);
    f.release();await waitForTrigger(()=>slot.preparingCrossfade===false);
    await new Promise(r=>setImmediate(r));assert.equal(ctx.sources.length,1);
    ctx.currentTime=2;ctx.sources[0].onended();assert.equal(f.finished(),1);
});

for(const operation of ["stop","term"])
test(`pending bank Crossfade ${operation} settles lease and never publishes late`,async t=>
{
    const f=await crossfadeFixture(t,{pending:true}),engine=f.backend._bankSfxEngine,token=f.slot.continuation;
    const {counts}=observeTransaction(f.batch);
    if(operation==="stop")f.backend.ExecuteActionOnPlayingID("stop",f.id,0);else f.backend.Term();
    assert.equal(counts.rollback,1);assert.equal(engine._selectionLedger._leasedTokens.has(token),false);
    assert.equal(f.finished(),1);f.release();await new Promise(r=>setImmediate(r));
    assert.equal(f.ctx.sources.length,1);assert.equal(f.backend._playing.has(f.id),false);
});

for(const operation of ["load","register","unload","clear","term-in-load"])
test(`empty retired Crossfade ${operation} callbacks cannot overwrite reentrant registration`,async t=>
{
    const f=await crossfadeFixture(t,{pending:true}),{backend,ctx}=f;
    ctx.currentTime=2;ctx.sources[0].onended();assert.equal(f.finished(),0);
    let replacement,opens=0;const originalOpen=backend._lowLevelIO.Open;
    backend._lowLevelIO.Open=function(...args){opens++;return originalOpen.apply(this,args);};
    const added={id:777,type:4,actionIds:[]};
    f.notices.push(()=>{
        if(operation==="term-in-load")backend.Term();
        else {replacement=backend._RegisterBank("Container.bnk",[added]);}
    });
    if(operation==="load"||operation==="term-in-load")
    {
        const results=[];await backend.LoadBank("Container.bnk",value=>results.push(value));
        assert.deepEqual(results,[false]);assert.equal(opens,0);
    }
    else if(operation==="register")
    {
        const published=backend._RegisterBank("Container.bnk",[{id:888,type:4,actionIds:[]}]);
        assert.notEqual(published,replacement);
    }
    else if(operation==="unload")backend.UnloadBank("Container.bnk");else backend.ClearBanks();
    if(operation!=="term-in-load")assert.equal(backend._bankObjects.get("container.bnk"),replacement);
    else assert.equal(backend.IsInitialized(),false);
    assert.equal(f.finished(),1);f.release();await new Promise(r=>setImmediate(r));assert.equal(ctx.sources.length,1);
});

test("unrelated bank replacement preserves Crossfade lease and later publication",async t=>
{
    const f=await crossfadeFixture(t,{pending:true}),transaction=f.batch.transaction;
    await f.load("Other.bnk");f.backend.UnloadBank("Other.bnk");
    assert.equal(f.batch.transaction,transaction);assert.equal(f.batch.controller.signal.aborted,false);
    f.release();await waitForSources(f.ctx,2);assert.equal(f.batch.transaction,transaction);
    f.ctx.currentTime=[...f.batch.voices][0].startContextTime;f.backend.RenderAudio();assert.equal(f.batch.transaction,null);
});

for(const duration of [0,-1,Infinity,NaN])
test(`bank Crossfade refuses decoded duration ${duration} before initial allocation`,async t=>
{
    const {backend,ctx}=await fixture(t,{bodies:files({flags:10,transitionMode:1})});
    ctx.decodeAudioData=async()=>({duration,sampleRate:48000,numberOfChannels:1});let finished=0;
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"invalid_duration");
    await layerSettle(backend,id);assert.equal(ctx.sources.length,0);assert.equal(finished,1);assert.equal(backend._playing.has(id),false);
});

test("bank Crossfade rejects unusable decoded successor without stopping outgoing voice",async t=>
{
    const {backend,ctx}=await fixture(t,{bodies:files({flags:10,transitionMode:1})});let decodes=0,finished=0;
    ctx.decodeAudioData=async()=>({duration:++decodes===1?1:Infinity,sampleRate:48000,numberOfChannels:1});
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"invalid_successor");
    const record=await layerSettle(backend,id);await waitForTrigger(()=>record.programSlots.get("0:c0").continuation===null);
    const slot=record.programSlots.get("0:c0");assert.equal(ctx.sources.length,1);assert.equal(ctx.sources[0].stops,0);
    assert.ok([...slot.batches.values()].every(b=>b.transaction===null));
    ctx.currentTime=2;ctx.sources[0].onended();assert.equal(finished,1);
});

test("Crossfade rejects an unselected step descendant before any selection or bus publication",async t=>
{
    const bodies=files({flags:10,transitionMode:1,children:[20,31]});
    bodies["/audio/container.bnk"]=bank([entry(5,30,step({flags:10,transitionMode:1,children:[20,31]})),
        entry(5,31,step({children:[21],parent:30}))]);
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{parent:30})),entry(2,21,sound(201,{parent:31}))],[200,201]);
    const {plan,backend}=await fixture(t,{bodies});
    assert.throws(()=>plan(),/Unsupported loaded bank Crossfade child 31/u);
    assert.equal(backend._bankSfxEngine._sequencePositions.size,0);
    assert.equal(backend._bankSfxEngine._randomHistory.size,0);
});


for(const mode of [1,2])
test(`bank Crossfade mode ${mode} clamps long authored overlap to half the source`,async t=>
{
    const f=await crossfadeFixture(t,{transitionMode:mode,transitionMs:10000});
    assert.equal(f.record.voices[0].transitionFadeDuration,0.5);
    assert.ok(Math.abs(f.record.voices[1].startContextTime-f.record.voices[0].startContextTime-0.5)<1e-10);
});

test("bank Crossfade zero overlap schedules the next source at natural end",async t=>
{
    const f=await crossfadeFixture(t,{transitionMs:0});
    assert.ok(Math.abs(f.record.voices[1].startContextTime-f.record.voices[0].startContextTime-1)<1e-10);
    assert.equal(f.record.voices[0].transitionFadeScheduled,false);
});

test("looping unselected Sound refuses Crossfade before consuming selection",async t=>
{
    const bodies=files({flags:10,transitionMode:1});
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{parent:30})),entry(2,21,sound(201,{parent:30,props:[[0x54,0]]}))],[200,201]);
    const {backend,plan}=await fixture(t,{bodies});
    assert.throws(()=>plan(),/Unsupported loaded bank Crossfade child 21/u);
    assert.equal(backend._bankSfxEngine._sequencePositions.size,0);
});

test("bank Crossfade rechecks registration after real member decode before publication",async t=>
{
    const {backend,ctx}=await fixture(t,{bodies:files({flags:10,transitionMode:1})});
    const original=backend._LoadBankEvent;let calls=0;
    backend._LoadBankEvent=async function(...args)
    {
        const result=await original.apply(this,args);
        if(++calls===2)this.UnloadBank("Container.bnk");
        return result;
    };
    const record=await layerSettle(backend,layerPost(backend));
    await waitForTrigger(()=>calls===2);await new Promise(r=>setImmediate(r));
    assert.equal(ctx.sources.length,1);assert.equal(ctx.sources[0].stops,0);
    assert.equal(record.programSlots.get("0:c0").continuation,null);
});

test("Crossfade Term settles clock-heard transaction before bank Reset",async t=>
{
    const f=await crossfadeFixture(t),engine=f.backend._bankSfxEngine;
    const {counts}=observeTransaction(f.batch),token=f.slot.continuation,original=engine.Reset;
    f.ctx.currentTime=[...f.batch.voices][0].startContextTime;
    engine.Reset=function(){assert.equal(counts.commit,1);assert.equal(counts.rollback,0);return original.call(this);};
    f.backend.Term();assert.equal(f.finished(),1);assert.equal(engine._selectionLedger._leasedTokens.has(token),false);
    engine.Reset=original;
});

test("retired object Crossfade keeps published tails but cannot select on reused object history",async t=>
{
    const f=await crossfadeFixture(t,{loopCount:0,mode:0});
    f.backend.UnregisterGameObj(7);f.backend.RegisterGameObj(7);
    f.ctx.currentTime=[...f.batch.voices][0].startContextTime;f.backend.RenderAudio();
    await new Promise(r=>setImmediate(r));assert.equal(f.ctx.sources.length,2);assert.equal(f.slot.continuation,null);
    assert.ok(f.ctx.sources.every(source=>source.stops===0));
    assert.equal(f.backend._bankSfxEngine._randomHistory.size,0);
});

test("mixed bank direct and Crossfade roots preserve scalar conversion, identities and batch signal",async t=>
{
    const bodies=files({flags:10,transitionMode:2});
    bodies["/audio/common.bnk"]=bank([entry(4,10,[3,...[11,13,15].flatMap(u32)]),
        ...[22,30,23].map((id,i)=>entry(3,[11,13,15][i],[3,4,...u32(id),0,0,0,4,...u32(0),...u32(0)]))]);
    bodies["/audio/media.bnk"]=bank([entry(2,20,sound(200,{parent:30})),entry(2,21,sound(201,{parent:30})),
        entry(2,22,sound(202,{props:[[1,3600]]})),entry(2,23,sound(203))],[200,201,202,203]);
    const {backend,ctx}=await fixture(t,{bodies});let finished=0;
    const signals=[],original=backend._LoadBankEvent;
    backend._LoadBankEvent=function(...args){signals.push(args[1]);return original.apply(this,args);};
    const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){finished++;}},"mixed_crossfade");
    const record=await layerSettle(backend,id);await waitForSources(ctx,4);
    assert.equal(record.voices[0].playbackRate,8);
    assert.deepEqual(record.voices.map(v=>v.programSlotId),["0:0","1:c0","2:0","1:c0"]);
    const slot=record.programSlots.get("1:c0"),batch=slot.preparedBatch;
    assert.equal(signals[1],batch.controller.signal);assert.notEqual(signals[0],signals[1]);
    assert.equal(record.voices[3].programBatchId,"1:c0:b1");
    ctx.currentTime=record.voices[3].startContextTime;backend.RenderAudio();
    ctx.currentTime=3;for(const source of ctx.sources)source.onended();assert.equal(finished,1);
});
