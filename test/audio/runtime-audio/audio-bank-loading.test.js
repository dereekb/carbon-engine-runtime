import test from "node:test";
import assert from "node:assert/strict";
import { blue, BluePaths, BlueResMan, CjsBlueResFileSystemFetch } from "../../../npm/dist/blue/index.js";
import { CjsAudioSystem, CjsWebAudioSoundEngine, AudStaticDataRepository, AudSettings, AudEmitter } from "../../../npm/dist/audio/index.js";
import { AudioBufferRes } from "../../../npm/dist/audio/resources/index.js";
import { CjsBnkFormat } from "../../../npm/dist/resource/formats/bnk/CjsBnkFormat.js";
import { FakeDynamicsCompressor, FakeAnalyser } from "../../support/webAudioNodes.js";
import "../../support/frameLoop.js";

const text = value => Array.from(new TextEncoder().encode(value));
const u32 = value => [value & 255, value >>> 8 & 255, value >>> 16 & 255, value >>> 24 & 255];
const chunk = (tag, bytes) => [...text(tag), ...u32(bytes.length), ...bytes];
const entry = (type, id, bytes) => [type, ...u32(bytes.length + 4), ...u32(id), ...bytes];
const hirc = entries => chunk("HIRC", [...u32(entries.length), ...entries.flat()]);
const header = chunk("BKHD", [...u32(150), ...u32(7), ...u32(0)]);
const eventBank = id => Uint8Array.from([...header, ...hirc([entry(4, id, [0])])]);
const initBank = Uint8Array.from(header);

function deferred()
{
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return {promise, resolve};
}

function context()
{
    const param = () => ({value:1, setValueAtTime() {}, cancelScheduledValues() {}, linearRampToValueAtTime() {}});
    return {currentTime:0, destination:{}, createGain:() => ({gain:param(),connect() {},disconnect() {}}),
        createDynamicsCompressor:FakeDynamicsCompressor, createAnalyser:FakeAnalyser};
}

function setup(t, {files = {"/audio/common.bnk":eventBank(10)}, beforeRead = null, whole = false} = {})
{
    const previous = {paths:blue.paths, manager:blue.resMan};
    const calls = [];
    const paths = new BluePaths();
    paths.RegisterFileSystem(new CjsBlueResFileSystemFetch({paths:{res:"https://bank.invalid/"}, fetch:async (url, options) =>
    {
        const path = new URL(url).pathname;
        const range = options.headers.Range;
        calls.push({path, range, signal:options.signal});
        if (beforeRead !== null) await beforeRead(path, range);
        const bytes = files[path];
        if (typeof bytes === "number") return new Response(null, {status:bytes});
        if (bytes === undefined) return new Response(null, {status:404});
        if (whole) return new Response(bytes, {status:200});
        const [, a, b] = /^bytes=(\d+)-(\d+)$/u.exec(range);
        const start = Number(a), end = Math.min(Number(b), bytes.length - 1);
        return new Response(bytes.slice(start, end + 1), {status:206, headers:{"Content-Range":`bytes ${start}-${end}/${bytes.length}`}});
    }}));
    blue.paths = paths;
    blue.resMan = new BlueResMan();
    blue.resMan.RegisterFormat(CjsBnkFormat);
    blue.resMan.RegisterExtension("bnk", AudioBufferRes, CjsBnkFormat);
    const repository = new AudStaticDataRepository();
    repository.Initialize({Events:{}, SoundBanks:{}, WemFileIDs:{}});
    const settings = new AudSettings();
    settings.soundbankLanguage = "";
    const backend = new CjsWebAudioSoundEngine({context:context(), repository});
    backend.Init(settings);
    t.after(() =>
    {
        try { backend.Term(); blue.resMan.Clear(); }
        finally { blue.paths = previous.paths; blue.resMan = previous.manager; }
    });
    return {backend, repository, settings, calls, files};
}

function load(backend, name)
{
    return new Promise(resolve => backend.LoadBank(name, resolve));
}

test("metadata-only and header-only banks become ready without DATA", async t =>
{
    setup(t, {files:{"/audio/common.bnk":eventBank(10), "/audio/init.bnk":initBank}});
    const common = await blue.resMan.FetchResource("res:/Audio/Common.bnk");
    assert.equal(common.GetBankInfo().bankVersion, 150);
    assert.equal(common.GetBankInfo().hirc[0].id, 10);
    assert.equal(common.GetMediaIndex().size, 0);
    const init = await blue.resMan.FetchResource("res:/Audio/Init.bnk");
    assert.deepEqual(init.GetBankInfo().hirc, []);
    assert.equal(init.GetMediaIndex().size, 0);
});

test("metadata scan reaches HIRC after DATA without requesting the DATA body", async t =>
{
    const data = Array(4096).fill(123);
    const bytes = Uint8Array.from([...header, ...chunk("DIDX", [...u32(200), ...u32(0), ...u32(data.length)]), ...chunk("DATA", data), ...hirc([entry(4, 10, [0])])]);
    const {calls} = setup(t, {files:{"/audio/media.bnk":bytes}});
    const resource = await blue.resMan.FetchResource("res:/Audio/Media.bnk");
    assert.equal(resource.GetBankInfo().hirc[0].id, 10);
    assert.equal(resource.GetMediaIndex().get(200).length, 4096);
    const dataStart = header.length + 20 + 8;
    assert.ok(calls.every(call =>
    {
        const [, a, b] = /^bytes=(\d+)-(\d+)$/u.exec(call.range);
        return Number(b) < dataStart || Number(a) >= dataStart + data.length;
    }));
    const cached = CjsBnkFormat.resCache.Get("res:/Audio/Media.bnk");
    const plain = value => value === null || typeof value !== "object"
        || ((!ArrayBuffer.isView(value) && !(value instanceof ArrayBuffer)) && Object.values(value).every(plain));
    assert.ok(plain(cached), "the format cache has no HIRC payload views");
});

test("normal LoadBank publishes typed records before its asynchronous success callback", async t =>
{
    const gate = deferred();
    t.after(() => gate.resolve());
    const {backend} = setup(t, {beforeRead:() => gate.promise});
    const outcomes = [];
    let published = null;
    const pending = new Promise(resolve => backend.LoadBank("Common.bnk", ok =>
    {
        outcomes.push(ok);
        published = backend._bankObjects.get("common.bnk") ?? null;
        resolve(ok);
    }));
    assert.deepEqual(outcomes, [], "not loaded before actual I/O completes");
    assert.throws(() => backend._FindBankObject(10), /Missing/u);
    gate.resolve();
    assert.equal(await pending, true);
    assert.deepEqual(outcomes, [true]);
    assert.equal(published.objects.get(10).id, 10);
    assert.deepEqual(backend._ResolveBankEvent(10), []);
});

test("normal LoadBank reports actual missing and malformed-bank failures", async t =>
{
    const {backend} = setup(t, {files:{"/audio/broken.bnk":Uint8Array.from(chunk("NOPE", []))}});
    assert.equal(await load(backend, "Missing.bnk"), false);
    assert.equal(await load(backend, "Broken.bnk"), false);
    assert.equal(backend._bankObjects.size, 0);
});

for (const end of ["UnloadBank", "ClearBanks", "Term"])
{
    test(`pending bank ${end} cannot publish stale records or cancel a shared resource`, async t =>
    {
        const gate = deferred();
        t.after(() => gate.resolve());
        const {backend, calls} = setup(t, {beforeRead:() => gate.promise});
        const outcomes = [];
        const pending = new Promise(resolve => backend.LoadBank("Common.bnk", ok => {outcomes.push(ok);resolve(ok);}));
        assert.deepEqual(outcomes, []);
        const shared = blue.resMan.GetResource("res:/Audio/Common.bnk");
        const ready = blue.resMan.Ready(shared);
        backend[end]("Common.bnk");
        gate.resolve();
        assert.equal(await pending, false);
        await ready;
        assert.equal(shared.GetBankInfo().hirc[0].id, 10);
        assert.equal(backend._bankObjects.size, 0);
        assert.ok(calls.every(call => !call.signal.aborted));
    });
}

test("unload then same-name load cannot be overwritten by the old completion", async t =>
{
    const gate = deferred();
    t.after(() => gate.resolve());
    const {backend} = setup(t, {beforeRead:() => gate.promise});
    const old = load(backend, "Common.bnk");
    backend.UnloadBank("Common.bnk");
    const newer = load(backend, "Common.bnk");
    gate.resolve();
    assert.equal(await old, false);
    assert.equal(await newer, true);
    assert.deepEqual(backend._ResolveBankEvent(10), []);
});

test("language snapshot uses the configured folder and falls back only on missing", async t =>
{
    const {backend, repository, settings, calls, files} = setup(t);
    backend.Term();
    settings.soundbankLanguage = "English(US)";
    backend.Init(settings);
    settings.soundbankLanguage = "Changed";
    assert.equal(await load(backend, "Common.bnk"), true);
    assert.equal(calls[0].path, "/audio/english(us)/common.bnk");
    assert.ok(calls.some(call => call.path === "/audio/common.bnk"));
    assert.ok(calls.every(call => !call.path.includes("Changed")));
    files["/audio/english(us)/denied.bnk"] = 403;
    assert.equal(await load(backend, "Denied.bnk"), false);
    assert.ok(calls.every(call => call.path !== "/audio/denied.bnk"));
    repository.Initialize({Events:{}, SoundBanks:{"Essential.bnk":{EssentialSoundBank:true}}, WemFileIDs:{}});
    files["/audio/essential_media/essential.bnk"] = eventBank(30);
    assert.equal(await load(backend, "Essential.bnk"), true);
    assert.ok(calls.some(call => call.path === "/audio/essential_media/essential.bnk"));
});

test("whole200 bank backing is reused for metadata and a later member", async t =>
{
    const media = text("OggS1234");
    const bytes = Uint8Array.from([...header, ...chunk("DIDX", [...u32(200), ...u32(0), ...u32(media.length)]), ...chunk("DATA", media), ...hirc([entry(4, 10, [0])])]);
    const {backend, calls} = setup(t, {files:{"/audio/media.bnk":bytes}, whole:true});
    assert.equal(await load(backend, "Media.bnk"), true);
    assert.deepEqual(backend._ResolveBankEvent(10), []);
    const member = await blue.resMan.FetchResource("res:/Audio/Media.bnk?mediaID=200");
    assert.deepEqual(Array.from(await member.GetByteView()), media);
    assert.equal(calls.length, 1);
});

test("System installs default settings once and respects caller replacement", async t =>
{
    setup(t, {files:{"/custom/init.bnk":initBank, "/custom/common.bnk":eventBank(10)}});
    const system = new CjsAudioSystem({audioMetadata:{Events:{},SoundBanks:{},WemFileIDs:{}},createContext:context});
    t.after(() => system.Dispose());
    assert.equal(system.manager.settings.baseSoundbankPath, "res:/Audio");
    const replacement = new AudSettings();
    replacement.baseSoundbankPath = "res:/Custom";
    replacement.soundbankLanguage = "";
    system.manager.UpdateSettings(replacement);
    system.Attach();
    assert.equal(system.Enable(["Common.bnk"]), true);
    assert.equal(system.manager.settings, replacement);
    assert.equal(system.manager.GetSoundBankStatus("Common.bnk"), "loading");
    let replay = 0;
    system.manager.RegisterEventAfterSoundBankLoad("Common.bnk", "event", {PostEvent()
    {
        assert.deepEqual(system.backend._ResolveBankEvent(10), []);
        replay++;
    }});
    await blue.resMan.Wait();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(system.manager.GetSoundBankStatus("Common.bnk"), "loaded");
    assert.equal(replay, 1);
});


test("HIRC storage remains bounded after whole-bank payload release", async t =>
{
    const metadata = hirc([entry(4, 10, [0])]);
    const bytes = Uint8Array.from([...header, ...metadata, ...chunk("DATA", Array(4096).fill(0))]);
    const {backend} = setup(t, {files:{"/audio/common.bnk":bytes},whole:true});
    assert.equal(await load(backend,"Common.bnk"),true);
    const bank = backend._bankObjects.get("common.bnk");
    const resource = bank.resource;
    const hircLength = metadata.length-8;
    assert.equal(resource.GetMemoryUsage(),bytes.length+hircLength);
    assert.equal(resource.GetBankInfo().hirc[0].payload.buffer.byteLength,hircLength);
    resource.RemoveCachedData();
    assert.equal(resource.GetMemoryUsage(),hircLength);
    const {payload,...execution}=resource.GetBankInfo().hirc[0];
    assert.equal(payload.buffer.byteLength,hircLength,"resource still owns its original parser view");
    assert.deepEqual(bank.objects.get(10),execution);
    assert.deepEqual(backend._ResolveBankEvent(10),[]);
});

test("resource reload replaces metadata without rewriting a loaded bank registration", async t =>
{
    const {backend,calls,files} = setup(t);
    assert.equal(await load(backend,"Common.bnk"),true);
    const bank = backend._bankObjects.get("common.bnk");
    const oldObject = bank.objects.get(10);
    files["/audio/common.bnk"] = eventBank(20);
    const before = calls.length;
    bank.resource.Reload();
    await blue.resMan.Ready(bank.resource);
    assert.equal(bank.resource.GetBankInfo().hirc[0].id,20);
    assert.equal(bank.objects.get(10),oldObject);
    assert.deepEqual(backend._ResolveBankEvent(10),[]);
    assert.equal(calls.length-before,1,"plain cached directory locates only HIRC on reload");
    backend.UnloadBank("Common.bnk");
    assert.throws(()=>backend._FindBankObject(10),/Missing/u);
    assert.equal(await load(backend,"Common.bnk"),true);
    assert.deepEqual(backend._ResolveBankEvent(20),[]);
});

test("incomplete HIRC listing cannot publish a successful bank", async t =>
{
    const bytes=Uint8Array.from([...header,...chunk("HIRC",[...u32(2),...entry(4,10,[0])])]);
    const {backend}=setup(t,{files:{"/audio/common.bnk":bytes}});
    assert.equal(await load(backend,"Common.bnk"),false);
    assert.equal(backend._bankObjects.size,0);
});


test("new LoadBank after Term cannot acquire or publish using retained hook settings", async t =>
{
    const {backend,calls}=setup(t);
    backend.Term();
    assert.equal(backend.IsInitialized(),false);
    assert.equal(await load(backend,"Common.bnk"),false);
    assert.equal(calls.length,0);
    assert.equal(backend._bankObjects.size,0);
});


test("normal cross-bank LoadBank drives queued emitter playback from parsed HIRC and DIDX", async t =>
{
    const media=text("OggS1234");
    const sound=[...u32(0x40001),0,...u32(200),...u32(media.length),0,
        0,0,0,0,...u32(0),...u32(0),0,0,0,0,
        0,...u32(0),0,0,0,0,0,0,0,0,0,0];
    const common=Uint8Array.from([...header,...hirc([
        entry(4,10,[1,...u32(11)]),
        entry(3,11,[3,4,...u32(20),0,0,0,4,...u32(0),...u32(0)]),
    ])]);
    const bank=Uint8Array.from([...header,...hirc([entry(2,20,sound)]),
        ...chunk("DIDX",[...u32(200),...u32(0),...u32(media.length)]),...chunk("DATA",media)]);
    const {calls}=setup(t,{files:{"/audio/init.bnk":initBank,"/audio/common.bnk":common,"/audio/media.bnk":bank}});
    const ctx=context();
    const sources=[],decoded=[];
    const param=()=>({value:0,setValueAtTime(value){this.value=value;},cancelScheduledValues(){},linearRampToValueAtTime(){}});
    ctx.createPanner=()=>({connect(){},disconnect(){},positionX:param(),positionY:param(),positionZ:param(),orientationX:param(),orientationY:param(),orientationZ:param()});
    ctx.createBufferSource=()=>
    {
        const source={connect(){},disconnect(){},playbackRate:param(),start(){this.started=true;},stop(){this.onended?.();}};
        sources.push(source);return source;
    };
    ctx.decodeAudioData=async bytes=>{decoded.push(Array.from(new Uint8Array(bytes)));return {duration:0.1,sampleRate:48000,numberOfChannels:1};};
    const system=new CjsAudioSystem({createContext:()=>ctx,audioMetadata:{
        Events:{direct:{eventID:10,maxRadiusAttenuation:500,isLoop:0,is2D:0,isVital:0,eventsStoppedBy:[],soundbanks:["Common.bnk","Media.bnk"]}},
        SoundBanks:{"Common.bnk":{EssentialSoundBank:false},"Media.bnk":{EssentialSoundBank:false}},WemFileIDs:{},
    }});
    t.after(()=>system.Dispose());
    const settings=new AudSettings();settings.soundbankLanguage="";system.manager.UpdateSettings(settings);
    system.Attach();system.Enable(["Common.bnk","Media.bnk"]);
    assert.equal(system.manager.GetSoundBankStatus("Common.bnk"),"loading");
    const emitter=new AudEmitter();
    emitter.SetPosition([1,0,0],[0,1,0],[10,0,0]);emitter.Wake();
    assert.equal(emitter.SendEvent("direct"),0,"the event waits for actual bank registration");
    await blue.resMan.Wait();
    const until=Date.now()+1000;
    while (!sources[0]?.started && Date.now()<until) await new Promise(resolve=>setTimeout(resolve,1));
    assert.equal(system.manager.GetSoundBankStatus("Common.bnk"),"loaded");
    assert.equal(system.manager.GetSoundBankStatus("Media.bnk"),"loaded");
    assert.deepEqual(system.backend._ResolveBankEvent(10),[200]);
    for (const registered of system.backend._bankObjects.values())
    {
        assert.equal(hasEncodedStorage(registered.objects),false);
        assert.equal(hasEncodedStorage(registered.nodeBases),false);
    }
    assert.equal(sources.length,1);
    assert.equal(sources[0].started,true);
    assert.deepEqual(decoded,[media]);
    assert.equal(calls.filter(call=>call.path==="/audio/media.bnk" && call.range===`bytes=${bank.length-media.length}-${bank.length-1}`).length,1);
    sources[0].onended();
    assert.equal(emitter.GetPlayingEvents().size,0);
});


test("registered execution records retain no retired HIRC allocation after resource reload", async t =>
{
    const {backend,files}=setup(t);
    assert.equal(await load(backend,"Common.bnk"),true);
    const bank=backend._bankObjects.get("common.bnk");
    const oldBuffer=bank.resource.GetBankInfo().hirc[0].payload.buffer;
    assert.equal(bank.resource.GetMemoryUsage(),oldBuffer.byteLength);
    files["/audio/common.bnk"]=eventBank(20);
    bank.resource.Reload();
    await blue.resMan.Ready(bank.resource);
    assert.notEqual(bank.resource.GetBankInfo().hirc[0].payload.buffer,oldBuffer);
    assert.equal(bank.resource.GetMemoryUsage(),bank.resource.GetBankInfo().hirc[0].payload.buffer.byteLength);
    assert.equal(bank.objects.get(10).payload,undefined,"backend execution does not own encoded parser views");
    assert.equal(hasEncodedStorage(bank.objects),false);
    assert.equal(hasEncodedStorage(bank.nodeBases),false);
});


function hasEncodedStorage(value)
{
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return true;
    if (value instanceof Map) return Array.from(value.values()).some(hasEncodedStorage);
    return value !== null && typeof value === "object" && Object.values(value).some(hasEncodedStorage);
}
