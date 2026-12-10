import assert from "node:assert/strict";
import test from "node:test";
import { CjsJsonFormat } from "../../src/resource/formats/json/CjsJsonFormat.js";

test("format diagnostics use the registered id without a className field", async () =>
{
  assert.equal(Object.hasOwn(CjsJsonFormat, "className"), false);
  const report = await CjsJsonFormat.verifySupport("{}", { emit: "missing" });
  assert.equal(report.supported, false);
  assert.ok(report.reason.includes(CjsJsonFormat.getID()), report.reason);
  assert.equal(report.reason.includes("<unnamed format>"), false);
});
