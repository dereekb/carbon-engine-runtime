// AudGameObjResource::CheckSoundBanksForEvent (AudGameObjResource.cpp:328-352) answers Carbon's SoundBankReadiness
// (AudGameObjResource.h:271): every bank loaded, one still loading (named for the caller), or none to play from.
import assert from "node:assert/strict";
import test from "node:test";
import { AudGameObjResource } from "../../../npm/dist/audio/index.js";

test("CheckSoundBanksForEvent answers Loaded, Loading with the bank, or Unavailable", () =>
{
  const { Loaded, Loading, Unavailable } = AudGameObjResource.SoundBankReadiness;
  assert.deepEqual([ Loaded, Loading, Unavailable ], [ 0, 1, 2 ], "the enum class counts from zero");

  const banksFor = { ready: [ "a.bnk", "b.bnk" ], waiting: [ "a.bnk", "c.bnk", "d.bnk" ], missing: [ "a.bnk", "e.bnk" ], none: [] };
  const status = { "a.bnk": "loaded", "b.bnk": "loaded", "c.bnk": "loading", "d.bnk": "not_loaded", "e.bnk": "not_loaded" };
  const saved = [ AudGameObjResource.staticDataRepository, AudGameObjResource.manager ];
  AudGameObjResource.staticDataRepository = { SoundBanksRequiredForEvent: name => banksFor[name] };
  AudGameObjResource.manager = { GetSoundBankStatus: bank => status[bank] };
  try
  {
    const check = (name, loading = { soundBank: "" }) => [ AudGameObjResource.prototype._CheckSoundBanksForEvent.call(null, name, loading), loading.soundBank ];
    assert.deepEqual(check("ready"), [ Loaded, "" ]);
    assert.deepEqual(check("waiting"), [ Loading, "c.bnk" ], "the first bank still loading is named, before a later one that is not loaded");
    assert.deepEqual(check("missing"), [ Unavailable, "" ]);
    assert.deepEqual(check("none"), [ Unavailable, "" ], "an event in no SoundBank cannot be played");
  }
  finally
  {
    [ AudGameObjResource.staticDataRepository, AudGameObjResource.manager ] = saved;
  }
});
