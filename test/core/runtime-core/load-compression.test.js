import assert from "node:assert/strict";
import test, { after } from "node:test";
import { Worker } from "node:worker_threads";
import { Backend, CjsLibrary, CjsWebGLProbe, Tr2PlatformInfo, Tr2VideoAdapter } from "../../../npm/dist/core/index.js";
import { CjsBrowserBackend } from "../../../npm/dist/core/platform/CjsBrowserBackend.js";
import { BlueResManQueue } from "../../../npm/dist/blue/interfaces/IBlueResMan.js";
import { blue, BlueResMan, BluePaths, BlueOS } from "../../../npm/dist/blue/index.js";
import { BeCallbackMan } from "../../../npm/dist/blue/services/BlueCallbackMan.js";
import { TriTextureRes } from "../../../npm/dist/trinity/resources/texture/TriTextureRes.js";
import { selectCompression } from "../../../npm/dist/resource/codecs/bcn/core/compressionPolicy.js";
import { HoldFrameLoop } from "../../support/frameLoop.js";

const proof = () => ({ sample: { status: "proven" }, filter: { status: "proven" }, texture3D: { status: "unproven" } });
const proofs = () => Object.fromEntries(["bc1-rgba-unorm", "bc1-rgba-unorm-srgb", "bc3-rgba-unorm", "bc4-r-unorm", "bc5-rg-unorm"].map(name => [name, proof()]));
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

function packet(format = 28)
{
    const data = new Uint8Array(8 * 8 * 4);
    for (let i = 0; i < data.length; i += 4) data.set([45, 100, 200, 255], i);
    return { description: { type: 2, format, width: 8, height: 8, depth: 1, mipCount: 1, arraySize: 1 }, data };
}

// Only transport is adapted: CjsLibrary registers the real modules before Blue starts BeCallbackMan.
let terminated = 0;
BeCallbackMan.SetWorkerFactory(() => {
    const thread = new Worker(new URL("../../resource/fixtures/callback-man-thread.mjs", import.meta.url));
    const listeners = new Map();
    return {
        postMessage: (message, transfer) => thread.postMessage(message, transfer),
        terminate() { terminated++; void thread.terminate(); },
        addEventListener(type, callback) {
            const listener = value => callback(type === "message" ? { data: value } : { error: value, message: String(value) });
            listeners.set(type, listener); thread.on(type, listener);
        },
        removeEventListener(type) { thread.off(type, listeners.get(type)); listeners.delete(type); }
    };
});
after(() => BeCallbackMan.Stop());

async function startup(t, { formatProofs = proofs(), features = ["texture-compression-bc"], settings = {}, source = packet(), initialize = true, backend = Backend.WEBGPU } = {})
{
    const adapter = Object.assign(new Tr2VideoAdapter(), { features, enabledFeatures: features, formatProofs });
    t.mock.method(Tr2PlatformInfo, "Detect", async () => new Tr2PlatformInfo({ backend, adapter: backend === Backend.WEBGPU ? adapter : null,
        webgl: backend === Backend.WEBGL2 ? new CjsWebGLProbe({ available:true, formatProofs,
            limits:{MAX_VERTEX_TEXTURE_IMAGE_UNITS:16,MAX_TEXTURE_IMAGE_UNITS:16} }) : null }));
    const lost = deferred(), canvas = new EventTarget();
    const context = { lost:false, isContextLost() { return this.lost; } };
    t.mock.method(CjsBrowserBackend, "create", async ({ report }) => ({
        name: report.effective, canvas, _gl:context, webgpu: { GetDevice: () => ({ features: new Set(features), limits: {}, lost: lost.promise }) },
        GetEffectConfiguration: () => ({}), Destroy() {}
    }));
    // DDS DX10 fixture: uncompressed RGBA8, one 8x8 2D image.
    const bytes = new Uint8Array(148 + source.data.length), header = new DataView(bytes.buffer);
    for (const [offset, value] of [[0,0x20534444],[4,124],[8,0x100f],[12,8],[16,8],[20,32],[28,1],
        [76,32],[80,4],[84,0x30315844],[108,0x1000],[128,source.description.format],[132,3],[140,1]])
        header.setUint32(offset, value, true);
    bytes.set(source.data,148);
    const owners = { resMan: new BlueResMan(), paths: new BluePaths(), os: new BlueOS(), sof: null };
    const library = new CjsLibrary({ backends: { given: [backend], webgpu: { device: { requiredFeatures: features } } },
        settings, callbackMan: { threadCount: 1 }, resMan: { source: { Read: () => bytes } } });
    const previous = { resMan: blue.resMan, paths: blue.paths, os: blue.os, sof: blue.sof };
    Object.assign(blue, { resMan: owners.resMan, paths: owners.paths, os: owners.os });
    t.after(async () =>
    {
        await library.Shutdown();
        Object.assign(blue, previous);
    });
    if (initialize) {
        await library.Initialize({ sof: null, canvas });
        assert.equal(owners.resMan.GetObjectLoader("dds"), TriTextureRes.readImageResource);
    }
    return { library, owners, lost, canvas, context };
}

test("registered texture loading runs the real callback job and publishes compressed bytes and diagnostic", async t => {
    const { owners } = await startup(t);
    const jobs = t.mock.method(BeCallbackMan, "Add__Name");
    const texture = await owners.resMan.FetchResource("res:/colour.dds", { textureRole: "colour" });
    assert.equal(texture.GetBitmap().GetFormat(), 71);
    assert.equal(texture.GetBitmap().GetRawData().length, 32);
    assert.equal(texture.compression.outcome, "compressed");
    assert.equal(texture.compression.requested, true);
    assert.deepEqual(jobs.mock.calls.map(call => call.arguments[0]), ["dds.compress"]);
    assert.equal(jobs.mock.calls[0].arguments[1].format, 5);
    assert.equal(terminated, 0);
    texture.compression.activeFeatures.length = 0;
    const later = await owners.resMan.FetchResource("res:/later.dds", { textureRole: "colour" });
    assert.equal(later.compression.outcome, "compressed", "published diagnostics do not mutate installed evidence");
    const same = await owners.resMan.FetchResource("res:/colour.dds", { textureRole: "data", reload: true });
    assert.equal(same, texture);
    assert.equal(same.compression.role, "colour", "a handle retains its original promised output on reload");
});

test("unknown roles, failed filter proof, unproven 3D and partial edges never enqueue encoding", async t => {
    const formatProofs = proofs(); formatProofs["bc1-rgba-unorm"].filter.status = "failed";
    const { owners } = await startup(t, { formatProofs });
    const jobs = t.mock.method(BeCallbackMan, "Add__Name");
    const unknown = await owners.resMan.FetchResource("res:/unknown.dds");
    assert.equal(unknown.compression.reason, "unknown-texture-role");
    const failed = await owners.resMan.FetchResource("res:/failed.dds", { textureRole: "colour" });
    assert.equal(failed.compression.reason, "bc1-rgba-unorm:filter:failed");
    assert.equal(failed.GetBitmap().GetFormat(), 28);
    assert.equal(jobs.mock.callCount(), 0);
    const request = { enabled: true, backend: Backend.WEBGPU, role: "colour", features: ["texture-compression-bc", "texture-compression-bc-sliced-3d", "texture-compression-unaligned"], formatProofs: proofs() };
    const volume = packet(); volume.description.type = 3; volume.description.depth = 4;
    assert.match(selectCompression(volume, request).reason, /texture3D:unproven/);
    const partial = packet(); partial.description.width = 7;
    assert.equal(selectCompression(partial, request).reason, "unaligned-compression-unproven");
    assert.equal(selectCompression(packet(), { ...request, features: [] }).reason, "missing-active-texture-compression-bc");
    assert.equal(selectCompression(packet(), { ...request, backend: Backend.WEBGL2, features: [] }).mode, 5);
    assert.match(selectCompression(packet(29), { ...request, formatProofs: { "bc1-rgba-unorm": proof() } }).reason, /srgb:sample:unproven/);
});

for (const boundary of ["decode", "compression"])
test(`backend replacement during ${boundary} declines stale optional encoding without dropping the load`, async t => {
    const { owners, library } = await startup(t);
    const reached = deferred(), resume = deferred();
    const jobs = [];
    const add = BeCallbackMan.Add__Name;
    t.mock.method(BeCallbackMan, "Add__Name", async function (...args) {
        jobs.push(args[0]);
        const output = await add.apply(this, args);
        if (boundary === "compression") { reached.resolve(); await resume.promise; }
        return output;
    });
    if (boundary === "decode") {
        const read = owners.resMan.ReadFormatOnce;
        t.mock.method(owners.resMan, "ReadFormatOnce", async function (...args) {
            const bitmap = await read.apply(this, args); reached.resolve(); await resume.promise; return bitmap;
        });
    }
    const loading = owners.resMan.FetchResource(`res:/${boundary}.dds`, { textureRole: "colour" });
    await reached.promise;
    await library.Shutdown();
    await library.Initialize({ sof: null }); // Same cache, now explicitly no canvas/GPU-free.
    resume.resolve();
    const texture = await loading;
    assert.equal(texture.GetBitmap().GetFormat(), 28);
    assert.equal(texture.compression.reason, "selected-backend-changed-during-load");
    assert.equal(texture.compression.outcome, "skipped");
    assert.deepEqual(jobs, boundary === "decode" ? [] : ["dds.compress"]);
    assert.equal(terminated, 0, "the shared callback worker is not owned by this texture load");
});

test("LOAD preferences remain current while new device proof replaces prior proof", async t => {
    const { library, owners } = await startup(t, { settings: { compressUncompressedTextures: false } });
    library.SetConfiguration({ settings: { compressUncompressedTextures: true } });
    await library.Shutdown(); await library.Initialize({ sof: null });
    const reused = await owners.resMan.FetchResource("res:/reused.dds", { textureRole: "colour" });
    assert.equal(reused.compression.requested, true);
    assert.equal(reused.compression.reason, "selected-backend-has-no-BC-compression-policy");
    await library.Shutdown();
    const fresh = { ...owners, resMan: new BlueResMan() };
    blue.resMan = fresh.resMan;
    await library.Initialize({ sof: null });
    const changed = await fresh.resMan.FetchResource("res:/fresh.dds", { textureRole: "colour" });
    assert.equal(changed.compression.requested, true);
    assert.equal(changed.compression.backend, Backend.GPU_FREE);
    assert.equal(changed.GetBitmap().GetFormat(), 28);
});

test("worker failure keeps original bytes; cancellation publishes no compressed result or worker destruction", async t => {
    const { owners } = await startup(t);
    const add = BeCallbackMan.Add__Name;
    const jobs = t.mock.method(BeCallbackMan, "Add__Name", function (name, payload, ...rest) {
        return add.call(this, name, { ...payload, format: 99 }, ...rest);
    });
    const failed = await owners.resMan.FetchResource("res:/worker-failed.dds", { textureRole: "colour" });
    assert.equal(failed.GetBitmap().GetFormat(), 28);
    assert.match(failed.compression.reason, /^worker-failed:/);
    jobs.mock.restore();
    const reached = deferred(), resume = deferred(), controller = new AbortController();
    t.mock.method(BeCallbackMan, "Add__Name", async function (...args) {
        const result = await add.apply(this, args); reached.resolve(); await resume.promise; return result;
    });
    const loading = owners.resMan.FetchResource("res:/cancel.dds", { textureRole: "colour", signal: controller.signal });
    const rejected = assert.rejects(loading, /cancel|abort/i);
    await reached.promise; controller.abort(); resume.resolve(); await rejected;
    assert.equal(terminated, 0);
});

test("device loss removes encoding authority for subsequent loads", async t => {
    const { owners, lost } = await startup(t);
    lost.resolve({ reason: "unknown" }); await new Promise(resolve => setImmediate(resolve));
    const jobs = t.mock.method(BeCallbackMan, "Add__Name");
    const texture = await owners.resMan.FetchResource("res:/lost.dds", { textureRole: "colour" });
    assert.equal(texture.GetBitmap().GetFormat(), 28);
    assert.equal(jobs.mock.callCount(), 0);
});

test("startup failure preserves installed policy until explicit shutdown; later startup selects fresh evidence", async t => {
    const { library, owners } = await startup(t, { initialize: false });
    const install = t.mock.method(TriTextureRes, "configureLoadCompression");
    const register = owners.os.RegisterForTicks;
    const registration = t.mock.method(owners.os, "RegisterForTicks", function (object, name) {
        if (name === "CjsLibrarySettings") throw new Error("startup tick failure");
        return register.call(this, object, name);
    });
    await assert.rejects(library.Initialize({ sof: null, canvas: {} }), /startup tick failure/);
    assert.equal(install.mock.callCount(), 1, "policy is installed before Blue and Library ticks");
    assert.notEqual(library.backend, null, "startup failure does not roll back backend ownership");
    await library.Shutdown();
    assert.equal(library.backend, null);
    registration.mock.restore();
    await library.Initialize({ sof: null });
    const jobs = t.mock.method(BeCallbackMan, "Add__Name");
    const texture = await owners.resMan.FetchResource("res:/failed-startup.dds", { textureRole: "colour" });
    assert.equal(texture.GetBitmap().GetFormat(), 28);
    assert.equal(jobs.mock.callCount(), 0);
});

test("sRGB output uses its own proven format through the registered load route", async t => {
    const { owners } = await startup(t, { source: packet(29) });
    const texture = await owners.resMan.FetchResource("res:/srgb.dds", { textureRole: "colour" });
    assert.equal(texture.GetBitmap().GetFormat(), 72);
    assert.equal(texture.compression.outputFormat, 72);
});

test("device loss during startup cannot reinstall dead-device encoding evidence", async t => {
    const { library, owners, lost } = await startup(t, { initialize: false });
    lost.resolve({ reason: "unknown" });
    await library.Initialize({ sof: null, canvas: {} });
    const jobs = t.mock.method(BeCallbackMan, "Add__Name");
    const texture = await owners.resMan.FetchResource("res:/startup-loss.dds", { textureRole: "colour" });
    assert.equal(texture.GetBitmap().GetFormat(), 28);
    assert.equal(jobs.mock.callCount(), 0);
});

for (const before of [false, true])
test(`WebGL context loss ${before ? "during startup" : "after startup"} revokes texture encoding evidence`, async t => {
    const { library, owners, canvas, context } = await startup(t, { backend:Backend.WEBGL2, initialize:false });
    const add = t.mock.method(canvas, "addEventListener"), remove = t.mock.method(canvas, "removeEventListener");
    if (before) context.lost=true;
    await library.Initialize({ sof: null, canvas });
    if (!before) { context.lost=true; canvas.dispatchEvent(new Event("webglcontextlost")); }
    const jobs = t.mock.method(BeCallbackMan, "Add__Name");
    const texture = await owners.resMan.FetchResource("res:/context-lost.dds", { textureRole:"colour" });
    assert.equal(texture.GetBitmap().GetFormat(),28);
    assert.equal(jobs.mock.callCount(),0);
    assert.equal(library.GetBackendDecision().committed,false);
    await library.Shutdown();
    assert.equal(add.mock.callCount(),1);
    assert.deepEqual(remove.mock.calls[0].arguments,add.mock.calls[0].arguments);
});

for (const revoke of [false, true])
test(`MAIN preparation ${revoke ? "declines revoked" : "publishes current"} encoded output`, async t => {
    const { library, owners } = await startup(t);
    const queued = deferred();
    const add = owners.resMan.AddToQueue;
    let texture;
    t.mock.method(owners.resMan, "AddToQueue", function (queue, callback, context, ...rest) {
        // The texture has completed its real encoder job when native _LoadAsync queues preparation.
        if (queue === BlueResManQueue.BRMQ_MAIN && context === texture && texture.loadedBitmap !== null) {
            HoldFrameLoop(t);
            queued.resolve();
        }
        return add.call(this, queue, callback, context, ...rest);
    });
    texture = owners.resMan.GetResource("res:/queued.dds", { textureRole:"colour" });
    const ready = owners.resMan.FetchResource("res:/queued.dds");
    await queued.promise;
    assert.equal(texture.loadedBitmap.GetFormat(),71,"encoding has completed before MAIN runs");
    assert.equal(texture.IsPrepared(),false);
    if (revoke) { await library.Shutdown(); await library.Initialize({ sof: null }); }
    owners.resMan.Update();
    await ready;
    assert.equal(texture.GetBitmap().GetFormat(),revoke ? 28 : 71);
    assert.equal(texture.compression.outcome,revoke ? "skipped" : "compressed");
    assert.equal(texture.compression.outputBytes,revoke ? 256 : 32);
    if (revoke) {
        assert.equal(texture.compression.reason,"selected-backend-changed-during-load");
        assert.deepEqual(texture.GetBitmap().GetRawData(),packet().data,"revoked publication keeps the original decoded bytes");
    } else {
        const published=texture.GetBitmap();
        await library.Shutdown(); await library.Initialize({ sof: null });
        const cached=await owners.resMan.FetchResource("res:/queued.dds");
        assert.equal(cached.GetBitmap(),published,"completed cached resources are outside pending-publication policy");
        const copy = new TriTextureRes();
        assert.equal(copy.CreateFromHostBitmap(published),true);
        assert.equal(copy.GetBitmap(),published,"successful publication consumes the temporary fallback record");
    }
});

test("registered texture packs encode R8/RG8 after mip generation and preserve wider storage", async t => {
    const { owners } = await startup(t);
    const jobs = t.mock.method(BeCallbackMan,"Add__Name");
    for (const [channels,format] of [["r",80],["rg",83],["rgb",87],["rgba",87]]) {
        const path=`dynamic:/texturepack/res:/pack.dds:${channels}`;
        const texture=await owners.resMan.FetchResource(path);
        assert.equal(texture.GetBitmap().GetFormat(),format);
        assert.equal(texture.GetBitmap().GetTrueMipCount(),4);
        assert.equal(texture.compression.role,"pack");
        if (channels.length<3) assert.equal(texture.compression.outcome,"compressed");
        else assert.equal(texture.compression.reason,"pack-output-is-not-R8-or-RG8");
        if (channels==="rg") {
            const reloaded=await owners.resMan.FetchResource(path,{reload:true});
            assert.equal(reloaded,texture);
            assert.equal(reloaded.GetBitmap().GetFormat(),83,"the recipe retains its explicit pack role on reload");
        }
    }
    assert.deepEqual(jobs.mock.calls.filter(call=>call.arguments[0]==="dds.compress").map(call=>[call.arguments[0],call.arguments[1].format]),
        [["dds.compress",8],["dds.compress",9],["dds.compress",9]]);
});

test("pack encoding isolates failed format proof and retains original output on worker failure", async t => {
    const formatProofs=proofs(); formatProofs["bc4-r-unorm"].sample.status="failed";
    const { owners } = await startup(t,{formatProofs});
    const scalar=await owners.resMan.FetchResource("dynamic:/texturepack/res:/pack.dds:r");
    assert.equal(scalar.GetBitmap().GetFormat(),61);
    assert.equal(scalar.compression.reason,"bc4-r-unorm:sample:failed");
    const pair=await owners.resMan.FetchResource("dynamic:/texturepack/res:/pack.dds:rg");
    assert.equal(pair.GetBitmap().GetFormat(),83,"failed BC4 proof does not remove BC5 support");
    const add=BeCallbackMan.Add__Name;
    t.mock.method(BeCallbackMan,"Add__Name",function(name,payload,...rest){
        return add.call(this,name,name==="dds.compress" ? {...payload,format:99} : payload,...rest);
    });
    const failed=await owners.resMan.FetchResource("dynamic:/texturepack/res:/other.dds:rg");
    assert.equal(failed.GetBitmap().GetFormat(),49);
    assert.match(failed.compression.reason,/^worker-failed:/);
});

for (const cancel of [false,true])
test(`pack worker completion ${cancel ? "cannot publish after cancellation" : "declines changed-backend encoding"}`, async t => {
    const { owners,library }=await startup(t);
    const reached=deferred(),resume=deferred(),add=BeCallbackMan.Add__Name;
    t.mock.method(BeCallbackMan,"Add__Name",async function(...args){
        const result=await add.apply(this,args);
        if(args[0]==="dds.compress") { assert.equal(result.description.format,80); reached.resolve(); await resume.promise; }
        return result;
    });
    const load=TriTextureRes.prototype.LoadPipeline;
    let execution;
    t.mock.method(TriTextureRes.prototype,"LoadPipeline",function(...args){
        execution=load.apply(this,args); return execution;
    });
    const path="dynamic:/texturepack/res:/delayed.dds:r";
    const texture=owners.resMan.GetResource(path),ready=owners.resMan.FetchResource(path);
    await reached.promise;
    if(cancel) {
        const rejected=assert.rejects(ready,/cancel/i);
        texture.CancelPendingLoad(); resume.resolve(); await rejected;
        assert.equal(await execution,false);
        assert.equal(texture.GetBitmap(),null);
        assert.equal(texture.IsPrepared(),false);
    } else {
        await library.Shutdown(); await library.Initialize({ sof: null }); resume.resolve();
        await ready; assert.equal(await execution,true);
        assert.equal(texture.GetBitmap().GetFormat(),61);
        assert.equal(texture.compression.reason,"selected-backend-changed-during-load");
    }
    assert.equal(terminated,0,"late jobs never terminate the shared encoder worker");
});
