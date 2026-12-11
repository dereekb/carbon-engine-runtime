import { blue } from "#blue";
import { BeClasses } from "../global/blueexposure/registry.js";
// CarbonEngineJS original (no Carbon counterpart). The audio system
// composition root: owns the AudManager + AudStaticDataRepository + WebAudio
// backend and wires them into the AudGameObjResource realization seams.
// Implements the ICjsAudioSystem contract shape consumed by core composition.
//
// Headless-first: constructing the system does NOT require an AudioContext -
// pass one (or a factory) only when sound should actually be realized. Without
// it, the graph runs in Carbon's null-manager/headless mode untouched.
import { AudGameObjResource } from "./trinity/audio/AudGameObjResource.js";
import { CjsWwiseSoundEngineStub } from "../global/audio/CjsWwiseSoundEngineStub.js";
import { AudEmitter } from "./trinity/audio/AudEmitter.js";
import { AudManager } from "./trinity/audio/AudManager.js";
import { AudSettings } from "./generated/audio/AudSettings.js";
import { AudStaticDataRepository } from "./trinity/audio/AudStaticDataRepository.js";
import { AudioCurveSetDriver } from "./trinity/audio/AudioCurveSetDriver.js";
import { CjsWebAudioSoundEngine } from "./CjsWebAudioSoundEngine.js";
import { CjsMusicEngine } from "./CjsMusicEngine.js";
import { ICjsMusicEngine } from "./ICjsMusicEngine.js";
import { CjsAudioBackendGlobalReaders } from "./internal/CjsAudioBackendGlobalReaders.js";
import { CjsBusDuckingController } from "./internal/CjsBusDuckingController.js";
import { CjsBusGraphRuntime } from "./internal/CjsBusGraphRuntime.js";
import { CjsSharedBusMixer } from "./internal/CjsSharedBusMixer.js";
import {
    normalizeWwiseDynamicsMode,
    normalizeWwiseDistortionMode,
    normalizeWwiseModulationMode,
    normalizeWwiseMeterFeedbackMode,
    normalizeWwiseReverbMode,
    normalizeWwiseRoomVerbMode,
    normalizeWwiseVoiceLimitMode,
} from "./internal/busEffects.js";
import {
    normalizeWwiseObstructionOcclusionMode,
} from "./internal/obstructionOcclusion.js";
import { meta } from "#schema";

/**
 * Composes the repository, native manager, backend and optional music engine.
 * Attach permits one System at a time; Enable initializes its backend before
 * connecting the shared mixer and enabling manager ticks. Normal hosts pump
 * Blue instead of processing audio a second time each frame.
 *
 * This System owns the bus runtime and mixer for its enabled backend generation.
 * Disable retains that generation for reuse; Dispose ends it. The AudioContext
 * remains host-owned and is never closed by this System.
 */
@meta.define("CjsAudioSystem")
export class CjsAudioSystem
{
    /**
     * Validates the small host-owned music-engine contract.
     *
     * An engine must implement every method declared by ICjsMusicEngine,
     * including its control, refresh and media methods. PostEvent must call
     * its completion callback exactly once. A createMusicEngine(options) factory
     * is called
     * synchronously at `Enable()` with `{ context, destination, graph,
     * loadMedia, ... }` and must return the engine, not a promise. Without a
     * factory or injected engine, a `musicGraph` selects the built-in
     * `CjsMusicEngine`.
     * @param {ICjsMusicEngine|null|undefined} engine Injected engine, or no engine.
     * @returns {ICjsMusicEngine|null} The supplied engine, or null.
     * @throws {TypeError} For an asynchronous factory result or missing methods.
     */
    static ValidateMusicEngine(engine)
    {
        if (engine === null || engine === undefined)
        {
            return null;
        }
        if (typeof engine?.then === "function")
        {
            throw new TypeError("A music-engine factory must return an engine synchronously.");
        }
        // A host-injected engine is the one boundary here: it must declare
        // every ICjsMusicEngine method, so a gap fails at injection instead of
        // at the first call.
        const required = Object.getOwnPropertyNames(ICjsMusicEngine.prototype)
            .filter(name => name !== "constructor");
        const missing = required.filter(name => typeof engine[name] !== "function");
        if (missing.length)
        {
            throw new TypeError(`A music engine must implement ICjsMusicEngine. Missing: ${missing.join(", ")}.`);
        }
        return engine;
    }

    manager = new AudManager();

    repository = new AudStaticDataRepository();

    backend = null;

    musicEngine = null;

    _attached = false;

    _loadBuffer = null;

    _hasEventStops = null;

    _hasSfxEvent = null;

    _resolveSfxProgram = null;

    _continueSfxProgram = null;

    _prepareSfxProgram = null;

    _stateTransitions = null;

    _createContext = null;

    _distanceScale = 1;

    _musicGraph = null;

    _loadMedia = null;

    _createMusicEngine = null;

    _providedMusicEngine = null;

    _applyRTPC = null;

    _releaseGameObj = null;

    _busRtpcs = null;

    _busStates = null;

    _busDucking = null;

    _busEffects = null;

    _busGraph = null;

    _busDuckingController = null;

    _busGraphRuntime = null;

    _busMixer = null;

    _wwiseDynamics = "strict";

    _wwiseDistortion = "strict";

    _wwiseModulation = "strict";

    _wwiseReverb = "strict";
    _wwiseRoomVerb = "strict";

    _wwiseMeterFeedback = "strict";

    _wwiseObstructionOcclusion = "strict";

    _wwiseVoiceLimits = "strict";

    _adoptedEmitters = new Set();

    _adoptedCurveSetDrivers = new Set();

    /** Creates a headless-first audio composition with optional realization inputs. */
    constructor({
        createContext,
        loadBuffer,
        hasEventStops,
        hasSfxEvent,
        resolveSfxProgram,
        continueSfxProgram,
        prepareSfxProgram,
        stateTransitions,
        audioMetadata,
        distanceScale,
        musicGraph,
        loadMedia,
        musicEngine,
        createMusicEngine,
        applyRTPC,
        releaseGameObj,
        busRtpcs,
        busStates,
        busDucking,
        busEffects,
        busGraph,
        wwiseDynamics = "strict",
        wwiseDistortion = "strict",
        wwiseModulation = "strict",
        wwiseReverb = "strict",
        wwiseRoomVerb = "strict",
        wwiseMeterFeedback = "strict",
        wwiseObstructionOcclusion = "strict",
        wwiseVoiceLimits = "strict",
    } = {})
    {
        this.manager.UpdateSettings(new AudSettings());
        this._createContext = createContext ?? null;
        this._loadBuffer = loadBuffer ?? null;
        this._hasEventStops = typeof hasEventStops === "function"
            ? hasEventStops
            : null;
        this._hasSfxEvent = typeof hasSfxEvent === "function"
            ? hasSfxEvent
            : null;
        this._resolveSfxProgram = typeof resolveSfxProgram === "function"
            ? resolveSfxProgram
            : null;
        this._continueSfxProgram =
            typeof continueSfxProgram === "function"
                ? continueSfxProgram
                : null;
        this._prepareSfxProgram =
            typeof prepareSfxProgram === "function"
                ? prepareSfxProgram
                : null;
        this._stateTransitions = stateTransitions ?? null;
        this._distanceScale = Number(distanceScale) || 1;
        this._musicGraph = musicGraph ?? null;
        this._loadMedia = loadMedia ?? null;
        this._providedMusicEngine = musicEngine ?? null;
        this._createMusicEngine = typeof createMusicEngine === "function" ? createMusicEngine : null;
        this._applyRTPC = typeof applyRTPC === "function" ? applyRTPC : null;
        this._releaseGameObj = typeof releaseGameObj === "function"
            ? releaseGameObj
            : null;
        this._busRtpcs = busRtpcs ?? null;
        this._busStates = busStates ?? null;
        this._busDucking = busDucking ?? null;
        this._busEffects = busEffects ?? null;
        this._busGraph = busGraph ?? null;
        this._wwiseDynamics = normalizeWwiseDynamicsMode(wwiseDynamics);
        this._wwiseDistortion = normalizeWwiseDistortionMode(
            wwiseDistortion,
        );
        this._wwiseModulation = normalizeWwiseModulationMode(
            wwiseModulation,
        );
        this._wwiseReverb = normalizeWwiseReverbMode(wwiseReverb);
        this._wwiseRoomVerb = normalizeWwiseRoomVerbMode(wwiseRoomVerb);
        this._wwiseMeterFeedback = normalizeWwiseMeterFeedbackMode(
            wwiseMeterFeedback,
        );
        this._wwiseObstructionOcclusion =
            normalizeWwiseObstructionOcclusionMode(
                wwiseObstructionOcclusion,
            );
        this._wwiseVoiceLimits = normalizeWwiseVoiceLimitMode(
            wwiseVoiceLimits,
        );
        if (audioMetadata)
        {
            this.repository.Initialize(audioMetadata);
        }
    }

    /** Wires the three AudGameObjResource seams to this system; a different owner must be disposed first. */
    Attach()
    {
        if (AudGameObjResource.manager && AudGameObjResource.manager !== this.manager)
        {
            throw new Error("Another audio system is attached; dispose it before attaching this system");
        }
        AudGameObjResource.manager = this.manager;
        AudGameObjResource.staticDataRepository = this.repository;
        AudGameObjResource.backend = this.backend ?? new CjsWwiseSoundEngineStub();
        this._attached = true;
        return this;
    }

    /**
     * Creates the WebAudio backend (browser-gesture time) and enables the engine.
     * Returns whether the engine actually enabled. Without a context the manager
     * stays a true null manager (Carbon Init-failure semantics): banks are never
     * tracked, posts return 0 and queue emitter-side for replay on a later
     * successful Enable's wake pass. This system must be attached before enabling;
     * engine Init belongs to its native manager and runs before JS music/bus composition.
     * @adapted System grants captured-bank playback only to its built-in music engine; injected engines retain their existing contract.
     * @param {string[]} [soundBanksToLoad=[]] Bank names requested on enablement.
     * @returns {boolean} Whether the attached engine enabled successfully.
     */
    Enable(soundBanksToLoad = [])
    {
        if (!this._attached || AudGameObjResource.manager !== this.manager) return false;
        if (!this.backend && this._createContext)
        {
            const context = this._createContext();
            if (context)
            {
                this._busGraphRuntime = new CjsBusGraphRuntime(this._busGraph);
                this._busDuckingController = new CjsBusDuckingController(
                    this._busDucking,
                );
                this.backend = new CjsWebAudioSoundEngine({
                    context,
                    repository: this.repository,
                    loadBuffer: this._loadBuffer,
                    isLoop: eventName => this.repository.EventIsLoop(eventName),
                    hasEventStops: this._hasEventStops,
                    hasSfxEvent: this._hasSfxEvent,
                    resolveSfxProgram: this._resolveSfxProgram,
                    continueSfxProgram: this._continueSfxProgram,
                    prepareSfxProgram: this._prepareSfxProgram,
                    stateTransitions: this._stateTransitions,
                    distanceScale: this._distanceScale,
                    applyRTPC: this._applyRTPC,
                    busRtpcs: this._busRtpcs,
                    busStates: this._busStates,
                    busDuckingController: this._busDuckingController,
                    busEffects: this._busEffects,
                    wwiseDynamics: this._wwiseDynamics,
                    wwiseDistortion: this._wwiseDistortion,
                    wwiseModulation: this._wwiseModulation,
                    wwiseReverb: this._wwiseReverb,
                    wwiseRoomVerb: this._wwiseRoomVerb,
                    wwiseMeterFeedback: this._wwiseMeterFeedback,
                    wwiseObstructionOcclusion:
                        this._wwiseObstructionOcclusion,
                    busGraphRuntime: this._busGraphRuntime,
                });

            }
        }
        if (this._attached)
        {
            AudGameObjResource.backend = this.backend ?? new CjsWwiseSoundEngineStub();
        }
        // Audio's slot always holds a silent engine. That is not evidence that
        // this playback system acquired its own requested audio context.
        if (!this.backend)
        {
            this.manager.Disable();
            return false;
        }
        if (this.manager.GetState() === "uninitialized" && !this.manager._Init()) return false;
        if (this._busGraphRuntime && !this._busMixer)
        {
            this._busMixer = new CjsSharedBusMixer({
                context: this.backend._context,
                runtime: this._busGraphRuntime,
                destination: this.backend.masterGain,
                authoredMasterDestination: this.backend._limiter,
                busRtpcs: this._busRtpcs,
                busStates: this._busStates,
                busDuckingController: this._busDuckingController,
                globalReaders: this._CreateGlobalControlReaders(),
                wwiseDynamics: this._wwiseDynamics,
                wwiseMeterFeedback: this._wwiseMeterFeedback,
                wwiseVoiceLimits: this._wwiseVoiceLimits,
            });
        }
        this.backend.SetBusMixer(this._busMixer);
        if (!this.musicEngine)
        {
            this.musicEngine = this._CreateMusicEngine(this.backend._context);
        }
        this.backend.SetMusicEngine(this.musicEngine, {
            bankPlayback: this._providedMusicEngine === null && this._createMusicEngine === null,
        });
        for (const emitter of this._adoptedEmitters)
        {
            this._RecoverInitialEvent(emitter);
        }
        this.manager.Enable(soundBanksToLoad);
        if (this.manager.enabled)
        {
            for (const emitter of this._adoptedEmitters)
            {
                emitter.RealizePlacement();
            }
            for (const driver of this._adoptedCurveSetDrivers)
            {
                driver.Initialize();
            }
        }
        return this.manager.enabled;
    }

    /** Creates the backend's global RTPC and State readers once per enable. */
    _CreateGlobalControlReaders()
    {
        return new CjsAudioBackendGlobalReaders(this.backend);
    }

    /**
     * Creates or validates the configured music engine for one backend.
     * @adapted The built-in owner accepts captured bank graphs without requiring a prepared graph at construction.
     * @param {AudioContext} context Borrowed playback context.
     * @returns {object} Existing built-in or explicitly supplied music engine.
     */
    _CreateMusicEngine(context)
    {
        if (this._providedMusicEngine)
        {
            return CjsAudioSystem.ValidateMusicEngine(
                this._providedMusicEngine,
            );
        }

        const options = {
            context,
            destination: this.backend.masterGain ?? context.destination,
            graph: this._musicGraph,
            loadMedia: this._loadMedia,
            busRtpcs: this._busRtpcs,
            busStates: this._busStates,
            busDuckingController: this._busDuckingController,
            busEffects: this._busEffects,
            busGraphRuntime: this._busGraphRuntime,
            busMixer: this._busMixer,
            globalReaders: this._CreateGlobalControlReaders(),
        };

        if (this._createMusicEngine)
        {
            return CjsAudioSystem.ValidateMusicEngine(
                this._createMusicEngine(options),
            );
        }
        return new CjsMusicEngine(options);
    }

    /**
     * Culls emitters, clears banks, unregisters manager ticks and stops playback.
     * Retains the initialized backend and bus generation for a later Enable.
     * @returns {void}
     */
    Disable()
    {
        this.manager.Disable();
        this.backend?.StopAll();
    }

    /**
     * Explicitly processes audio once. Normal hosts drive Blue's tick instead;
     * the enabled native manager is its registered recipient.
     */
    Process()
    {
        this.manager.Process();
    }

    /**
     * Replaces the optional music engine. Applications can inject an engine
     * backed by WebAudio buffers, HTMLMediaElement streaming, or another host
     * source as long as it implements the documented music-engine contract.
     */
    SetMusicEngine(engine, { disposePrevious = true } = {})
    {
        const next = CjsAudioSystem.ValidateMusicEngine(engine);
        const previous = this.musicEngine;
        if (previous === next)
        {
            return next;
        }
        this.backend?.SetMusicEngine(null);
        if (disposePrevious)
        {
            previous?.Dispose();
        }
        this.musicEngine = next;
        this._providedMusicEngine = next;
        this.backend?.SetMusicEngine(next);
        return next;
    }

    /**
     * Posts an event directly to the injected/built-in music engine.
     *
     * Bypasses the Carbon event catalog, so application-owned event names need
     * no Wwise metadata. Returns 0 when the engine does not handle the event.
     */
    PostMusicEvent(eventName, onFinished)
    {
        return this.backend?.PostMusicEvent(eventName, onFinished) ?? 0;
    }

    /** Stops a directly posted or emitter-routed music event. */
    StopMusicEvent(playingID, fadeOutDuration = 1000)
    {
        return this.backend?.StopMusicEvent(playingID, fadeOutDuration) ?? false;
    }

    /**
     * Releases one decoded source from the built-in music cache. Sources that
     * are still playing keep their buffer until they finish.
     */
    ReleaseMusicMedia(sourceId)
    {
        return this.musicEngine?.ReleaseMedia(sourceId) ?? false;
    }

    /** Releases all inactive decoded sources retained by the music engine. */
    ClearMusicMedia()
    {
        return this.musicEngine?.ClearMedia() ?? 0;
    }

    /**
     * Creates and adopts one Carbon AudEmitter from a plain descriptor. A
     * descriptor position places the emitter through SetPosition, the one call
     * that marks a Carbon game object as placed; `position` itself is READ.
     */
    CreateEmitter(descriptor = {})
    {
        const { position, ...values } = descriptor;
        if (values.eventPrefix === undefined && values.prefix !== undefined)
        {
            values.eventPrefix = values.prefix;
        }
        if (values.scalingFactor === undefined && values.attenuationScalingFactor !== undefined)
        {
            values.scalingFactor = values.attenuationScalingFactor;
        }
        delete values.prefix;
        delete values.attenuationScalingFactor;
        const emitter = AudEmitter.from(values);
        if (position !== undefined) emitter.SetPosition([ 0, 0, 1 ], [ 0, 1, 0 ], position);
        return this.AdoptEmitter(emitter);
    }

    /**
     * Registers an emitter constructed before system attachment. Idempotent
     * for the same object and rejects a different object reusing its ID.
     */
    AdoptEmitter(emitter)
    {
        if (!(emitter instanceof AudGameObjResource))
        {
            throw new TypeError("CjsAudioSystem.AdoptEmitter requires an AudGameObjResource.");
        }
        const existing = this.manager.GetAudioEmitter(emitter.ID);
        if (existing && existing !== emitter)
        {
            throw new Error(`Audio game-object ID ${emitter.ID} is already registered.`);
        }
        if (!existing)
        {
            this.manager.RegisterGameObject(emitter.ID, emitter);
        }
        this._adoptedEmitters.add(emitter);
        if (this.manager.enabled)
        {
            this._RecoverInitialEvent(emitter);
            emitter.Wake();
            emitter.RealizePlacement();
        }
        return emitter;
    }

    /** Recovers one persisted Initialize-time event lost before graph seams existed. */
    _RecoverInitialEvent(emitter)
    {
        if (!emitter.isUsed && emitter.eventName)
        {
            emitter.PostEvent(emitter.eventName);
        }
    }

    /** Registers a preconstructed audio curve-set driver. */
    AdoptCurveSetDriver(driver)
    {
        if (!(driver instanceof AudioCurveSetDriver))
        {
            throw new TypeError(
                "CjsAudioSystem.AdoptCurveSetDriver requires an AudioCurveSetDriver.",
            );
        }
        if (!this._adoptedCurveSetDrivers.has(driver))
        {
            driver.Initialize();
            this._adoptedCurveSetDrivers.add(driver);
        }
        return driver;
    }

    /**
     * Adopts every audio game object and curve driver in a declared graph. Ours: the root's `Traverse` walks the graph
     * over every kind of row, our members included, and visits each object it reaches once; the walk follows owned
     * members only, does not enter a resource and stops at an ended or indestructible object. Carbon has no such walk:
     * each emitter registers itself with the audio manager when made (AudGameObjResource.cpp:54-61, the call at :60).
     *
     * @param {object|null} root Root, including plain classes with Blue definitions.
     * @returns {object[]} Adopted objects, in visit order.
     */
    AdoptGraph(root)
    {
        const adopted = [];
        if (!root) return adopted;

        root.Traverse(value =>
        {
            if (BeClasses.DynamicCast(value, AudGameObjResource))
            {
                adopted.push(this.AdoptEmitter(value));
            }
            else if (BeClasses.DynamicCast(value, AudioCurveSetDriver))
            {
                adopted.push(this.AdoptCurveSetDriver(value));
            }
        });
        return adopted;
    }

    /** Stops and unregisters an adopted emitter. */
    ReleaseEmitter(emitter)
    {
        if (!(emitter instanceof AudGameObjResource)
            || !this._adoptedEmitters.has(emitter)
            || this.manager.GetAudioEmitter(emitter.ID) !== emitter)
        {
            return false;
        }
        emitter.StopAll();
        emitter.UnregisterWwiseObject();
        this.backend?.ReleaseGameObj(emitter.ID);
        this.manager.RemoveCallbackGameObject(emitter.ID);
        this.manager.UnregisterGameObject(emitter.ID);
        this._adoptedEmitters.delete(emitter);
        this._releaseGameObj?.(emitter.ID);
        return true;
    }

    /** Releases one adopted audio curve-set driver's monitored watcher. */
    ReleaseCurveSetDriver(driver)
    {
        if (!(driver instanceof AudioCurveSetDriver)
            || !this._adoptedCurveSetDrivers.has(driver))
        {
            return false;
        }
        driver.Dispose();
        this._adoptedCurveSetDrivers.delete(driver);
        return true;
    }

    /**
     * Releases every adopted audio game object and curve driver in a declared graph, over the same walk as
     * `AdoptGraph`. Carbon has no such walk: each emitter unregisters itself from the audio manager in its destructor
     * (~AudGameObjResource, AudGameObjResource.cpp:105-111, UnregisterGameObject at :110).
     *
     * @param {object|null} root Root whose reachable audio objects are released.
     * @returns {object[]} Objects actually released, once each in visit order.
     */
    ReleaseGraph(root)
    {
        const released = [];
        if (!root) return released;

        root.Traverse(value =>
        {
            if (BeClasses.DynamicCast(value, AudGameObjResource) && this.ReleaseEmitter(value))
            {
                released.push(value);
            }
            else if (BeClasses.DynamicCast(value, AudioCurveSetDriver) && this.ReleaseCurveSetDriver(value))
            {
                released.push(value);
            }
        });
        return released;
    }

    /**
     * Ends the native manager/engine, releases owned music/buses and detaches its seams.
     * The manager terminates the backend; this System disposes its mixer and route
     * runtime. The host AudioContext stays open. Use a new System after disposal.
     * @returns {void}
     */
    Dispose()
    {
        this.manager.Disable();
        for (const emitter of [ ...this._adoptedEmitters ])
        {
            this.ReleaseEmitter(emitter);
        }
        for (const driver of [ ...this._adoptedCurveSetDrivers ])
        {
            this.ReleaseCurveSetDriver(driver);
        }
        this.backend?.SetMusicEngine(null);
        this.musicEngine?.Dispose();
        this.musicEngine = null;
        this._providedMusicEngine = null;
        blue.desMan.FinalDelete(this.manager);
        this.backend = null;
        this._busMixer?.Dispose();
        this._busMixer = null;
        this._busGraphRuntime?.Dispose();
        this._busGraphRuntime = null;
        this._busDuckingController?.Dispose();
        this._busDuckingController = null;
        if (AudGameObjResource.manager === this.manager)
        {
            AudGameObjResource.manager = null;
            AudGameObjResource.staticDataRepository = null;
            AudGameObjResource.backend = new CjsWwiseSoundEngineStub();
        }
        this._attached = false;
    }
}
