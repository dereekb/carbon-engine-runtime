import assert from "node:assert/strict";
import test from "node:test";
import {AudioBufferRes} from "../../../npm/dist/audio/resources/index.js";
import {CjsBnkFormat} from "../../../npm/dist/resource/formats/bnk/CjsBnkFormat.js";
import {CjsWemFormat} from "../../../npm/dist/resource/formats/wem/CjsWemFormat.js";
import {blue, BlueResMan, BluePaths, CjsBlueResFileSystemFetch} from "../../../npm/dist/blue/index.js";
import "../../support/frameLoop.js";

const text = value => Array.from(new TextEncoder().encode(value));
function u32(value) { return [value&255,(value>>>8)&255,(value>>>16)&255,(value>>>24)&255]; }
function chunk(tag,body) { return [...text(tag),...u32(body.length),...body]; }
const media=[...text("RIFF"),1,2,3,4,...text("WAVE"),...text("PLUG"),5,6];
function bank(dataFirst=false)
{
  const didx=chunk("DIDX",[...u32(100),...u32(0),...u32(12),...u32(200),...u32(12),...u32(6)]);
  const data=chunk("DATA",media);
  return Uint8Array.from([...chunk("BKHD",[...u32(135),...u32(7),...u32(0)]),...chunk("JUNK",[9,8,7]),...(dataFirst?[...data,...chunk("SKIP",[1]),...didx]:[...didx,...chunk("SKIP",[1]),...data])]);
}
function setup(t,{whole=false,dataFirst=false,source=bank(dataFirst),onRequest=null}={})
{
  const previous={manager:blue.resMan,paths:blue.paths};
  const calls=[];
  const paths=new BluePaths();
  paths.RegisterFileSystem(new CjsBlueResFileSystemFetch({paths:{res:"https://fixture.invalid/"},fetch:async (_url,options)=>
  {
    const range=options.headers?.Range;
    calls.push(range??null);
    if(onRequest!==null)await onRequest(range??null);
    if(!range||whole)return new Response(source,{status:200});
    const [,a,b]=/^bytes=(\d+)-(\d+)$/u.exec(range);
    const start=Number(a),end=Math.min(Number(b),source.length-1);
    if(start>=source.length)return new Response(null,{status:416});
    return new Response(source.slice(start,end+1),{status:206,headers:{"Content-Range":`bytes ${start}-${end}/${source.length}`}});
  }}));
  const manager=new BlueResMan();
  blue.paths=paths;blue.resMan=manager;
  manager.RegisterFormat(CjsBnkFormat);
  manager.RegisterExtension("bnk",AudioBufferRes,CjsBnkFormat);
  manager.RegisterExtension("wem",AudioBufferRes,CjsWemFormat);
  t.after(()=>{try{manager.Clear();}finally{blue.resMan=previous.manager;blue.paths=previous.paths;}});
  return {manager,calls,source};
}

test("mediaID window discovers nonadjacent DIDX and DATA without a library",async t=>
{
  const {manager,calls,source}=setup(t);
  const res=await manager.FetchResource("res:/bank.bnk?mediaID=100");
  assert.deepEqual(Array.from(new Uint8Array(await res.GetBytes())),media.slice(0,12));
  assert.equal(res.GetAudioInfo().type,"wem");
  assert.equal(res.GetAudioInfo().mediaID,100);
  assert.equal(calls.includes(null),false);
  assert.ok(calls.every(value=>value!==`bytes=0-${source.length-1}`));
  assert.equal(res.GetBackingResource(),manager.Lookup("res:/bank.bnk"));
});

test("DATA may precede DIDX and plugin type comes from media magic",async t=>
{
  const {manager}=setup(t,{dataFirst:true});
  const res=await manager.FetchResource("res:/bank.bnk?mediaID=200");
  assert.deepEqual(Array.from(new Uint8Array(await res.GetBytes())),media.slice(12));
  assert.equal(res.GetAudioInfo().type,"plugin");
});

test("ignored Range200 is one reusable whole backing for two children",async t=>
{
  const {manager,calls,source}=setup(t,{whole:true});
  const a=await manager.FetchResource("res:/bank.bnk?mediaID=100");
  const b=await manager.FetchResource("res:/bank.bnk?mediaID=200");
  assert.equal(a.GetBackingResource(),b.GetBackingResource());
  assert.equal(calls.length,1);
  assert.equal(a.GetBackingResource().GetMemoryUsage(),source.byteLength);
  assert.equal(a.GetMemoryUsage(),0);
  assert.equal(b.GetMemoryUsage(),0);
  const copy=new Uint8Array(await a.GetBytes());copy[0]=0;
  assert.equal((await a.GetByteView())[0],82);
});

test("bank index readiness alone does not warm DATA; explicit bytes do",async t=>
{
  const {manager,calls,source}=setup(t);
  const res=await manager.FetchResource("res:/bank.bnk");
  assert.equal(res.GetMemoryUsage(),0,"no retained byte allocation; parsed JS map heap is not a fabricated byte count");
  assert.equal(res.GetMediaIndex().size,2);
  assert.equal(calls.includes(null),false);
  assert.deepEqual(Array.from(new Uint8Array(await res.GetBytes())),Array.from(source));
  assert.equal(calls.at(-1),null);
});

test("bank drops bytes but retains its parsed map for the next window",async t=>
{
  const {manager,calls}=setup(t,{whole:true});
  const first=await manager.FetchResource("res:/bank.bnk?mediaID=100");
  const owner=first.GetBackingResource();
  const index=owner.GetMediaIndex();
  owner.RemoveCachedData();
  assert.equal(owner.GetMediaIndex(),index);
  assert.equal(owner.GetMemoryUsage(),0);
  const start=calls.length;
  await manager.FetchResource("res:/bank.bnk?mediaID=200");
  assert.equal(calls.length,start+1);
  assert.notEqual(calls.at(-1),"bytes=0-7");
});

test("missing media fails instead of inventing bytes",async t=>
{
  const {manager}=setup(t);
  await assert.rejects(manager.FetchResource("res:/bank.bnk?mediaID=999"),/media.*999/iu);
});

test("standalone WEM bytes retain detached-copy and relative bounds controls",async t=>
{
  const {manager}=setup(t,{source:Uint8Array.from(media.slice(0,12))});
  const res=await manager.FetchResource("res:/100.wem");
  assert.equal(res.GetAudioInfo().type,"wem");
  const copy=new Uint8Array(await res.GetBytes());copy[0]=0;
  assert.equal((await res.GetByteView())[0],82);
  assert.deepEqual(Array.from(new Uint8Array(await res.GetBytes({offset:4,byteLength:4}))),[1,2,3,4]);
  await assert.rejects(res.GetBytes({offset:11,byteLength:2}),RangeError);
});

test("full identity eviction reuses the format-owned bank index",async t=>
{
  const {manager,calls}=setup(t,{whole:true});
  const first=await manager.FetchResource("res:/bank.bnk?mediaID=100");
  const bank=first.GetBackingResource();
  const index=bank.GetMediaIndex();
  manager.motherLode.SetCacheSize(1024);
  const swept=manager.motherLode.PurgeInactive({time:Date.now()+10000,maxIdleMilliseconds:0});
  assert.ok(swept.cached>0,"the byte-owning bank actually enters the existing cache");
  manager.motherLode.SetCacheSize(0);
  assert.equal(bank.GetMemoryUsage(),0,"actual cleanup releases the allocation");
  assert.equal(bank.GetMediaIndex(),index,"existing handle still holds parsed metadata");
  const start=calls.length;
  const next=await manager.FetchResource("res:/bank.bnk?mediaID=200");
  assert.deepEqual(Array.from(new Uint8Array(await next.GetBytes())),media.slice(12));
  assert.notEqual(next.GetBackingResource(),bank,"the old identity was evicted, not merely its payload");
  assert.equal(calls.slice(start).includes("bytes=0-7"),false,"new identity reuses the format-owned index");
});

test("explicit use of retained purged bank handle reuses the format index",async t=>
{
  const {manager,calls}=setup(t,{whole:true});
  const first=await manager.FetchResource("res:/bank.bnk?mediaID=100");
  const owner=first.GetBackingResource();
  const index=owner.GetMediaIndex();
  manager.motherLode.SetCacheSize(1024);
  manager.motherLode.PurgeInactive({time:Date.now()+10000,maxIdleMilliseconds:0});
  manager.motherLode.SetCacheSize(0);
  const start=calls.length;
  owner.IsGood();
  await manager.Ready(owner);
  assert.deepEqual(Array.from(owner.GetMediaIndex()),Array.from(index));
  const next=await manager.FetchResource("res:/bank.bnk?mediaID=200");
  assert.equal(next.GetBackingResource(),owner);
  assert.equal(calls.slice(start).includes("bytes=0-7"),false);
});

test("malformed bank index boundaries reject before reading media",async t=>
{
  const source=Uint8Array.from([...chunk("BKHD",[...u32(135),...u32(7),...u32(0)]),...chunk("DIDX",[...u32(100),...u32(0),...u32(4),0]),...chunk("DATA",text("RIFF"))]);
  const {manager}=setup(t,{source});
  await assert.rejects(manager.FetchResource("res:/bank.bnk?mediaID=100"),/complete 12-byte entries/u);
});

test("truncated chunk body rejects instead of treating missing bytes as zero",async t=>
{
  const source=Uint8Array.from([...chunk("BKHD",[...u32(135),...u32(7),...u32(0)]),...text("DIDX"),...u32(24),...u32(100)]);
  const {manager}=setup(t,{source});
  await assert.rejects(manager.FetchResource("res:/bank.bnk?mediaID=100"),/Truncated bank DIDX/u);
});

test("missing DATA and out-of-DATA entries are not valid media",async t=>
{
  const source=Uint8Array.from([...chunk("BKHD",[...u32(135),...u32(7),...u32(0)]),...chunk("DIDX",[...u32(100),...u32(0),...u32(12)])]);
  const {manager}=setup(t,{source});
  await assert.rejects(manager.FetchResource("res:/bank.bnk?mediaID=100"),/missing DIDX or DATA/u);
});

test("DIDX offset and length cannot exceed the actual DATA body",async t=>
{
  const source=Uint8Array.from([...chunk("BKHD",[...u32(135),...u32(7),...u32(0)]),...chunk("DIDX",[...u32(100),...u32(4),...u32(12)]),...chunk("DATA",text("RIFF"))]);
  const {manager,calls}=setup(t,{source});
  await assert.rejects(manager.FetchResource("res:/bank.bnk?mediaID=100"),/exceeds DATA/u);
  assert.equal(calls.includes(null),false);
});

test("media magic reports MIDI and unknown without forcing WEM",async t=>
{
  const source=Uint8Array.from([...chunk("BKHD",[...u32(135),...u32(7),...u32(0)]),...chunk("DIDX",[...u32(100),...u32(0),...u32(4),...u32(200),...u32(4),...u32(3)]),...chunk("DATA",[...text("MIDI"),1,2,3])]);
  const {manager}=setup(t,{source});
  const midi=await manager.FetchResource("res:/bank.bnk?mediaID=100");
  const unknown=await manager.FetchResource("res:/bank.bnk?mediaID=200");
  assert.equal(midi.GetAudioInfo().type,"midi");
  assert.equal(unknown.GetAudioInfo().type,"unknown");
  assert.deepEqual(Array.from(new Uint8Array(await unknown.GetBytes())),[1,2,3]);
});

function deferred()
{
  let resolve;
  const promise=new Promise(done=>{resolve=done;});
  return {promise,resolve};
}

test("format cache clear and bank reload rebuild existing media window bounds and type",async t=>
{
  const source=bank();
  const {manager}=setup(t,{whole:true,source});
  const res=await manager.FetchResource("res:/bank.bnk?mediaID=100");
  const owner=res.GetBackingResource();
  const indexAt=source.findIndex((value,i)=>value===68&&source[i+1]===73&&source[i+2]===68&&source[i+3]===88);
  const view=new DataView(source.buffer);
  view.setUint32(indexAt+12,12,true);
  view.setUint32(indexAt+16,6,true);
  CjsBnkFormat.resCache.Clear(); // Explicit format-wide metadata refresh, not ordinary Reload.
  owner.Reload();
  await manager.Ready(owner);
  assert.deepEqual(Array.from(new Uint8Array(await res.GetBytes())),media.slice(12));
  assert.equal(res.GetAudioInfo().type,"plugin");
});

test("cancel during bank readiness does not start obsolete media acquisition",{timeout:10000},async t=>
{
  const entered=deferred(),release=deferred(),finished=deferred();
  t.after(()=>release.resolve());
  let first=true;
  const {manager,calls,source}=setup(t,{onRequest:async()=>{if(first){first=false;entered.resolve();await release.promise;}}});
  const res=manager.GetResource("res:/bank.bnk?mediaID=100");
  const open=res._DoOpenStream;
  res._DoOpenStream=async function(){try{return await open.call(this);}finally{finished.resolve();}};
  const ready=manager.Ready(res);
  const rejected=assert.rejects(ready);
  await entered.promise;
  res.CancelPendingLoad();
  release.resolve();
  await rejected;
  await finished.promise;
  const dataAt=source.findIndex((value,i)=>value===68&&source[i+1]===65&&source[i+2]===84&&source[i+3]===65)+8;
  assert.equal(calls.includes(`bytes=${dataAt}-${dataAt+11}`),false);
  assert.equal(res.GetMemoryUsage(),0);
});

test("cancel during explicit whole warming prevents late payload publication",{timeout:10000},async t=>
{
  const entered=deferred(),release=deferred();
  t.after(()=>release.resolve());
  const {manager}=setup(t,{onRequest:async range=>{if(range===null){entered.resolve();await release.promise;}}});
  const res=await manager.FetchResource("res:/bank.bnk");
  const warming=res.GetBytes();
  // Attach before cancellation so an expected rejection is always observed.
  const outcome=warming.then(()=>({resolved:true}),error=>({resolved:false,error}));
  await entered.promise;
  res.CancelPendingLoad();
  release.resolve();
  const result=await outcome;
  assert.equal(result.resolved,false);
  assert.equal(res.GetMemoryUsage(),0);
});

test("explicit Reload reuses cached DIDX until format-wide Clear requests refresh",async t=>
{
  const source=bank();
  const {manager,calls}=setup(t,{whole:true,source});
  const first=await manager.FetchResource("res:/bank.bnk?mediaID=100");
  const owner=first.GetBackingResource();
  const oldIndex=owner.GetMediaIndex();
  manager.motherLode.SetCacheSize(1024);
  manager.motherLode.PurgeInactive({time:Date.now()+10000,maxIdleMilliseconds:0});
  manager.motherLode.SetCacheSize(0);
  assert.equal(owner._isPurged,true);
  const indexAt=source.findIndex((value,i)=>value===68&&source[i+1]===73&&source[i+2]===68&&source[i+3]===88);
  const view=new DataView(source.buffer);
  view.setUint32(indexAt+12,12,true);
  view.setUint32(indexAt+16,6,true);
  const start=calls.length;
  owner.Reload();
  await manager.Ready(owner);
  assert.deepEqual(Array.from(owner.GetMediaIndex()),Array.from(oldIndex));
  assert.deepEqual(calls.slice(start),[],"ordinary Reload reuses index even when source changed");
  CjsBnkFormat.resCache.Clear(); // Clears all paths of this format.
  owner.Reload();
  await manager.Ready(owner);
  assert.deepEqual(owner.GetMediaIndex().get(100),{id:100,offset:12,length:6});
  assert.equal(calls.slice(start).includes("bytes=0-7"),true);
});

test("reload while child awaits bank does not let the old continuation acquire media",{timeout:10000},async t=>
{
  const entered=deferred(),release=deferred(),oldFinished=deferred();
  t.after(()=>release.resolve());
  let first=true,opens=0;
  const {manager}=setup(t,{onRequest:async()=>{if(first){first=false;entered.resolve();await release.promise;}}});
  const res=manager.GetResource("res:/bank.bnk?mediaID=100");
  const originalOpen=res._DoOpenStream;
  res._DoOpenStream=async function(){const ordinal=++opens;try{return await originalOpen.call(this);}finally{if(ordinal===1)oldFinished.resolve();}};
  const reads=[];
  const originalRead=res._ReadPhysical;
  res._ReadPhysical=async function(...args){reads.push(args.slice(0,2));return originalRead.apply(this,args);};
  const oldReady=manager.Ready(res);
  const rejected=assert.rejects(oldReady);
  await entered.promise;
  res.Reload();
  const replacementReady=manager.Ready(res);
  release.resolve();
  await rejected;
  await oldFinished.promise;
  await replacementReady;
  assert.equal(reads.length,1,"only the replacement attempt can start the media read");
  assert.deepEqual(Array.from(new Uint8Array(await res.GetBytes())),media.slice(0,12));
});

test("reload during whole warming rejects the old consumer and reuses cached index",{timeout:10000},async t=>
{
  const entered=deferred(),release=deferred();
  t.after(()=>release.resolve());
  const {manager}=setup(t,{onRequest:async range=>{if(range===null){entered.resolve();await release.promise;}}});
  const res=await manager.FetchResource("res:/bank.bnk");
  const oldIndex=res.GetMediaIndex();
  const outcome=res.GetBytes().then(()=>({resolved:true}),error=>({resolved:false,error}));
  await entered.promise;
  res.Reload();
  const current=manager.Ready(res);
  release.resolve();
  const result=await outcome;
  await current;
  assert.equal(result.resolved,false);
  assert.deepEqual(Array.from(res.GetMediaIndex()),Array.from(oldIndex));
  assert.equal(res.GetMemoryUsage(),0,"cancelled warming must not adopt its whole body");
});


test("ordinary public Reload reuses cached bank index without header reads",async t=>
{
  const {manager,calls}=setup(t);
  const owner=await manager.FetchResource("res:/bank.bnk");
  const expected=Array.from(owner.GetMediaIndex());
  const start=calls.length;
  owner.Reload();
  await manager.Ready(owner);
  assert.deepEqual(Array.from(owner.GetMediaIndex()),expected);
  assert.deepEqual(calls.slice(start),[],"ordinary Reload is not an index refresh");
});


test("setting a fresh plain index replaces one path before ordinary Reload",async t=>
{
  const {manager,calls}=setup(t);
  const owner=await manager.FetchResource("res:/bank.bnk");
  const old=CjsBnkFormat.resCache.Get("res:/bank.bnk");
  const fresh={...old,media:[{id:100,offset:12,length:6}]};
  CjsBnkFormat.resCache.Set("RES:/BANK.BNK",fresh);
  const start=calls.length;
  owner.Reload();
  await manager.Ready(owner);
  assert.equal(CjsBnkFormat.resCache.Get("res:/bank.bnk"),fresh);
  assert.deepEqual(calls.slice(start),[],"supplied parsed metadata needs no header read");
  const mediaRes=await manager.FetchResource("res:/bank.bnk?mediaID=100");
  assert.deepEqual(Array.from(new Uint8Array(await mediaRes.GetBytes())),media.slice(12));
  assert.equal(mediaRes.GetAudioInfo().type,"plugin");
});

test("manager Clear drops format index so the next identity reads headers",async t=>
{
  const {manager,calls}=setup(t);
  await manager.FetchResource("res:/bank.bnk?mediaID=100");
  assert.equal(CjsBnkFormat.resCache.Has("res:/bank.bnk"),true);
  manager.Clear();
  assert.equal(CjsBnkFormat.resCache.Has("res:/bank.bnk"),false);
  const start=calls.length;
  await manager.FetchResource("res:/bank.bnk?mediaID=200");
  assert.equal(calls.slice(start).includes("bytes=0-7"),true);
});


function stmgFixture()
{
  const f32=value=>{const bytes=new Uint8Array(4);new DataView(bytes.buffer).setFloat32(0,value,true);return Array.from(bytes);};
  return [0,0,...f32(-96),0,0,0,0,
    ...u32(1),...u32(30),...u32(1000),...u32(0),
    ...u32(0),...u32(1),...u32(40),...f32(1),...u32(0),...f32(0),...f32(0),0,...u32(0)];
}

test("bank STMG typed settings are resource metadata with no encoded views in the format cache",async t=>
{
  const body=stmgFixture();
  const source=Uint8Array.from([...chunk("BKHD",u32(150)),...chunk("STMG",body),...chunk("DATA",Array(2048).fill(0))]);
  const {manager,calls}=setup(t,{source});
  const resource=await manager.FetchResource("res:/settings.bnk");
  const settings=resource.GetBankInfo().globalSettings;
  assert.equal(settings.rtpcParameters[0].defaultValue,1);
  assert.equal(settings.stateGroups[0].defaultTransitionTimeMs,1000);
  assert.equal(resource.GetMemoryUsage(),0,"temporary STMG bytes are not retained");
  const cache=CjsBnkFormat.resCache.Get("res:/settings.bnk");
  assert.equal(cache.stmgOffset,20);assert.equal(cache.stmgLength,body.length);
  assert.equal(cache.globalSettings,undefined);
  const noViews=value=>!ArrayBuffer.isView(value)&&!(value instanceof ArrayBuffer)
    &&(value===null||typeof value!=="object"||Object.values(value).every(noViews));
  assert.ok(noViews(settings));assert.ok(noViews(cache));
  assert.ok(calls.every(range=>Number(range.split("-")[1])<20+body.length+8));
});

test("absent STMG is null and does not synthesize authored settings",async t=>
{
  const {manager}=setup(t,{source:Uint8Array.from(chunk("BKHD",u32(150)))});
  assert.equal((await manager.FetchResource("res:/no-settings.bnk")).GetBankInfo().globalSettings,null);
});

test("present invalid STMG fails bank readiness",async t=>
{
  const {manager}=setup(t,{source:Uint8Array.from([...chunk("BKHD",u32(150)),...chunk("STMG",[1,2,3])])});
  await assert.rejects(manager.FetchResource("res:/bad-settings.bnk"),/STMG/u);
});

test("whole200 STMG parsing retains only the one whole bank allocation",async t=>
{
  const source=Uint8Array.from([...chunk("BKHD",u32(150)),...chunk("STMG",stmgFixture()),...chunk("DATA",Array(2048).fill(0))]);
  const {manager,calls}=setup(t,{source,whole:true});
  const resource=await manager.FetchResource("res:/whole-settings.bnk");
  assert.equal(resource.GetBankInfo().globalSettings.rtpcParameters.length,1);
  assert.equal(calls.length,1);assert.equal(resource.GetMemoryUsage(),source.length);
  resource.RemoveCachedData();assert.equal(resource.GetMemoryUsage(),0);
  assert.equal(resource.GetBankInfo().globalSettings.rtpcParameters[0].defaultValue,1);
});

test("bank reload reuses cached STMG bounds but reads fresh typed settings",async t=>
{
  const body=stmgFixture();
  const source=Uint8Array.from([...chunk("BKHD",u32(150)),...chunk("STMG",body)]);
  const {manager,calls}=setup(t,{source});
  const resource=await manager.FetchResource("res:/reload-settings.bnk");
  const first=resource.GetBankInfo().globalSettings;
  assert.ok(first);const count=calls.length;
  resource.Reload();await manager.Ready(resource);
  assert.notEqual(resource.GetBankInfo().globalSettings,first);
  assert.deepEqual(resource.GetBankInfo().globalSettings,first);
  assert.deepEqual(calls.slice(count),[`bytes=20-${source.length-1}`]);
});
