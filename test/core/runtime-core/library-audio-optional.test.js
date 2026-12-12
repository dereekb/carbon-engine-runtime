import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../../npm/dist/blue/index.js";
import { cjs } from "../../../npm/dist/core/CjsLibrary.js";
import { AudGameObjResource } from "../../../npm/dist/audio/trinity/audio/AudGameObjResource.js";
import { CjsWwiseSoundEngineStub } from "../../../npm/dist/global/audio/CjsWwiseSoundEngineStub.js";
import { Tr2Renderer } from "../../../npm/dist/trinity/index.js";

// Audio is optional: with the native manager owning its tick and termination, the library initializes, ticks and
// terminates with no audio backend acquired.

/** Whether anything is registered for Blue's ticks under the native audio manager's cookie. */
function hasAudioTick()
{
  return blue.os._tickers.some(entry => entry.cookie === "Audio::Tick");
}

test("the library initializes, ticks and shuts down with audio off and no audio backend acquired", async t =>
{
  const previousEngine = AudGameObjResource.backend;
  t.after(() => { AudGameObjResource.backend = previousEngine; });
  AudGameObjResource.backend = new CjsWwiseSoundEngineStub();
  const library = cjs;
  t.after(() => library.Shutdown());

  await library.Initialize();
  assert.equal(Tr2Renderer.getSettings().GetValue("audioEnabled"), false);
  assert.equal(library.audio.system, null, "no audio system is attached");
  assert.equal(library.audio.manager, null, "no native manager exists");
  assert.equal(AudGameObjResource.backend._initialized, false, "the sound engine in the slot is not initialized");
  assert.equal(hasAudioTick(), false, "nothing ticks audio");

  blue.os.PumpOS();
  blue.os.PumpOS();
  assert.equal(hasAudioTick(), false);

  await library.Shutdown();
  blue.os.PumpOS();
  assert.equal(library.audio.system, null);
  assert.equal(AudGameObjResource.backend._initialized, false);
  assert.equal(hasAudioTick(), false);
});
