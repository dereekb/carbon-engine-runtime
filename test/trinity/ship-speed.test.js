import assert from "node:assert/strict";
import test from "node:test";
import { EveShip2 } from "../../npm/dist/trinity/eve/index.js";

test("a ship has its speed object from construction, at zero", () =>
{
  // Carbon's constructor makes it (EveShip2.cpp:26), so a script and the boosters read it before the first update.
  const ship = new EveShip2();

  assert.notEqual(ship.speed, null);
  assert.equal(ship.speed.value, 0);
});
