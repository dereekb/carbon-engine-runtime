// UI objects that follow a ball hold it as a counted pointer to something the 3D scene owns (EveTacticalOverlay.h:162
// and :48, EveLineSet.h:116-117), so ending the UI object leaves the ball alive.
import assert from "node:assert/strict";
import test from "node:test";

import { EveTacticalOverlay } from "../../npm/dist/trinity/eve/ui/EveTacticalOverlay.js";
import { EveLineSet } from "../../npm/dist/trinity/eve/ui/lines/EveLineSet.js";
import { EveTacticalOverlayTrackObject } from "../../npm/dist/trinity/eve/ui/tacticalOverlay/EveTacticalOverlayTrackObject.js";
import { Tr2CurveVector3 } from "../../npm/dist/trinity/curves/curve/Tr2CurveVector3.js";
import { Tr2CurveEulerRotation } from "../../npm/dist/trinity/curves/curve/Tr2CurveEulerRotation.js";

const CASES = {
  EveTacticalOverlay: [ EveTacticalOverlay, { translationCurve: Tr2CurveVector3 } ],
  EveTacticalOverlayTrackObject: [ EveTacticalOverlayTrackObject, { translationCurve: Tr2CurveVector3 } ],
  EveLineSet: [ EveLineSet, { translationCurve: Tr2CurveVector3, rotationCurve: Tr2CurveEulerRotation } ]
};

for (const [ name, [ Holder, members ] ] of Object.entries(CASES))
{
  test(`ending a ${name} leaves the ball it follows alive`, () =>
  {
    const holder = new Holder();
    const balls = {};
    for (const [ member, Ball ] of Object.entries(members)) holder[member] = balls[member] = new Ball();

    holder.Destruct();

    assert.equal(holder.IsDestructed(), true);
    for (const [ member, ball ] of Object.entries(balls))
    {
      assert.equal(ball.IsDestructed(), false, member);
      assert.equal(ball.IsPendingDestruct(), false, member);
      ball.Destruct();
    }
  });
}
