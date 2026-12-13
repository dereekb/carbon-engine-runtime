// An event listener is a counted pointer the application sets and content never persists (IBlueEventListenerPtr
// m_eventListener: Tr2GStateAnimation.h:184, Tr2GrannyAnimation.h:249, TriEventCurve.h:71, Tr2GrannyEventTrack.h:31),
// so ending its holder leaves the listener alive. The listener here is an AudEmitter, which implements
// IBlueEventListener and belongs to whatever placed it.
import assert from "node:assert/strict";
import test from "node:test";

import { AudEmitter } from "../../npm/dist/audio/trinity/audio/AudEmitter.js";
import { Tr2GStateAnimation } from "../../npm/dist/character/trinity/trinityCore/Tr2GStateAnimation.js";
import { Tr2GrannyAnimation } from "../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";
import { TriEventCurve } from "../../npm/dist/trinity/curves/curve/TriEventCurve.js";
import { Tr2GrannyEventTrack } from "../../npm/dist/trinity/curves/track/Tr2GrannyEventTrack.js";

const HOLDERS = { Tr2GStateAnimation, Tr2GrannyAnimation, TriEventCurve, Tr2GrannyEventTrack };

for (const [ name, Holder ] of Object.entries(HOLDERS))
{
  test(`ending a ${name} leaves its event listener alive`, () =>
  {
    const holder = new Holder();
    const listener = new AudEmitter();
    holder.eventListener = listener;

    holder.Destruct();

    assert.equal(holder.IsDestructed(), true);
    assert.equal(listener.IsDestructed(), false);
    assert.equal(listener.IsPendingDestruct(), false);
    listener.Destruct();
  });
}
