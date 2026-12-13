import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { meta } from "../../npm/dist/global/blueexposure/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";

test("FindInterface uses the nearest declared table and the registered constructor", () =>
{
  const iid = "BlueFindRecordInterface";
  class Interface {}
  meta.define({ name: iid })(Interface);
  class Mapped {}
  meta.define({ name: "BlueFindRecordMapped", interfaces: [ Interface ] })(Mapped);
  class Inherited extends Mapped {}
  class Chained extends Mapped {}
  meta.define({ name: "BlueFindRecordChained", chainTo: Mapped })(Chained);

  const mapped = new Mapped();
  const inherited = new Inherited();
  const chained = new Chained();
  assert.deepEqual(blue.FindInterface(mapped, iid), [ mapped ]);
  assert.deepEqual(blue.FindInterface(inherited, iid), [ inherited ]);
  // Carbon's IsMatch reads the concrete exposure table, even when it visits the parent (Find.cpp:159-173).
  assert.deepEqual(blue.FindInterface(chained, iid), []);
});
