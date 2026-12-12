// The classes that register themselves as a resource's or the animation updater's notify target list Carbon's
// IBlueAsyncResNotifyTarget among their C++ bases (`BlueAsyncRes.h:23-28`; `BlueAsyncRes::AddNotifyTarget` and
// `Tr2GrannyAnimation::AddNotifyTarget` take one), so a cast to it answers; each declares the interface's methods itself.
import test from "node:test";
import assert from "node:assert/strict";
import { IBlueAsyncResNotifyTarget } from "../../../npm/dist/blue/index.js";
import { BeClasses } from "../../../npm/dist/global/blueexposure/registry.js";
import { CjsAvatar, CjsAvatarDoll, Tr2InteriorScene } from "../../../npm/dist/character/index.js";

for (const [ name, Class ] of [ [ "Tr2InteriorScene", Tr2InteriorScene ], [ "CjsAvatar", CjsAvatar ], [ "CjsAvatarDoll", CjsAvatarDoll ] ])
{
    test(name + " is an IBlueAsyncResNotifyTarget and declares its three methods", () =>
    {
        const object = new Class();
        assert.equal(BeClasses.DynamicCast(object, IBlueAsyncResNotifyTarget), object, name + " casts to IBlueAsyncResNotifyTarget");
        for (const method of [ "ReleaseCachedData", "RebuildCachedData", "RemoveCachedData" ])
        {
            assert.ok(Object.hasOwn(Class.prototype, method), name + "." + method + " is declared on the class");
        }
        object.Destruct();
    });
}
