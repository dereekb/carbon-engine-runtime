import assert from "node:assert/strict";
import test from "node:test";
import { INotify } from "../../npm/dist/blue/index.js";
import { meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";
import { fieldDecorator } from "../../npm/dist/global/blueexposure/type.js";
import { Tr2BindingPoint } from "../../npm/dist/trinity/controllers/expression/Tr2BindingPoint.js";

class BindingStorageProbe
{
    doubles = new Float64Array([1 / 3, 2, 3]);
    integers = new Int32Array([1, 2, 3]);
    text = "text";
    ctext = "ctext";
    shared = "shared";
    wide = "wide";
    modified = [];
    OnModified(name) { this.modified.push(name); return true; }
}
meta.decorateField(BindingStorageProbe, "doubles", type.vec3d);
meta.decorateField(BindingStorageProbe, "integers", fieldDecorator("type", { kind: "vec3i" }));
meta.decorateField(BindingStorageProbe, "text", type.string);
meta.decorateField(BindingStorageProbe, "ctext", fieldDecorator("type", { kind: "cstring" }));
meta.decorateField(BindingStorageProbe, "shared", fieldDecorator("type", { kind: "sharedString" }));
meta.decorateField(BindingStorageProbe, "wide", type.wstring);
be.define({ name: "BindingStorageProbe", interfaces: [INotify], members:
    ["doubles", "integers", "text", "ctext", "shared", "wide"].map(name => [be.ATTR, name, be.READWRITE | be.PERSIST])
})(BindingStorageProbe);

function Bind(target, attribute)
{
    const binding = new Tr2BindingPoint();
    binding.object = target;
    binding.attribute = attribute;
    binding.Link([]);
    return binding;
}

test("binding destinations use native array storage kinds and declared counts", () =>
{
    const target = new BindingStorageProbe();
    const whole = Bind(target, "doubles");
    assert.equal(whole.IsValid(), true);
    assert.equal(whole.GetValue(), Math.fround(1 / 3));
    whole.SetValue(0.1);
    assert.deepEqual(Array.from(target.doubles), Array(3).fill(Math.fround(0.1)));
    const component = Bind(target, "doubles.z");
    component.SetValue(7);
    assert.deepEqual(Array.from(target.doubles), [Math.fround(0.1), Math.fround(0.1), 7]);
    assert.equal(component.GetValue(), 7);
    assert.deepEqual(target.modified, ["doubles", "doubles"]);
    assert.equal(Bind(target, "doubles.w").IsValid(), false);
    assert.equal(Bind(target, "integers").IsValid(), false, "INTARRAY is not a float binding destination");
    assert.equal(Bind(target, "integers.x").IsValid(), false);
});

test("binding name lookup admits native narrow strings and refuses wide strings", () =>
{
    const target = new BindingStorageProbe();
    for (const name of ["text", "ctext", "shared"]) assert.equal(Tr2BindingPoint._GetStringAttribute(target, name), target[name]);
    assert.equal(Tr2BindingPoint._GetStringAttribute(target, "wide"), null);
    assert.equal(Tr2BindingPoint._GetStringAttribute(target, "doubles"), null);
    assert.equal(Tr2BindingPoint._GetIRootAttribute(target, "doubles"), null);
});
