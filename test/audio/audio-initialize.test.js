import test from "node:test";
import assert from "node:assert/strict";
import { ICjsWwiseSoundEngine } from "../../src/global/audio/ICjsWwiseSoundEngine.js";
import { CjsWwiseSoundEngineStub } from "../../src/global/audio/CjsWwiseSoundEngineStub.js";
import { CjsWebAudioSoundEngine } from "../../src/audio/CjsWebAudioSoundEngine.js";

test("audio initialization delegates to the concrete engine's Init", async () =>
{
  const stub = new CjsWwiseSoundEngineStub();
  assert.equal(stub._initialized, false);
  assert.equal(stub.Initialize, ICjsWwiseSoundEngine.prototype.Initialize);
  const started = stub.Initialize({});
  assert.equal(started instanceof Promise, true);
  assert.equal(await started, true);
  assert.equal(stub._initialized, true);
});

test("Web Audio initialization preserves readiness without creating or resuming a context", async () =>
{
  const engine = new CjsWebAudioSoundEngine();
  assert.equal(await engine.Initialize({}), false);
  assert.equal(engine._context, null);
  const context = {
    resume()
    {
      throw new Error("unexpected resume");
    }
  };
  engine._context = context;
  assert.equal(await engine.Initialize({}), true);
  assert.equal(engine._context, context);
});

test("audio initialization preserves Init failures and leaves abstract engine operations abstract", async () =>
{
  const error = new Error("init failure");
  class FailedEngine extends ICjsWwiseSoundEngine
  {
    Init()
    {
      throw error;
    }
  }
  await assert.rejects(new FailedEngine().Initialize({}), caught => caught === error);
  assert.throws(() => new ICjsWwiseSoundEngine().Init());
});
