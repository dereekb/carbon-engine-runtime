// A class based on IRoot has its graph state: through `extends` where IRoot is its first base, declared on the class
// where IRoot is a second base and nothing copies a second base's fields (carbonenginejs rule 8). Without it the
// claims walk, which visits every class based on IRoot, reads `__cjs.state` of undefined.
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
