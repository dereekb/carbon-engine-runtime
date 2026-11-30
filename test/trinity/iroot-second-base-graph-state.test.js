// A class based on IRoot has its graph state. These three have IRoot as their first Carbon base, so they extend it and
// get `__cjs` through `extends` (carbonenginejs rule 8); a class with IRoot as a second base would declare it itself.
// Without it the claims walk, which visits every class based on IRoot, reads `__cjs.state` of undefined.
import test from "node:test";
import assert from "node:assert/strict";
import { Tr2HostBitmap, Tr2PresentParameters, Tr2Sprite2dVertex } from "../../npm/dist/trinity/index.js";

test("classes based on IRoot have its graph state", () =>
{
  for (const Class of [ Tr2HostBitmap, Tr2Sprite2dVertex, Tr2PresentParameters ])
  {
    const object = new Class();
    assert.equal(Object.hasOwn(object, "__cjs"), true, `${Class.className ?? Class.name} has __cjs`);
    assert.equal(object.__cjs, null);
  }
});
