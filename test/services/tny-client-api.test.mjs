import assert from "node:assert/strict";
import test from "node:test";
import { Tny } from "../../npm/dist/wrap/services/Tny.js";

test("API service injection is client-local, replaceable and independent of engine startup", async t =>
{
    const first = new Tny(), second = new Tny();
    t.after(() => first.Close());
    t.after(() => second.Close());
    let closes = 0;
    const serviceA = { Close() { closes++; }, ResolveDna: async () => ({ dna: "first:faction:race" }) };
    const serviceB = { Close() { closes++; }, ResolveDna: async () => ({ dna: "second:faction:race" }) };
    assert.equal(first.GetApiService(), null);
    assert.equal(second.GetApiService(), null);
    assert.equal(first.SetApiService(serviceA), first);
    second.SetApiService(serviceB);
    assert.equal(first.GetApiService(), serviceA);
    assert.equal(second.GetApiService(), serviceB);
    assert.equal(first.library, null);
    assert.deepEqual(await first.GetApiService().ResolveDna({ typeID: 1 }), { dna: "first:faction:race" });
    first.SetApiService(serviceB);
    assert.equal(first.GetApiService(), serviceB);
    first.SetApiService(null);
    assert.equal(first.GetApiService(), null);
    assert.equal(second.GetApiService(), serviceB);
    await Promise.all([first.Close(), second.Close()]);
    assert.equal(closes, 0, "clients borrow the API service and do not close it");
});
