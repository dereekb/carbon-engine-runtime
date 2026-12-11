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

test("selected Graph writer structure output is readable by its maintained format reader", () =>
{
    const source = new WriterClosureRoot();
    source.records.Append(Object.assign(new WriterClosureRecord(), {value: 7}));
    const text = new GraphWriter().WriteObjectToString(source);
    const restored = new GraphReader().CreateObjectFromString(text);
    assert.equal(restored.records.GetSize(), 1);
    assert.equal(restored.records.GetAt(0).value, 7);
});
