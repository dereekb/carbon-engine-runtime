import assert from "node:assert/strict";
import test from "node:test";
import { GraphReader, GraphWriter, IRoot } from "../../npm/dist/blue/index.js";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";
import { be, meta, type } from "../../npm/dist/global/blueexposure/index.js";

class WriterClosureRecord
{
    value = 0;
}
meta.decorateField(WriterClosureRecord, "value", meta.struct.FLOAT32_1(0));
meta.struct.define({size: 4})(WriterClosureRecord);
be.define({name: "WriterClosureRecord", members: [[be.ATTR, "value", be.PERSIST]]})(WriterClosureRecord);
class WriterClosureRoot extends IRoot
{
    records = new BlueStructureList(WriterClosureRecord);
}
meta.decorateField(WriterClosureRoot, "records", type.structList("WriterClosureRecord"));
be.define({name: "WriterClosureRoot", inherit: [IRoot], members: [[be.ATTR, "records", be.PERSIST]]})(WriterClosureRoot);

class WriterClosureWide extends IRoot
{
    signed = 0;
    unsigned = 0;
}
meta.decorateField(WriterClosureWide, "signed", type.int64);
meta.decorateField(WriterClosureWide, "unsigned", type.uint64);
be.define({name: "WriterClosureWide", inherit: [IRoot], members: [[be.ATTR, "signed", be.PERSIST], [be.ATTR, "unsigned", be.PERSIST]]})(WriterClosureWide);

test("Graph writes a 64-bit integer as its [high, low] words and reads it back, beyond 2^53 too", () =>
{
    const source = new WriterClosureWide();
    source.signed = -(2n ** 60n) - 3n;
    source.unsigned = 2n ** 63n + 5n;
    const text = new GraphWriter().WriteObjectToString(source);
    assert.match(text, /"signed":\[-?\d+,\d+\]/, "a pair of words, as JSON holds no 64-bit integer");
    const restored = new GraphReader().CreateObjectFromString(text);
    assert.equal(BigInt(restored.signed), source.signed);
    assert.equal(BigInt(restored.unsigned), source.unsigned);

    const small = new WriterClosureWide();
    small.signed = 12;
    const read = new GraphReader().CreateObjectFromString(new GraphWriter().WriteObjectToString(small));
    assert.equal(Number(read.signed), 12, "a small value comes back as written");
});

test("selected Graph writer structure output is readable by its maintained format reader", () =>
{
    const source = new WriterClosureRoot();
    source.records.Append(Object.assign(new WriterClosureRecord(), {value: 7}));
    const text = new GraphWriter().WriteObjectToString(source);
    const restored = new GraphReader().CreateObjectFromString(text);
    assert.equal(restored.records.GetSize(), 1);
    assert.equal(restored.records.GetAt(0).value, 7);
});
