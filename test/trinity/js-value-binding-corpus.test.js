// The jump-tunnel multi-effects hold Carbon's Tr2PyValueBinding in their "CameraCurve" curve set: three bindings from
// a curve's currentValue to the camera's fov, position and pointOfInterest, with both object ends left for the host to
// set. CjsJsValueBinding is registered under that name too, so these files build it.
//
// Game files are not committed; the test reads them through tools-core's service and skips when it is not running
// (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { blue, BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../npm/dist/blue/index.js";
import { LOADOBJECT_INIT_FLAG } from "../../npm/dist/global/consts/blue.js";
import { parse } from "yaml";
import { getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { MemStream } from "../../npm/dist/blue/io/MemStream.js";
import { BlackWriter } from "../../npm/dist/blue/formats/black/BlackWriter.js";
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";
import { YamlWriter } from "../../npm/dist/blue/formats/yaml/YamlWriter.js";
import { CjsJsValueBinding } from "../../npm/dist/trinity/index.js";
import { configureResourceManager } from "../support/configuredResMan.js";
import "../support/frameLoop.js";
import { clientResources } from "../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const PATHS = [
  "res:/fisfx/travel/kspace/kspace_jumptunnel_multieffect_01a.black",
  "res:/fisfx/travel/kspace/kspace_jumptunnel_multieffect_01b.black",
  "res:/fisfx/travel/abyssal/abyssal_jumptunnel_multieffect_01a.black"
];

test("Tr2PyValueBinding names CjsJsValueBinding", () =>
{
  assert.equal(getRegisteredConstructor("Tr2PyValueBinding"), CjsJsValueBinding);
  assert.equal(ClassInfo.exposeToBlue(CjsJsValueBinding).replaces, "Tr2PyValueBinding");
  assert.equal(ClassInfo.exposeToBlue(CjsJsValueBinding).classId, "CjsJsValueBinding");
});

test("the Black and Red writers write Carbon's name; values write ours", () =>
{
  const binding = new CjsJsValueBinding();
  binding.name = "_fov";
  binding.sourceAttribute = "currentValue";
  binding.destinationAttribute = "fov";

  const out = new MemStream();
  new BlackWriter().WriteObjectToStream(binding, out);
  const bytes = out.LockData().slice(0, out.GetSize());
  out.UnlockData();
  const text = new TextDecoder("latin1").decode(bytes);
  assert.ok(text.includes("Tr2PyValueBinding") && !text.includes("CjsJsValueBinding"));
  const reader = new BlackReader();
  reader.SetDoInitialize(false);
  const read = reader.ReadFromStream(bytes);
  assert.equal(read.constructor, CjsJsValueBinding);
  assert.equal(read.destinationAttribute, "fov");

  assert.equal(parse(new YamlWriter().WriteObjectToString(binding)).type, "Tr2PyValueBinding");
  assert.equal(binding.GetValues()._type, "CjsJsValueBinding");
});

test("a define's replaces names one Carbon class", () =>
{
  class Probe extends IRoot {}
  assert.throws(() => be.define({ name: "ReplacesProbe", inherit: [ IRoot ], replaces: "" })(Probe), /replaces names one Carbon class/);
  assert.throws(() => be.define({ name: "AliasProbe", inherit: [ IRoot ], aliases: [ "X" ] })(Probe), /replaces/);
});

test("the jump-tunnel multi-effects build their camera bindings as CjsJsValueBinding", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n")
    .filter(line => line.startsWith("res:/fisfx/travel/"));
  const cache = new RemoteFileCache();
  cache.AddFileIndex(index.join("\n"));
  const paths = new BluePaths();
  paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
  const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
  await configureResourceManager(resMan);
  const previous = { paths: blue.paths, resMan: blue.resMan };
  Object.assign(blue, { paths, resMan });
  t.after(() =>
  {
    Object.assign(blue, previous);
    resMan.Clear();
  });

  for (const path of PATHS)
  {
    const effect = await blue.resMan.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE);
    const set = effect.curveSets[2];
    assert.equal(set.name, "CameraCurve", path);

    const bindings = [ ...set.bindings ].filter(binding => binding.constructor === CjsJsValueBinding);
    assert.deepEqual(bindings.map(binding => [ binding.name, binding.sourceAttribute, binding.destinationAttribute,
      binding.sourceObject, binding.destinationObject, binding.isValid ]), [
      [ "_fov", "currentValue", "fov", null, null, false ],
      [ "_translation", "currentValue", "position", null, null, false ],
      [ "_target", "currentValue", "pointOfInterest", null, null, false ]
    ], path);

    // The host sets the camera and the source; the binding then copies the value.
    const [ fov ] = bindings, source = { currentValue: 0.75 }, camera = { fov: 1 };
    fov.sourceObject = source;
    fov.destinationObject = camera;
    fov.OnModified("destinationObject");
    assert.equal(fov.isValid, true, path);
    fov.CopyValue();
    assert.equal(camera.fov, 0.75, path);

    effect.Destruct();
    blue.desMan.ProcessAllPendingDeletes();
    assert.equal(camera.fov, 0.75, "ending the effect leaves the host's objects alone");
  }
});
