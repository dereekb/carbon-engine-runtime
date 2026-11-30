// A class whose IRoot is a second base gets none of IRoot's fields, so it declares IRoot's graph state itself
// (carbonenginejs rule 8). Without it the claims walk, which visits every class based on IRoot, reads `__cjs.state`
// of undefined.
import test from "node:test";
import assert from "node:assert/strict";
import { Tr2HostBitmap, Tr2PresentParameters, Tr2Sprite2dVertex } from "../../npm/dist/trinity/index.js";

test("classes with IRoot as a second base declare its graph state", () =>
{
  for (const Class of [ Tr2HostBitmap, Tr2Sprite2dVertex, Tr2PresentParameters ])
  {
    const object = new Class();
    assert.equal(Object.hasOwn(object, "__cjs"), true, `${Class.className ?? Class.name} declares __cjs`);
    assert.equal(object.__cjs, null);
  }
});
