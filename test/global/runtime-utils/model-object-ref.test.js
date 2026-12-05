import assert from "node:assert/strict";
import test from "node:test";
import { meta, be, type } from "../../../src/global/blueexposure/index.js";
import { getRegisteredClassName } from "../../../src/global/blueexposure/className.js";
import { CjsGraph } from "../../../src/global/graph/CjsGraph.js";
import { blue } from "../../../src/blue/index.js";

/*
 * A live object met in values is read as values of its own class: SetValues and
 * ClassFrom copy it, member by member, into a new object of that class, and a
 * `rootRef` field holds the copy, never the object that was put in the values.
 */

class Observed
{
    name = "";
}

meta.decorateField(Observed, "name", type.string);
meta.define(Observed, { name: "ObjectRefTestObserved", members: [
    [ be.ATTR, "name", 16 ]
  ] });

class Observer
{
    name = "";

    observer = null;
}

meta.decorateField(Observer, "name", type.string);
// The declared type names an interface on purpose: no registry resolves it.
meta.decorateField(Observer, "observer", type.rootRef("IObjectRefTestInterface"));
meta.define(Observer, { name: "ObjectRefTestObserver", members: [
    [ be.ATTR, "name", 16 ],
    [ be.ATTR, "observer", 16 ]
  ] });

class ObservedHolder
{
    observed = null;
}

meta.decorateField(ObservedHolder, "observed", type.rootRef("ObjectRefTestObserved"));
meta.define(ObservedHolder, { name: "ObjectRefTestObservedHolder", members: [
    [ be.ATTR, "observed", 16 ]
  ] });

test("SetValues and ClassFrom copy a live model in a rootRef field as its own class", () =>
{
    const observed = new Observed();
    observed.name = "engine";

    const holder = new ObservedHolder();
    assert.equal(blue.classes.graph.SetValues(holder, { observed }), true);
    assert.notEqual(holder.observed, observed, "a rootRef holds a copy of the live object, not the object");
    assert.equal(holder.observed.constructor, Observed);
    assert.equal(holder.observed.name, "engine");

    const built = blue.classes.graph.ClassFrom(ObservedHolder, { observed });
    assert.notEqual(built.observed, observed);
    assert.equal(built.observed.constructor, Observed);
    assert.equal(built.observed.name, "engine");
});

test("a live object of no defined class is refused, not referenced", () =>
{
    // Same shape as a model, but no class definition: there is no class to copy it as.
    const foreign = Object.create({
        SetValues() {},
        GetValues() { return {}; }
    });
    foreign.name = "foreign";

    const observer = new Observer();
    assert.throws(() => blue.classes.graph.SetValues(observer, { observer: foreign }), /Missing class definition/u);
    assert.equal(observer.observer, null);
});


test("isType answers for a named class and its bases, and refuses an unknown name", () =>
{
    class Derived extends Observed {}
    meta.define(Derived, { name: "ObjectRefTestDerived" });
    const derived = new Derived();

    assert.equal(CjsGraph.isType(derived, "ObjectRefTestDerived"), true);
    assert.equal(CjsGraph.isType(derived, "ObjectRefTestObserved"), true, "a base class must match too");
    assert.equal(CjsGraph.isType(derived, "ObjectRefTestObserver"), false);
    assert.equal(CjsGraph.isType({ name: "bag" }, "ObjectRefTestDerived"), false);
    assert.throws(() => CjsGraph.isType(derived, ""), /Unknown graph class/u);
});

test("a rootRef to an interface throws on a plain bag with no class", () =>
{
    // A plain object is data, not a reference - but a member typed as an
    // interface nothing registers has no class to build from it, and a typed
    // member does not keep a plain object.
    const observer = new Observer();
    assert.throws(() => blue.classes.graph.SetValues(observer, { observer: { name: "from-values" } }), /observer requires _type/u);
    assert.equal(observer.observer, null);
});

test("a class name survives the package-copy boundary", () =>
{
    // Import and export fail across copies for the same reason and with the
    // same silence: the import path copies instead of aliasing, and the export
    // path omits `_type`, which is what makes the values graph stop being a
    // rebuild source. Both identities are carried on global-registry symbols.
    const foreignClass = class {};
    Object.defineProperty(foreignClass, Symbol.for("carbonenginejs.className"), {
        value: "ForeignDeclaredClass",
        configurable: true
    });

    assert.equal(getRegisteredClassName(foreignClass), "ForeignDeclaredClass");
    assert.equal(getRegisteredClassName(class {}), null);
});

test("the model brand is not exported as a field value", () =>
{
    const observed = new Observed();
    observed.name = "engine";

    const values = blue.classes.graph.GetValues(observed);
    assert.deepEqual(Object.keys(values), [ "_type", "name" ]);
    assert.equal(Object.getOwnPropertySymbols(values).length, 0);
});

// A live registered instance in values is copied as its own class into a
// declared object-reference field and list, not rebuilt as the field's
// interface type.
class ResourceInterface {}

meta.define(ResourceInterface, { name: "IObjectRefTestResource" });

class RegisteredResource
{
    path = "";
}

meta.decorateField(RegisteredResource, "path", type.string);
meta.define(RegisteredResource, { name: "ObjectRefTestResource", interfaces: [ ResourceInterface ], members: [
    [ be.ATTR, "path", 16 ]
  ] });

class ResourceHolder
{
    resource = null;

    resources = [];
}

meta.decorateField(ResourceHolder, "resource", type.rootRef("IObjectRefTestResource"));
meta.decorateField(ResourceHolder, "resources", type.list("IObjectRefTestResource"));
meta.define(ResourceHolder, { name: "ObjectRefTestResourceHolder", members: [
    [ be.ATTR, "resource", 16 ],
    [ be.ATTR, "resources", 16 ]
  ] });

test("a live registered instance is copied as its own class into an object reference and a list", () =>
{
    const resource = new RegisteredResource();
    const other = new RegisteredResource();
    resource.path = "res:/a";
    other.path = "res:/b";
    const holder = new ResourceHolder();

    assert.equal(blue.classes.graph.SetValues(holder, { resource, resources: [ other ] }), true);

    assert.notEqual(holder.resource, resource);
    assert.equal(holder.resource.constructor, RegisteredResource);
    assert.equal(holder.resource.path, "res:/a");
    assert.notEqual(holder.resources[0], other);
    assert.equal(holder.resources[0].constructor, RegisteredResource);
    assert.equal(holder.resources[0].path, "res:/b");
});
