import test from "node:test";
import assert from "node:assert/strict";
import { CjsWebAudioSoundEngine, CjsWwiseSoundEngineStub, ICjsWwiseSoundEngine, AudStaticDataRepository, AudSettings } from "../../../npm/dist/audio/index.js";
import { MarkerTag } from "../../support/markerTags.js";

const METHODS = Object.getOwnPropertyNames(ICjsWwiseSoundEngine.prototype).filter(name => name !== "constructor" && name !== "Initialize");

test("both backends implement every abstract ICjsWwiseSoundEngine operation themselves", () =>
{
  // An inherited method would be the interface's throwing default.
  assert.equal(METHODS.length, 30);
  for (const Backend of [ CjsWebAudioSoundEngine, CjsWwiseSoundEngineStub ])
  {
    const missing = METHODS.filter(name => !Object.hasOwn(Backend.prototype, name));
    assert.deepEqual(missing, [], `${Backend.name} lacks ${missing.join(", ")}`);
  }
});

test("initialization state, termination, callback cancellation and authored Stops are required backend contracts", () =>
{
  const backend = new ICjsWwiseSoundEngine();
  for (const method of [ "IsInitialized", "Term", "CancelEventCallbackGameObject", "HandlesEventStops" ])
  {
    assert.ok(METHODS.includes(method));
    assert.equal(MarkerTag("ICjsWwiseSoundEngine", method), "abstract");
    assert.throws(() => backend[method](71), new RegExp(`^Error: ICjsWwiseSoundEngine\\.${method}\\([^)]*\\) must be implemented\\.$`, "u"));
  }
});

test("authored Stop capability requires an explicit true from WebAudio and is false headlessly", () =>
{
  const stub = new CjsWwiseSoundEngineStub();
  assert.equal(stub.HandlesEventStops("stop"), false);
  assert.equal(new CjsWebAudioSoundEngine().HandlesEventStops("stop"), false);
  const received = [];
  const results = new Map([ [ "stop", true ], [ "truthy", 1 ], [ "false", false ] ]);
  const backend = new CjsWebAudioSoundEngine({ hasEventStops: name =>
  {
    received.push(name);
    return results.get(name);
  } });
  for (const [ name, expected ] of [ [ "stop", true ], [ "truthy", false ], [ "false", false ], [ 9, false ] ])
  {
    assert.equal(backend.HandlesEventStops(name), expected);
  }
  assert.deepEqual(received, [ "stop", "truthy", "false", "9" ]);
});

test("the headless backend keeps coherent state and makes no sound", () =>
{
  const backend = new CjsWwiseSoundEngineStub();
  const finished = [];
  const emitter = { EventFinishedCallback: playingID => finished.push(playingID) };

  assert.equal(backend.Init(), true);
  let loaded = null;
  backend.LoadBank("Init.bnk", ok => { loaded = ok; });
  assert.equal(loaded, true);
  assert.equal(backend.IsBankLoaded("Init.bnk"), true);

  assert.equal(backend.PostEvent(1, 7, 0, emitter, "play"), 0, "an unregistered game object posts nothing");
  backend.RegisterGameObj(7);
  const playingID = backend.PostEvent(1, 7, 0, emitter, "play");
  assert.ok(playingID > 0);
  assert.equal(backend.SeekOnEventMs(playingID, 250), true);
  assert.equal(backend.GetSourcePlayPosition(playingID), 250);

  assert.equal(backend.SetRTPCValue("speed", 2, 7), true);
  backend.SetSwitch("surface", "metal", 7);
  assert.equal(backend.GetGameObject(7).rtpcs.get("speed"), 2);
  assert.equal(backend.GetGameObject(7).switches.get("surface"), "metal");
  assert.equal(backend.SetGlobalRTPCValue("volume", 0.5), true);
  assert.equal(backend.GetGlobalRTPCValue("volume"), 0.5);
  backend.SetGlobalState("phase", "combat");
  assert.equal(backend.GetGlobalState("phase"), "combat");

  backend.ExecuteActionOnPlayingID("stop", playingID);
  assert.deepEqual(finished, [ playingID ]);
  assert.equal(backend.GetSourcePlayPosition(playingID), -1);

  const second = backend.PostEvent(2, 7, 0, emitter, "loop");
  backend.UnregisterGameObj(7);
  assert.deepEqual(finished, [ playingID, second ], "unregistering ends the object's events");
  assert.equal(backend.GetGameObject(7), null);

  backend.ClearBanks();
  assert.equal(backend.IsBankLoaded("Init.bnk"), false);
  assert.equal(backend.InitSpatialAudioGeometry({}), false, "spatial geometry is not ported");
});

test("loaded-bank direct Play resolves ordered cross-bank sound IDs without changing inputs", () =>
{
  const backend = new CjsWebAudioSoundEngine();
  const common = [ { type: 4, id: 10, actionIds: [ 12, 11, 12 ] },
    { type: 3, id: 11, actionType: 0x0403, targetId: 20 },
    { type: 3, id: 12, actionType: 0x0403, targetId: 21 } ];
  const media = [ { type: 2, id: 20, pluginId: 0x10001, sourceId: 200 },
    { type: 2, id: 21, pluginId: 0x10001, sourceId: 201 } ];
  const original = JSON.stringify([ common, media ]);
  backend._RegisterBank("common.bnk", common);
  assert.throws(() => backend._ResolveBankEvent(10), /Missing loaded bank object 21/u);
  backend._RegisterBank("media.bnk", media);
  assert.deepEqual(backend._ResolveBankEvent(10), [ 201, 200, 201 ]);
  assert.equal(JSON.stringify([ common, media ]), original);
  let unloaded = 0;
  backend.UnloadBank("MEDIA.BNK", () => unloaded++);
  assert.equal(unloaded, 1);
  assert.throws(() => backend._ResolveBankEvent(10), /Missing loaded bank object 21/u);
  backend._RegisterBank("media.bnk", media);
  assert.deepEqual(backend._ResolveBankEvent(10), [ 201, 200, 201 ]);
});

test("loaded-bank lookup reports unsupported actions and target kinds", () =>
{
  const backend = new CjsWebAudioSoundEngine();
  backend._RegisterBank("common", [ { type: 4, id: 1, actionIds: [ 2 ] },
    { type: 3, id: 2, actionType: 0x0503, targetId: 3 }, { type: 5, id: 3 } ]);
  assert.throws(() => backend._ResolveBankEvent(1), /Unsupported loaded bank action 2/u);
  backend._RegisterBank("common", [ { type: 4, id: 1, actionIds: [ 2 ] },
    { type: 3, id: 2, actionType: 0x0403, targetId: 3 }, { type: 5, id: 3 } ]);
  assert.throws(() => backend._ResolveBankEvent(1), /Unsupported loaded bank target 3/u);
  assert.throws(() => backend._ResolveBankEvent(99), /Missing loaded bank object 99/u);
});

test("loaded-bank duplicate lookup refuses an ambiguous object ID", () =>
{
  const backend = new CjsWebAudioSoundEngine();
  backend._RegisterBank("one", [ { type: 4, id: 1, actionIds: [] } ]);
  backend._RegisterBank("two", [ { type: 4, id: 1, actionIds: [] } ]);
  assert.throws(() => backend._ResolveBankEvent(1), /Ambiguous loaded bank object 1/u);
});

test("loaded-bank clear and termination release the same typed object owner", () =>
{
  const backend = new CjsWebAudioSoundEngine();
  const objects = [ { type: 4, id: 1, actionIds: [] } ];
  backend._RegisterBank("one", objects);
  backend.ClearBanks();
  assert.throws(() => backend._ResolveBankEvent(1), /Missing loaded bank object 1/u);
  backend._RegisterBank("one", objects);
  backend.Term();
  assert.throws(() => backend._ResolveBankEvent(1), /Missing loaded bank object 1/u);
});

test("bank load before backend initialization reports failure without false acknowledgement", async () =>
{
  const backend = new CjsWebAudioSoundEngine();
  const callbacks = [];
  await backend.LoadBank("catalog.bnk", value => callbacks.push(value));
  assert.deepEqual(callbacks, [ false ]);
  assert.equal(backend._bankObjects.size, 0);
});

import { blue, BluePaths, BlueResMan, CjsBlueResFileSystemFetch } from "../../../npm/dist/blue/index.js";
import { AudioBufferRes } from "../../../npm/dist/audio/resources/index.js";
import { CjsBnkFormat } from "../../../npm/dist/resource/formats/bnk/CjsBnkFormat.js";
import { FakeDynamicsCompressor, FakeAnalyser } from "../../support/webAudioNodes.js";
import "../../support/frameLoop.js";

const BankU32 = value => [ value & 255, value >>> 8 & 255, value >>> 16 & 255, value >>> 24 & 255 ];
const BankText = value => Array.from(new TextEncoder().encode(value));
const BankChunk = (tag, body) => [ ...BankText(tag), ...BankU32(body.length), ...body ];

function BankSound(properties = [])
{
  const values = properties.flatMap(property =>
  {
    if (property.id === 0x54) return BankU32(property.value);
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setFloat32(0, property.value, true);
    return Array.from(bytes);
  });
  // Synthetic v150 source + NodeBase: no FX, metadata, parent, bus, state or RTPC.
  const payload = Uint8Array.from([
    ...BankU32(0x40001), 0, ...BankU32(200), ...BankU32(8), 0,
    0, 0, 0, 0, ...BankU32(0), ...BankU32(0), 0,
    properties.length, ...properties.map(p => p.id), ...values, 0, 0,
    0, ...BankU32(0), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]);
  return { type:2, id:20, pluginId:0x40001, sourceId:200, streamType:0, inMemoryMediaSize:8, payload };
}

function BankContext()
{
  const param = value => ({ value, setValueAtTime(next) { this.value=next; }, cancelScheduledValues() {}, linearRampToValueAtTime() {} });
  const node = () => ({ gain:param(1), connect() {}, disconnect() {} });
  const context = {
    currentTime:0, sampleRate:48000, destination:{}, sources:[], decoded:[],
    createGain:node, createDynamicsCompressor:FakeDynamicsCompressor, createAnalyser:FakeAnalyser,
    createPanner:() => ({ ...node(), positionX:param(0), positionY:param(0), positionZ:param(0) }),
    createBufferSource()
    {
      const source = { ...node(), playbackRate:param(1), start(time,offset) { this.started={time,offset}; }, stop() { this.onended?.(); } };
      context.sources.push(source); return source;
    },
    async decodeAudioData(bytes)
    {
      context.decoded.push(Array.from(new Uint8Array(bytes)));
      return {duration:0.1, sampleRate:48000, numberOfChannels:1};
    },
  };
  return context;
}

function BankDeferred()
{
  let resolve;
  const promise = new Promise(done => { resolve=done; });
  return {promise,resolve};
}

async function BankFixture(t, {properties=[], beforeMedia=null} = {})
{
  const previous = {paths:blue.paths,manager:blue.resMan};
  const media = [ ...BankText("OggS"), 1, 2, 3, 4 ];
  const bytes = Uint8Array.from([ ...BankChunk("BKHD",BankU32(150)), ...BankChunk("DIDX",[...BankU32(200),...BankU32(0),...BankU32(media.length)]), ...BankChunk("DATA",media) ]);
  const payloadStart = bytes.length-media.length;
  const calls=[];
  const paths=new BluePaths();
  paths.RegisterFileSystem(new CjsBlueResFileSystemFetch({paths:{res:"https://bank.invalid/"},fetch:async (_url,options)=>
  {
    const [,a,b]=/^bytes=(\d+)-(\d+)$/u.exec(options.headers.Range);
    const start=Number(a),end=Number(b); calls.push({start,end,signal:options.signal});
    if(start===payloadStart && beforeMedia) await beforeMedia();
    return new Response(bytes.slice(start,end+1),{status:206,headers:{"Content-Range":`bytes ${start}-${end}/${bytes.length}`}});
  }}));
  blue.paths=paths;blue.resMan=new BlueResMan();
  blue.resMan.RegisterFormat(CjsBnkFormat);
  blue.resMan.RegisterExtension("bnk",AudioBufferRes,CjsBnkFormat);
  const resource=await blue.resMan.FetchResource("res:/direct-test.bnk");
  const repository=new AudStaticDataRepository();
  repository.Initialize({Events:{},SoundBanks:{},WemFileIDs:{}});
  const context=BankContext();const backend=new CjsWebAudioSoundEngine({context,repository});
  backend.Init(new AudSettings());backend.RegisterGameObj(7);
  const action={type:3,id:11,actionType:0x0403,targetId:20,action:{properties:[],ranges:[],fadeCurve:4}};
  const common=[{type:4,id:10,actionIds:[11]},action];
  const objects=[BankSound(properties)];
  backend._RegisterBank("common",common,null,150);
  backend._RegisterBank("media",objects,resource,150);
  t.after(()=>{try {backend.Term();blue.resMan.Clear();} finally {blue.paths=previous.paths;blue.resMan=previous.manager;}});
  return {backend,context,resource,common,objects,action,calls,payloadStart,media};
}

async function BankSettled(backend, id)
{
  for(let i=0;i<100;i++)
  {
    const record=backend._playing.get(id);
    if(!record || record.loaded) return;
    await blue.resMan.Wait();
    await new Promise(resolve=>setImmediate(resolve));
  }
  assert.fail("direct bank playback did not settle");
}

test("bank playback posts through actual resources without a library or loadBuffer", async t=>
{
  const {backend,context,media,calls,payloadStart}=await BankFixture(t);
  const finished=[];
  const id=backend.PostEvent(10,7,0,{EventFinishedCallback:value=>finished.push(value)},"direct");
  assert.ok(id>0);
  await BankSettled(backend,id);
  assert.deepEqual(context.decoded,[media]);
  assert.equal(context.sources.length,1);
  assert.ok(context.sources[0].started);
  assert.equal(calls.filter(call=>call.start===payloadStart).length,1);
  context.sources[0].onended();
  assert.deepEqual(finished,[id]);
  assert.equal(backend._playing.has(id),false);
});

test("bank playback retains authored gain pitch finite loops and action plus initial delay", async t=>
{
  const {backend,action}=await BankFixture(t,{properties:[{id:0,value:-6},{id:1,value:1200},{id:34,value:0.25},{id:0x54,value:2}]});
  action.action.properties=[{id:0x39,value:100}];action.action.delayTimeMs=100;
  const result=await backend._LoadBankEvent(10,new AbortController().signal);
  const voice=result.voices[0];
  assert.equal(voice.gain,10**(-6/20));assert.equal(voice.playbackRate,2);
  assert.equal(voice.playCount,2);assert.equal(voice.loop,false);assert.equal(voice.delayMs,350);
});

test("stopping one pending bank voice does not cancel the shared resource read",async t=>
{
  const entered=BankDeferred(),gate=BankDeferred();t.after(()=>gate.resolve());
  const {backend,context,calls,payloadStart}=await BankFixture(t,{beforeMedia:async()=>{entered.resolve();await gate.promise;}});
  const a=backend.PostEvent(10,7,0,{EventFinishedCallback(){}},"direct");
  const b=backend.PostEvent(10,7,0,{EventFinishedCallback(){}},"direct");
  assert.ok(a>0 && b>0);await entered.promise;
  backend.ExecuteActionOnPlayingID("stop",a);
  assert.equal(calls.find(call=>call.start===payloadStart).signal.aborted,false);
  gate.resolve();await BankSettled(backend,b);
  assert.equal(context.sources.length,1);assert.ok(context.sources[0].started);
  assert.equal(backend._playing.has(a),false);
  assert.equal(calls.filter(call=>call.start===payloadStart).length,1);
});

test("unload and same-name replacement reject an old bank decode without starting a voice",async t=>
{
  const {backend,context,resource,objects}=await BankFixture(t);
  const entered=BankDeferred(),gate=BankDeferred();t.after(()=>gate.resolve());
  context.decodeAudioData=async()=>{entered.resolve();await gate.promise;return {duration:0.1,numberOfChannels:1,sampleRate:48000};};
  const id=backend.PostEvent(10,7,0,{EventFinishedCallback(){}},"direct");
  assert.ok(id>0);await entered.promise;
  backend.UnloadBank("media");backend._RegisterBank("media",objects,resource,150);
  gate.resolve();await BankSettled(backend,id);
  assert.equal(context.sources.length,0);assert.equal(backend._playing.has(id),false);
  const next=backend.PostEvent(10,7,0,{EventFinishedCallback(){}},"direct");
  await BankSettled(backend,next);assert.equal(context.sources.length,1);
});

test("bank playback refuses missing ambiguous and unsupported media paths",async t=>
{
  const {backend,resource,action}=await BankFixture(t);
  backend._RegisterBank("duplicate-media",[],resource,150);
  await assert.rejects(backend._LoadBankEvent(10,new AbortController().signal),/Ambiguous.*media.*200/u);
  backend.UnloadBank("duplicate-media");
  action.action.ranges=[{id:0x39,min:0,max:2}];
  await assert.rejects(backend._LoadBankEvent(10,new AbortController().signal),/Unsupported.*action/u);
  action.action.ranges=[];
  resource.GetMediaIndex().delete(200);
  await assert.rejects(backend._LoadBankEvent(10,new AbortController().signal),/Missing.*media.*200/u);
});

test("bank decode refusal finishes through existing playback cleanup",async t=>
{
  const {backend,context}=await BankFixture(t);const finished=[];
  context.decodeAudioData=async()=>{throw new Error("decoder refused");};
  const id=backend.PostEvent(10,7,0,{EventFinishedCallback:value=>finished.push(value)},"direct");
  assert.ok(id>0);await BankSettled(backend,id);
  assert.deepEqual(finished,[id]);assert.equal(context.sources.length,0);
});

test("bank playback realizes an authored infinite loop through PostEvent", async t =>
{
  const {backend,context}=await BankFixture(t,{properties:[{id:0x54,value:0}]});
  const finished=[];
  const id=backend.PostEvent(10,7,0,{EventFinishedCallback:value=>finished.push(value)},"direct");
  assert.ok(id>0);
  await BankSettled(backend,id);
  assert.equal(context.sources.length,1);
  assert.equal(context.sources[0].loop,true);
  assert.ok(context.sources[0].started);
  assert.deepEqual(finished,[]);
  backend.ExecuteActionOnPlayingID("stop",id);
  assert.deepEqual(finished,[id]);
});
