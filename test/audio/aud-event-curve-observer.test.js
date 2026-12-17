// AudEventCurve.sourceTriObserver is a counted pointer (ITriObserverLocalPtr m_sourceTriObserver, AudEventCurve.h:74)
// that content holds inline. In the volcanic surface lightning effect, the AudEventCurve in each of curve sets 1 to 8
// holds its TriObserverLocal, with its AudEmitter, and nothing else in the file refers to it: the curve is its only
// holder, so it ends with the effect only if the curve owns it. audioEmitter (AudEmitterPtr m_audioEmitter, h:73) is
// never authored, so it stays out of the effect's tree.
//
// Game files are not committed; the test reads them through tools-core's service and skips when it is not running
// (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { blue, BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../npm/dist/blue/index.js";
import { LOADOBJECT_INIT_FLAG } from "../../npm/dist/blue/exposure/consts/index.js";
import "../../npm/dist/trinity/index.js";
import "../../npm/dist/audio/index.js";
import { configureResourceManager } from "../support/configuredResMan.js";
import "../support/frameLoop.js";
import { clientResources } from "../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const PATH = "res:/dx9/model/celestial/environment/surface/volcanic/surface_volcanic_01/effects/surface_volcanic_lightning_01_fx.black";

test("an effect's sound observers that only its curves hold end with it", { skip: resources.skip ?? false, timeout: 120000 }, async t =>
{
  const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n")
    .filter(line => line.startsWith("res:/dx9/model/celestial/environment/surface/"));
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

  const effect = await blue.resMan.LoadObject(PATH, LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE);
  const observers = [];
  for (let i = 1; i <= 8; i++) observers.push(effect.curveSets[i].curves[1].sourceTriObserver);
  assert.ok(observers.every(observer => observer !== null && !effect.observers.includes(observer)), "held by its curve alone");
  const emitters = observers.map(observer => observer._observer);
  assert.ok(emitters.every(emitter => emitter !== null));

  effect.Destruct();
  blue.desMan.ProcessAllPendingDeletes();

  for (const object of [ ...observers, ...emitters ]) assert.equal(object.IsDestructed(), true);
});
