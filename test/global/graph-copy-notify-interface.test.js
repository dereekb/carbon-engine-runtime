import assert from "node:assert/strict";
import test from "node:test";
import { IRoot } from "../../npm/dist/blue/index.js";
import { INotify } from "../../npm/dist/blue/exposure/INotify.js";
import { meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";

// Carbon tells a destination of a changed member only through its INotify: Copier::CopyToInternal casts the
// destination for it (Copier.cpp:140-145, :190) and the attribute set does the same (BluePyWrap.cpp:944-945);
// a class that inherits INotify without mapping it is never told (Carbon known defect CE-315).

/** NOTIFY rows and no INotify, as Carbon's EveSpriteSetItem (EveSpriteSetItem.h:11-13, EveSpriteSetItem_Blue.cpp:10-11). */
class SilentItem extends IRoot
{
    position = 0;
}
meta.decorateField(SilentItem, "position", type.float64);
be.define({
    name: "GraphCopySilentItem",
    members: [[ be.ATTR, "position", be.READWRITE | be.NOTIFY | be.PERSIST ]]
})(SilentItem);

/** The same rows with INotify, recording what it is told. */
class ToldItem extends IRoot
{
    position = 0;
    told = [];

    _OnNotifyMember(key)
    {
        this.told.push(key);
        return true;
    }
}
meta.decorateField(ToldItem, "position", type.float64);
be.define({
    name: "GraphCopyToldItem",
    interfaces: [ INotify ],
    members: [[ be.ATTR, "position", be.READWRITE | be.NOTIFY | be.PERSIST ]]
})(ToldItem);

test("Copy, Clone and SetValues tell an object without INotify nothing", () =>
{
    const source = new SilentItem();
    source.position = 3;

    const dest = new SilentItem();
    assert.equal(dest.Copy(source), dest);
    assert.equal(dest.position, 3);

    assert.equal(source.Clone().position, 3);

    assert.equal(dest.SetValues({ position: 5 }), true);
    assert.equal(dest.position, 5);
});

test("Copy and SetValues tell an INotify object of its changed NOTIFY members", () =>
{
    const source = new ToldItem();
    source.position = 3;

    const dest = new ToldItem();
    assert.equal(dest.Copy(source), dest);
    assert.deepEqual(dest.told, [ "position" ]);

    assert.equal(dest.SetValues({ position: 5 }), true);
    assert.deepEqual(dest.told, [ "position", "position" ]);
});
