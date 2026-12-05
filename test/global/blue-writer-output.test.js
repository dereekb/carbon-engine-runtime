import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRootWriter, MemStream } from "../../src/blue/index.js";
import { CjsBlueResOutputMemory } from "../../src/blue/io/CjsBlueResOutputMemory.js";

class RecordingWriter extends IRootWriter
{
    root = null;
    stream = null;
    answer = null;

    WriteObjectToStream(root, stream)
    {
        this.root = root;
        this.stream = stream;
        stream.Write(new Uint8Array([ 1, 2, 3 ]), 3);
        return this.answer;
    }
}

function register(context, output)
{
    blue.outputs.RegisterOutput(output);
    context.after(() => blue.outputs.UnregisterOutput(output));
    return output;
}

test("stream control: the existing writer primitive emits bytes without file output", () =>
{
    const writer = new RecordingWriter();
    const stream = new MemStream();
    const root = {};
    assert.equal(writer.WriteObjectToStream(root, stream), null);
    assert.equal(writer.root, root);
    assert.deepEqual(Array.from(stream.LockData(3).subarray(0, 3)), [ 1, 2, 3 ]);
    stream.UnlockData();
});

test("WriteObjectToFile publishes exact bytes and forwards the root", async context =>
{
    const memory = register(context, new CjsBlueResOutputMemory());
    const writer = new RecordingWriter();
    const root = {};
    assert.equal(await writer.WriteObjectToFile(root, "res:/writer-output/success.bin"), null);
    assert.equal(writer.root, root);
    assert.equal(writer._fileName, "res:/writer-output/success.bin");
    assert.deepEqual(Array.from(memory.Read(writer._fileName)), [ 1, 2, 3 ]);
    writer.stream.LockData(3)[0] = 9;
    writer.stream.UnlockData();
    assert.deepEqual(Array.from(memory.Read(writer._fileName)), [ 1, 2, 3 ]);
    assert.equal(writer.stream.SetSize(0), true);
    assert.deepEqual(Array.from(memory.Read(writer._fileName)), [ 1, 2, 3 ]);
});

test("WriteObjectToFile retains bytes and the format's error result", async context =>
{
    const memory = register(context, new CjsBlueResOutputMemory());
    const writer = new RecordingWriter();
    writer.answer = "selected format refusal";
    assert.equal(await writer.WriteObjectToFile({}, "res:/writer-output/error.bin"), writer.answer);
    assert.deepEqual(Array.from(memory.Read(writer._fileName)), [ 1, 2, 3 ]);
});

test("WriteObjectToFile awaits the existing output service", async context =>
{
    let release;
    const gate = new Promise(resolve =>
    {
        release = resolve;
    });
    class DelayedOutput extends CjsBlueResOutputMemory
    {
        async Write(path, bytes)
        {
            await gate;
            return super.Write(path, bytes);
        }
    }
    const memory = register(context, new DelayedOutput());
    const writer = new RecordingWriter();
    let completed = false;
    const work = writer.WriteObjectToFile({}, "res:/writer-output/await.bin");
    work.then(() =>
    {
        completed = true;
    });
    try
    {
        await Promise.resolve();
        assert.equal(completed, false);
        assert.equal(memory.Read(writer._fileName), null);
    }
    finally
    {
        release();
    }
    assert.equal(await work, null);
    assert.deepEqual(Array.from(memory.Read(writer._fileName)), [ 1, 2, 3 ]);
});

test("WriteObjectToFile exposes the output service's missing-protocol error", async () =>
{
    const writer = new RecordingWriter();
    await assert.rejects(async () => writer.WriteObjectToFile({}, "missing-writer-output:/file.bin"), error =>
    {
        assert.equal(error.code, "CJS_BLUE_NO_OUTPUT");
        assert.equal(error.path, "missing-writer-output:/file.bin");
        return true;
    });
});
