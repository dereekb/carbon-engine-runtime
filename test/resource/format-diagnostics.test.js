import assert from "node:assert/strict";
import test from "node:test";
import { CjsFormat } from "../../src/resource/format/CjsFormat.js";
import { CjsJsonFormat } from "../../src/resource/formats/json/CjsJsonFormat.js";

test("format diagnostics use the registered id without a className field", async () =>
{
  assert.equal(Object.hasOwn(CjsJsonFormat, "className"), false);
  const report = await CjsJsonFormat.verifySupport("{}", { emit: "missing" });
  assert.equal(report.supported, false);
  assert.ok(report.reason.includes(CjsFormat.getID(CjsJsonFormat)), report.reason);
  assert.equal(report.reason.includes("<unnamed format>"), false);
});
