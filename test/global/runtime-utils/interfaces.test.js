import assert from "node:assert/strict";
import test from "node:test";
import { CjsConstantPayload } from "../../../npm/dist/trinity/index.js";
import { ITr2BoundingBox } from "../../../npm/dist/trinity/index.js";
import { isAbstractMethod } from "../../../npm/dist/global/blueexposure/abstract.js";

test("required contract roots carry abstract implementation metadata", () =>
{
    for (const [ Constructor, methods ] of [
        [ CjsConstantPayload, [ "GetData", "IsDirty", "ClearDirty" ] ],
        [ ITr2BoundingBox, [ "GetWorldBoundingBox", "IsBoundingBoxReady" ] ]
    ])
    {
        for (const method of methods)
        {
            assert.equal(isAbstractMethod(Constructor.prototype[method]), true);
        }
    }
});

test("the bounding-box contract fails loudly at its root", () =>
{
    const bounds = new ITr2BoundingBox();
    assert.throws(() => bounds.GetWorldBoundingBox([], []), /ITr2BoundingBox\.GetWorldBoundingBox/u);
    assert.throws(() => bounds.IsBoundingBoxReady(), /ITr2BoundingBox\.IsBoundingBoxReady/u);
});

test("constant payloads require data and dirty-lifecycle implementations", () =>
{
    const payload = new CjsConstantPayload();

    assert.throws(() => payload.GetData(), /CjsConstantPayload\.GetData/u);
    assert.throws(() => payload.IsDirty(), /CjsConstantPayload\.IsDirty/u);
    assert.throws(() => payload.ClearDirty(), /CjsConstantPayload\.ClearDirty/u);
});

test("concrete constant payloads retain byte identity and clear dirty state", () =>
{
    class TestConstantPayload extends CjsConstantPayload
    {

        #data = new Float32Array([ 1, 2, 3, 4 ]);

        #dirty = true;

        GetData()
        {
            return this.#data;
        }

        IsDirty()
        {
            return this.#dirty;
        }

        ClearDirty()
        {
            this.#dirty = false;
            return this;
        }

    }

    const payload = new TestConstantPayload();
    const data = payload.GetData();

    assert.ok(payload instanceof CjsConstantPayload);
    assert.equal(payload.GetData(), data);
    assert.equal(payload.IsDirty(), true);
    assert.equal(payload.ClearDirty(), payload);
    assert.equal(payload.IsDirty(), false);
});
