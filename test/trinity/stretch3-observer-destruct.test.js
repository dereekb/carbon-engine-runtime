import test from "node:test";
import { EveStretch3 } from "../../npm/dist/trinity/index.js";
import { assertListObserverDestruct } from "../support/listObserverDestruct.js";

test("EveStretch3 teardown detaches retained member-list observers", t =>
{
  // The lists end in Destruct's member release, not in the destructor body (EveStretch3.cpp:42-48).
  const owner = new EveStretch3();
  assertListObserverDestruct(t, owner, ["controllers","dynamicBindings"], owner.Destruct.bind(owner));
});
