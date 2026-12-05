import { BeClasses } from "../global/blueexposure/registry.js";
import { ClassInfo } from "../global/blueexposure/ClassInfo.js";
import { meta, type } from "#schema";
import { VarEntry } from "../global/blueexposure/VarEntry.js";
import { ICjsGraphRoot } from "../global/graph/ICjsGraphRoot.js";
import { INotify } from "../blue/exposure/INotify.js";
import { CjsLibrary } from "../core/CjsLibrary.js";
import { EveSpaceScene } from "../trinity/eve/scene/EveSpaceScene.js";
import { TnySpaceObject } from "./objects/TnySpaceObject.js";
import { TnyMobile } from "./objects/TnyMobile.js";
import { TnyShip } from "./objects/TnyShip.js";
import { TnyStationary } from "./objects/TnyStationary.js";
import { Tr2PostProcess2 } from "../trinity/postProcess/Tr2PostProcess2.js";

/**
 * Application wrapper over an existing space scene: its membership, post
 * process and values. A graph class like the object wrappers: `GetValues`,
 * `SetValues`, `GetTypeInfo`, and `_onModified(name)` after a change.
 */
@meta.define({
  name: "TnyScene",
  interfaces: [ INotify ],
  members: [
    [ meta.ATTR, "ballpark", meta.READWRITE | meta.NOTIFY ]
  ],
  chainTo: ICjsGraphRoot
})
export class TnyScene extends ICjsGraphRoot
{

    /**
     * EveSpaceScene.ballpark (IEveBallpark): the scene shifts its origin by
     * the ballpark's reference point each frame (EveUpdateContext.UpdateOrigin),
     * so the world moves past the ego ball. Null when unset; the host owns the
     * park (the runtime never imports Destiny).
     * @adapted Tny reads the native EveSpaceScene READWRITE member without saving it.
     * @returns {object|null} The host's ballpark.
     */
    @type.object.ref("IEveBallpark")
    get ballpark()
    {
        return this.wrapped === null ? null : this.wrapped.ballpark;
    }

    /**
     * Changes the borrowed scene's live ballpark link.
     * @adapted Tny forwards the native EveSpaceScene READWRITE member.
     * @param {object|null} value The host's ballpark.
     */
    set ballpark(value)
    {
        this.wrapped.ballpark = value;
    }

    /**
     * Existing scene graph; native lists retain their own admission and notifications.
     * @type {EveSpaceScene|null}
     */
    wrapped = null;

    /**
     * Why each unsupported value is unavailable, by name; absent when it is available.
     * @type {Map}
     */
    _unavailable = new Map();

    /**
     * The UI's change handler, called with a member's name; null when none.
     * @type {Function|null}
     */
    _onModified = null;

    /**
     * The UI's type-info change handler; null when none.
     * @type {Function|null}
     */
    _onTypeInfoModified = null;

    /**
     * The wrappers added through AddObject.
     * @type {Array}
     */
    _objects = [];

    /**
     * The template SetPostProcess loaded, or null while the authored one is in use.
     * @type {object|null}
     */
    postProcessPath = null;

    /**
     * The post process captured on the first SetPostProcess call; null is a valid authored value.
     * @type {object|null}
     */
    _authoredPostProcess = null;

    /**
     * Whether SetPostProcess has captured the authored value.
     * @type {boolean}
     */
    _hasAuthoredPostProcess = false;

    /**
     * @adapted Tny retains its compiled row projection and includes its live ballpark accessor.
     * Carbon's type info shape for this scene: class `TnyScene`, its Tny layers
     * as interfaces, and its members.
     *
     * @returns {Array<object>} `[classInfo, interfaces, members, methods]`.
     */
    GetTypeInfo()
    {
        const className = ClassInfo.exposeToBlue(this.constructor).classId;
        const classInfo = { module: "tny", classname: className, description: "", autovar: 0, signatures: {} };
        // The class id of every class on the prototype chain with its own record, root first.
        const interfaces = {};
        const names = [];
        for (let type = this.constructor; typeof type === "function"; type = Object.getPrototypeOf(type))
        {
            const name = ClassInfo.getData(type)?.classId;
            if (name !== undefined && name.startsWith("Tny") && !names.includes(name)) names.unshift(name);
        }
        for (const name of names) interfaces[name] = 0;
        const members = {};
        const ballpark = ClassInfo.exposeToBlue(TnyScene).memberTable.find(member => member.key === "ballpark");
        const rows = ClassInfo.exposeToBlue(this.constructor).compiled.members;
        // A nearer compiled row claims the name even when its property is excluded below.
        const visibleRows = rows.some(member => member.name === ballpark.name) ? rows : [ ballpark, ...rows ];
        for (const member of visibleRows)
        {
            if (member.role === "property" && member !== ballpark) continue;
            const range = this.constructor.ranges[member.key], reason = this._unavailable.get(member.key) ?? null;
            members[member.name] = { type: VarEntry.typeNameOf(member), iid_name: "", iid_ver: 0, description: "",
                editflags: meta.READWRITE | meta.NOTIFY, min: range ? range[0] : null, max: range ? range[1] : null, choosers: null,
                available: reason === null, reason };
        }
        return [ classInfo, interfaces, members, {} ];
    }

    /**
     * A value changed: ignore it when unavailable, clamp it, push it to the scene, then tell the UI.
     * @adapted Tny forwards live scene writes and tells its UI listener.
     * @param {string} name Member or registration name.
     * @returns {boolean}
     * @adapted the graph root's OnModified dispatches to this per-member body.
     */
    _OnNotifyMember(name)
    {
        if (this._unavailable.has(name))
        {
            this[name] = null;
            return true;
        }
        const range = this.constructor.ranges[name];
        if (range && typeof this[name] === "number") this[name] = Math.min(range[1], Math.max(range[0], this[name]));
        if (name === "ballpark") this.wrapped.ballpark = this.ballpark;
        if (this._onModified) this._onModified(name);
        return true;
    }

    /**
     * Acquires a space object, wraps it in the most specific wrapper, starts
     * its controllers and adds it to this scene unless requested as a preload.
     *
     * @param {object} options `TnySpaceObject.fetch` options: `dna` or `resPath`, `awaitResources`, `name`.
     * @param {Function|null} [onProgress=null] Resource progress callback; implies waiting.
     * @param {boolean} [doNotAdd=false] Return the wrapper without changing scene membership.
     * @returns {Promise<TnySpaceObject>} The acquired wrapper.
     * @throws {TypeError} When the object is no space object.
     */
    async Fetch(options = {}, onProgress = null, doNotAdd = false)
    {
        const object = await TnySpaceObject.acquire(options, onProgress);
        const Wrapper = TnyScene.wrappers.find(Candidate => BeClasses.DynamicCast(object, Candidate.wrappedClass));
        if (!Wrapper) throw new TypeError("TnyScene.Fetch requires a live EveSpaceObject2.");
        const wrapper = Wrapper.fromWrapped(object, options);
        if (!doNotAdd) this.AddObject(wrapper);
        return wrapper;
    }

    /**
     * Adds a space object through the native scene list, once. The scene owns registration.
     * @param {TnySpaceObject} object Object to add.
     * @returns {boolean} True when newly added; false when already present.
     */
    AddObject(object)
    {
        this._ValidateObject(object);
        const objects = this.wrapped.objects;
        if (objects.indexOf(object.wrapped) !== -1) return false;
        if (!objects.Append(object.wrapped)) throw new TypeError("The scene rejected the object.");
        this._objects.push(object);
        return true;
    }

    /**
     * Removes membership without destroying the object or its resources.
     * @param {TnySpaceObject} object Object to remove.
     * @returns {boolean} Whether the ship was present and removed.
     */
    RemoveObject(object)
    {
        this._ValidateObject(object);
        const objects = this.wrapped.objects;
        const index = objects.indexOf(object.wrapped);
        // BlueList.Remove(-1) clears the list, so absence must never reach it.
        if (index === -1 || !objects.Remove(index)) return false;
        // An object put in the scene some other way was never one of this wrapper's.
        const own = this._objects.indexOf(object);
        if (own !== -1) this._objects.splice(own, 1);
        return true;
    }

    /**
     * The scene's default post process (Carbon's m_sceneDefaultPostProcess)
     * from a shipped environment template, replacing the authored one; null
     * restores the authored one. The scene merges it with any post-process
     * volumes itself.
     *
     * @param {string|null} source A template name under
     *   `res:/dx9/postprocess/environmenttemplate/`, a resource path, or null.
     * @returns {Promise<string|null>} The path now in use, or null for the authored one.
     */
    async SetPostProcess(source)
    {
        if (!this._hasAuthoredPostProcess)
        {
            this._authoredPostProcess = this.wrapped.postprocess;
            this._hasAuthoredPostProcess = true;
        }
        if (source === null)
        {
            this.wrapped.postprocess = this._authoredPostProcess;
            this.postProcessPath = null;
            this._PostChanged();
            return null;
        }
        if (typeof source !== "string" || !source) throw new TypeError("TnyScene.SetPostProcess requires a template name, a path or null.");

        const library = CjsLibrary.instance;
        if (!library) throw new Error("TnyScene requires an initialized CjsLibrary.");
        const path = source.includes("/") ? source : `${TnyScene.postProcessTemplates}${source}.black`;
        const postProcess = await library.Fetch(path);
        if (!BeClasses.DynamicCast(postProcess, Tr2PostProcess2)) throw new TypeError(`${path} is not a Tr2PostProcess2.`);
        this.wrapped.postprocess = postProcess;
        this.postProcessPath = path;
        this._PostChanged();
        return path;
    }

    /**
     * Another post process is in use; the UI can refresh its type information.
     * @adapted Tny tells its existing UI listener after replacing the native post process.
     */
    _PostChanged()
    {
        if (this._onTypeInfoModified) this._onTypeInfoModified();
    }

    /**
     * Lets each wrapper read back what the content changed by itself this frame (TnySpaceObject.Sync).
     */
    Sync()
    {
        for (let i = 0; i < this._objects.length; i++) this._objects[i].Sync();
    }

    /**
     * @returns {TnySpaceObject[]} The wrappers this scene added, in order.
     */
    GetObjects()
    {
        return this._objects.slice();
    }

    /**
     * Rejects incompatible wrappers before mutating the native list.
     * @param {TnySpaceObject} object Wrapper to validate before changing scene membership.
     */
    _ValidateObject(object)
    {
        if (!BeClasses.DynamicCast(object, TnySpaceObject))
            throw new TypeError("TnyScene requires a TnySpaceObject.");
    }

    /**
     * Acquires an authored space scene, preserving acquisition and type failures.
     * @param {string} path Scene resource path.
     * @param {object} [options={}] Passed unchanged to the library.
     * @returns {Promise<TnyScene>} Wrapper over the acquired scene.
     */
    static async fetch(path, options = {})
    {
        const library = CjsLibrary.instance;
        if (!library) throw new Error("TnyScene requires an initialized CjsLibrary.");
        if (typeof path !== "string" || !path) throw new TypeError("TnyScene requires a scene resource path.");
        return TnyScene.fromWrapped(await library.Fetch(path, options));
    }

    /**
     * Adapts an existing space scene without acquiring or initializing it again.
     * @adapted Tny borrows the native scene and its live ballpark link.
     * @param {EveSpaceScene} scene Borrowed native scene.
     * @returns {TnyScene}
     */
    static fromWrapped(scene)
    {
        if (!BeClasses.DynamicCast(scene, EveSpaceScene)) throw new TypeError("TnyScene requires a live EveSpaceScene.");
        const wrapper = new this();
        wrapper.wrapped = scene;
        wrapper.ballpark = scene.ballpark;
        return wrapper;
    }

    /**
     * Stable identity for diagnostics and registration.
     * @type {string}
     */
    static className = "TnyScene";

    /**
     * Numeric ranges for the type info; a write is clamped to them.
     * @type {object}
     */
    static ranges = {};

    /**
     * The wrapper classes `Fetch` chooses from, most specific first: the first
     * whose native class the object is wins (ccpwgl's TnyScene.EVE_CLASS).
     * @type {Array}
     */
    static wrappers = [ TnyShip, TnyMobile, TnyStationary, TnySpaceObject ];

    /**
     * Where shipped environment post-process templates live.
     * @type {string}
     */
    static postProcessTemplates = "res:/dx9/postprocess/environmenttemplate/";

}
