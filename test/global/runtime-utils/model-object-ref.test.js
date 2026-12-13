import assert from "node:assert/strict";
import test from "node:test";
import { meta, be, type } from "../../../npm/dist/global/blueexposure/index.js";
import { getRegisteredClassName } from "../../../npm/dist/global/blueexposure/className.js";
import { blue } from "../../../npm/dist/blue/index.js";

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

test("a live object of no defined class is refused, not referenced", () =>
{
    // Same shape as a model, but no class definition: there is no class to copy it as.
    const foreign = Object.create({
        SetValues() {},
        GetValues() { return {}; }
    });
    foreign.name = "foreign";

    const observer = new Observer();
    assert.throws(() => blue.classes.graph.SetValues(observer, { observer: foreign }), /observer refuses a Object/u);
    assert.equal(observer.observer, null);
});

test("a raw number held in an object member is refused under its type's name", () =>
{
    const observer = new Observer();
    observer.observer = 5;
    assert.throws(() => blue.classes.graph.GetValues(observer), /Missing class definition: Number\./u);
    assert.throws(() => blue.classes.CopyTo(observer, new Observer()), /Missing class definition: Number\./u);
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
