// Source: blue/include/IBlueResMan.h:135, blue/include/IBluePaths.h:49,
//   blue/include/IBlueOS.h:226 (process-wide Be* service references).
// Source: blue/src/blue.cpp:333-395 (the Find functions' exposure on the `blue` module).
//
// Carbon registers blueexposure's Find functions (Find.h) on the `blue`
// module; here they are instance methods of the `blue` holder
// that forward to their bodies, the statics on BlueClasses. Modules the holder itself imports
// call the statics: importing the `blue` instance from them would be an
// import cycle.
import { BluePaths } from "./BluePaths.js";
import { CjsBlueResOutputs } from "../io/CjsBlueResOutputs.js";
import { BlueOS } from "./BlueOS.js";
import { BlueClasses } from "../exposure/BlueClasses.js";
import { CjsBlueScenes } from "../exposure/CjsBlueScenes.js";
import { BeClasses } from "../exposure/classes/registry.js";
import { blueEnums } from "../../global/enums/CjsBlueEnumRegistry.js";
import { CjsWwiseSoundEngineStub } from "../../global/audio/CjsWwiseSoundEngineStub.js";

/**
 * Inert holder of the process-wide Blue facilities. Construction creates only
 * local state: no tick registration, pumping, workers, fetch or device work.
 * Domain implementations are supplied or created through the class registry;
 * this layer never imports them. Enum/class registration remains shared with
 * schema so module definitions and the holder have one authoritative registry.
 * There is one, the exported `blue`; a second construction throws.
 */
export class CjsBlue
{
  /** The one holder, set by its construction; a second construction throws. */
  static instance = null;

  /** Constructs the one holder; `blue` is it. */
  constructor()
  {
    if (CjsBlue.instance) throw new Error("CjsBlue is a singleton: use the exported blue");
    CjsBlue.instance = this;
  }

  /** Named enum definitions shared with schema. */
  enums = blueEnums;

  /** Resource manager installed by Blue composition before acquisition. */
  resMan = null;

  /** Existing callback manager supplied by Blue composition. */
  callbackMan = null;

  /** Destruction manager supplied by composition and started by Initialize. */
  desMan = null;

  /** Walk service supplied by Blue composition. */
  traversal = null;

  /** Frame-time scheduler supplied by Blue composition; Tick starts its frame. */
  scheduler = null;

  /** The scene list: each scene adds itself when made and removes itself when it ends. */
  scenes = new CjsBlueScenes();

  /** Path service with no filesystem or remote cache installed initially. */
  paths = new BluePaths();

  /** Ours: where writers write; no output registered initially (CjsBlueResOutputs.js). */
  outputs = new CjsBlueResOutputs();

  /** Host-pumped clock; construction does not register any tick recipient. */
  os = new BlueOS();

  /** Carbon's `BeClasses` (BlueClasses.cpp:28): blueexposure's registry, made by `BlueClasses.initialize()`. */
  classes = BlueClasses.initialize() ? BeClasses : null;

  /** Shared settings owner installed by CjsLibrary; Blue imports no settings implementation. */
  settings = null;

  /** SOF service; absent until supplied or explicitly requested at initialization. */
  sof = null;

  /**
   * Ours: the one character library, a `CjsCharacterLibraryManager`, shared by
   * every character as the SOF's data is by every ship. Absent until the
   * composition root (`CjsLibrary.Initialize`) supplies it, as it does `sof`.
   * Installation keeps Blue independent of character-layer imports.
   */
  characterLibrary = null;

  /** Silent, dependency-light default; an installed playback engine replaces it. */
  audio = new CjsWwiseSoundEngineStub();

  /**
   * Starts the composed services after their registrations and settings are ready.
   * Carbon starts callbacks before resource loading (blue/src/ResourceLoading.cpp:85-98).
   * Each service keeps its own dependencies and registers its own ticks.
   *
   * @param {object} [options={}] Optional domain services.
   * @param {object|boolean|null} [options.sof=null] Service, or true to create registered EveSOF.
   * @param {object|null} [options.characterLibrary=null] Character library to initialize.
   * @param {object} [options.audio] Audio engine; omitted retains the silent default.
   * @returns {Promise<CjsBlue>} This initialized holder.
   * @throws {Error} When requested SOF is unregistered, or a child fails to initialize.
   */
  async Initialize({ sof = null, characterLibrary = null, audio = this.audio } = {})
  {
    if (sof === true)
    {
      sof = this.classes.CreateInstanceFromName("EveSOF");
      if (sof === null) throw new Error("EveSOF is not registered");
    }
    this.sof = sof;
    this.characterLibrary = characterLibrary;
    this.audio = audio;

    await this.callbackMan.Initialize(this);
    await this.resMan.Initialize(this);
    await this.desMan.Initialize(this);
    if (this.sof !== null) await this.sof.Initialize(this);
    if (this.characterLibrary !== null) await this.characterLibrary.Initialize(this);
    await this.audio.Initialize(this);
    return this;
  }

  /**
   * One frame: the scheduler's frame start, the OS pump, then the desMan. The traversal has no per-frame work.
   * @adapted Carbon's pump calls BeClasses->ProcessPendingDeletes() after TickTickers (BlueOS.cpp:731, :763); here the library tick calls it after the pump.
   * @returns {void}
   */
  Tick()
  {
    this.scheduler.Tick();
    this.os.PumpOS();
    this.desMan.Tick();
  }

  /**
   * Acquires DNA through SOF and resource paths through the resource manager.
   *
   * @param {string|object} value DNA or a resource request.
   * @param {object} [options] Options forwarded to the selected service.
   * @param {boolean} [options.awaitResources=false] Wait for the result's resources through resMan.Watch.
   * @returns {Promise<object|null>} The acquired object or the SOF's null result.
   */
  async Fetch(value, { awaitResources = false, ...options } = {})
  {
    let result;
    if (typeof value === "string" && !/^[a-z][a-z0-9+.-]*:[/\\]/i.test(value)
      && value.split(":").length >= 3)
    {
      if (!this.sof) throw new Error("SOF is not configured");
      result = await this.sof.BuildFromDNA(value, options);
    }
    else
    {
      result = await this.resMan.Fetch(value, options);
    }
    if (awaitResources && result) await this.resMan.Watch(result);
    return result;
  }

  /**
   * `EnumerateChildren(obj, onChild)` (Find.h:139-148): every object an
   * object references directly, through its members and its collections.
   *
   * @adapted a collection item gets its member's row where Carbon's form (Find.h:140) passes null, and a direct member
   *   a null index where Carbon passes 0. Carbon reports a collection member's list object as a child and
   *   reaches the list's items through the list's own IList/IBlueDict interface.
   *   JavaScript collections are not Blue objects, so a declared collection's
   *   object items are reported here as children of the owner, with the member
   *   and the item's index or key. Members run in the class's canonical order, derived to base, as
   *   Carbon walks `mParentClassInfo`; storage is read without running accessors.
   *   The body is `BlueClasses.EnumerateChildren`, with this method's own callbacks in place of
   *   `BlueClasses.EnumerateChildren__OnChild`'s.
   * @param {object} obj Object whose immediate children are enumerated.
   * @param {function(object, object, (number|string|null)): void} onChild
   *   Receives the child, the member's row (a VarEntry), and the collection index or
   *   key (null for a direct member).
   * @returns {void}
   */
  EnumerateChildren(obj, onChild)
  {
    BlueClasses.EnumerateChildren(
      obj,
      (child, _type, member) => onChild(child, member, null),
      (child, index, member) => onChild(child, member, index),
      (child, key, member) => onChild(child, member, key),
      () => true
    );
  }

  /**
   * `EnumerateChildren(obj, onAttribute, onListItem, onDictItem, filter)` (Find.h:66-137): the body is
   * `BlueClasses.EnumerateChildren`.
   *
   * @adapted collection items come from the member that holds them, as `BlueClasses.EnumerateChildren` gives them.
   * @param {object} obj Object whose immediate children are enumerated.
   * @param {function(object, Function, object, number): void} onAttribute Direct member child.
   * @param {function(object, number, object, object): void} onListItem List or set item.
   * @param {function(object, string, object, object): void} onDictItem Map value.
   * @param {function(object): boolean} filter Row test, given each member's VarEntry.
   * @returns {void}
   */
  EnumerateChildren__Filter(obj, onAttribute, onListItem, onDictItem, filter)
  {
    BlueClasses.EnumerateChildren(obj, onAttribute, onListItem, onDictItem, filter);
  }

  /**
   * `FindRoute`: every route from one object to another. Carbon's `blue` module exposes Find.h's functions
   * (blue/src/blue.cpp:333-395); the body is `BlueClasses.findRoute`.
   *
   * @implemented
   * @param {object} from Start of the routes.
   * @param {object} to End of the routes.
   * @returns {Array<Array<Array<*>>>} Every route.
   */
  FindRoute(from, to)
  {
    return BlueClasses.findRoute(from, to);
  }

  /**
   * `FindFirstRoute`: the first route from one object to another. Carbon's `blue` module exposes Find.h's functions
   * (blue/src/blue.cpp:333-395); the body is `BlueClasses.findFirstRoute`.
   *
   * @implemented
   * @param {object} from Start of the route.
   * @param {object} to End of the route.
   * @returns {Array<Array<*>>} The route.
   */
  FindFirstRoute(from, to)
  {
    return BlueClasses.findFirstRoute(from, to);
  }

  /**
   * `FindAllReferences`: every object in a tree, with the references that reach it. Carbon's `blue` module exposes Find.h's functions
   * (blue/src/blue.cpp:333-395); the body is `BlueClasses.findAllReferences`.
   *
   * @implemented
   * @param {IRoot} root Root of the tree.
   * @returns {Map<object, Array<Array<*>>>} References per reached object.
   */
  FindAllReferences(root)
  {
    return BlueClasses.findAllReferences(root);
  }

  /**
   * `FindInterface`: every object in a hierarchy that maps an interface. Carbon's `blue` module exposes Find.h's functions
   * (blue/src/blue.cpp:333-395); the body is `BlueClasses.findInterface`.
   *
   * @implemented
   * @param {object|null} obj Root object.
   * @param {string} iidName Interface name.
   * @returns {object[]} Objects mapping the interface.
   */
  FindInterface(obj, iidName)
  {
    return BlueClasses.findInterface(obj, iidName);
  }

  /**
   * `FindReference`: whether one object is reachable from another. Carbon's `blue` module exposes Find.h's functions
   * (blue/src/blue.cpp:333-395); the body is `BlueClasses.findReference`.
   *
   * @implemented
   * @param {object|null} from Source object.
   * @param {object|null} to Destination object.
   * @returns {boolean} Whether to is reachable from from.
   */
  FindReference(from, to)
  {
    return BlueClasses.findReference(from, to);
  }
}
