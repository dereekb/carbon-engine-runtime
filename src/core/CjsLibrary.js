import { CjsGraph } from "../global/graph/CjsGraph.js";
import { blue } from "../blue/index.js";
import { installBlueServices } from "../blue/blue.js";
import { BeCallbackMan } from "../blue/services/BlueCallbackMan.js";
import { BeClasses } from "../blue/exposure/classes/registry.js";
import { BlueCallbackManTicker } from "../blue/services/BlueCallbackManTicker.js";
import { meta, SettingApplies, SettingCategory } from "#schema";
import { CjsOverlay2D } from "./overlay/CjsOverlay2D.js";

import { CopyConfiguration, ValidateConfiguration } from "./configurationValues.js";
import { snapshotWebIdl } from "./platform/browserHelpers.js";
import { Backend } from "../global/blueexposure/meta.js";
import { SelectBackend } from "./platform/backendSelection.js";
import { DefaultConfiguration } from "./configuration.js";
import { ImageIO } from "../resource/imageio/ImageIO.js";
import { TriSettingsRegistrar } from "../trinity/core/TriSettingsRegistrar.js";
import { TriTextureRes } from "../trinity/resources/texture/TriTextureRes.js";
import { Tr2EffectRes } from "../trinity/shader/Tr2EffectRes.js";
import { trinity, TriDevice, Tr2FontManager, Tr2Renderer, Tr2RenderContext_GetMainThreadRenderContext } from "../trinity/index.js";
import { SetEffectPathDefaults } from "#utils/effectPath";
import { CjsLibrarySettingsTicker } from "./CjsLibrarySettingsTicker.js";

let activeLibrary = null;

/** The audio Trinity barrel, imported once by the first DNA Fetch. */
let sofAudioClasses = null;

/**
 * Settings this library holds at a fixed value, with the reason. A requested
 * value is still recorded (and an application may still save it); the owner
 * always receives the fixed one.
 */
const FORCED_SETTINGS = new Map([
  // Carbon's g_newBloom (default true, Tr2PostProcessRenderer.cpp:23-24) works
  // but is not fully supported or set up in Carbon itself.
  [ "newBloom", { value: false, reason: "Not fully supported in Carbon" } ]
]);

/** The device backends, as AttachTrinity's `backend` and a setting's `backend` name them, with their labels. */
const BACKEND_CATEGORIES = Object.freeze({ webgpu: "WebGPU", webgl2: "WebGL2", stub: "GPU-free" });


/** Reader/factory policy is installed at startup; changing it requires reboot. */
const REBOOT_CONFIGURATION_SECTIONS = new Set([
  "formats", "objectLoaders", "objectBuilders", "extensions",
  "resourceConstructors", "imageHandlers", "callbackMan", "effects"
]);

/** BeCallbackMan is process-global: the first library to initialize starts it. */
let callbackManStarted = false;

/** Installed policy follows the cache owner across library wrappers without retaining it. */
const installedResourcePolicies = new WeakMap();

/**
 * Application composition root: selects and realizes a backend before applying
 * startup configuration to Blue's named providers. Construction is inert.
 * Providers supplied to Initialize are borrowed. Initialization does not attach
 * Trinity, start playback, load SOF data or pump a host loop.
 */
export class CjsLibrary
{
  /**
   * Whether the application wants audio. Ours, with no Carbon counterpart.
   * Unavailable until an audio manager is attached (AttachAudio) in a browser
   * with Web Audio; while it is on and available, this library enables the
   * attached manager at the first user gesture (an AudioContext needs one) and
   * disables it when it goes off.
   */
  @meta.setting({
    name: "audioEnabled",
    category: SettingCategory.AUDIO
  })
  static audioEnabled = false;

  /**
   * The initialized application root, or null before startup and after shutdown.
   * Startup reserves the single root before publishing it to application wrappers.
   *
   * @implemented
   * @returns {CjsLibrary|null} The shared, initialized library.
   */
  static get instance()
  {
    return activeLibrary && !activeLibrary._initialization && activeLibrary._previousServices
      ? activeLibrary : null;
  }

  /** Requested entries; construction does not apply them to any owner. */
  _configuration = null;
  /** Entries whose owner call returned successfully; not a claim of GPU activation. */
  _configured = {};
  /** Actual instances selected by Initialize, retained for truthful readback. */
  _configurationOwners = null;
  /** A failed owner call may have mutated its owner before throwing. */
  _configurationFailure = null;

  /** Copies explicit defaults and overrides without installing or starting anything. */
  constructor(configuration = {})
  {
    this._configuration = CopyConfiguration(DefaultConfiguration);
    this.SetConfiguration(configuration);
  }

  /**
   * Replaces supplied named entries, retaining omitted entries without deep merge.
   * Before Initialize this records requests only. Afterwards it forwards only the
   * supplied live entries to their existing owners. Reader and factory policies
   * are recorded for reboot, without invalidating or reloading cached resources.
   * Global append-only registrations
   * cannot be replaced or reset through this API. A failure is rethrown unchanged;
   * prior successful calls remain recorded and are not rolled back.
   */
  SetConfiguration(configuration)
  {
    ValidateConfiguration(configuration);
    if (this._initialization || this._acquisition) throw new Error("Configuration cannot change during initialization or backend acquisition.");
    const patch = CopyConfiguration(configuration);
    const immediate = this._previousServices
      ? LiveConfiguration(patch, this._configurationOwners.settings)
      : patch;
    if (this._previousServices && patch.settings) this._ValidateConfigurationOwners({ settings: patch.settings });
    if (this._previousServices) this._ValidateConfigurationOwners(immediate);
    for (const [section, entries] of Object.entries(patch))
      this._configuration[section] = { ...this._configuration[section], ...entries };
    if (this._previousServices) this._ApplyConfiguration(immediate);
    return this;
  }

  /**
   * Returns requested data and successful owner submissions, plus the last failure.
   * Reader/factory policy changes remain in requested, while configured retains
   * the policy installed at startup. Applying those changes requires reboot;
   * this API never purges or reloads resources implicitly.
   * LOAD settings also wait for reboot. Configured CREATE settings affect later
   * device creation. Backend decisions and realized support are read separately
   * through GetBackendDecision; changing requests does not recreate a live device. Shutdown does not undo global registry mutations.
   */
  GetConfiguration()
  {
    return { requested: CopyConfiguration(this._configuration), configured: CopyConfiguration(this._configured),
      initialized: this._previousServices !== null, owners: this._configurationOwners ? { ...this._configurationOwners } : null,
      failure: this._configurationFailure ? { ...this._configurationFailure } : null };
  }

  /** Checks owner-supported constraints before any entry in a patch is applied. */
  _ValidateConfigurationOwners(configuration)
  {
    const { settings, resMan } = this._configurationOwners;
    for (const [extension, loader] of Object.entries(configuration.objectLoaders || {}))
    {
      const route = resMan.GetExtensionRoute(extension);
      if (route?.loader && route.loader !== loader && !Object.hasOwn(configuration.extensions || {}, extension))
        throw new Error(`objectLoaders.${extension}: submit the corresponding extension route in the same patch; its loader is captured.`);
    }
    for (const [name, value] of Object.entries(configuration.settings || {}))
    {
      const entry = settings.FindSetting(name);
      if (!entry) throw new RangeError(`Setting '${name}' is not registered`);
      if (typeof value !== entry.valueType) throw new TypeError(`Setting '${name}' requires ${entry.valueType}`);
    }
    for (const section of ["imageHandlers", "paths", "outputs", "formats", "callbackModules"])
    {
      for (const [key, value] of Object.entries(configuration[section] || {}))
      {
        const previous = this._configured[section]?.[key];
        const oldIdentity = section === "formats" ? previous?.Format || previous : previous;
        const newIdentity = section === "formats" ? value.Format || value : value;
        if (previous && oldIdentity !== newIdentity)
          throw new Error(`${section}.${key}: owner supports append, not replacement of this registration. Use a new entry name.`);
      }
    }
  }

  /**
   * Applies entries through fixed existing owners; records each successful call.
   *
   * @implemented
   * @param {object} configuration Normalized application registration configuration.
   * @returns {void}
   */
  _ApplyConfiguration(configuration)
  {
    const { resMan, paths, outputs, settings } = this._configurationOwners;
    this._ValidateConfigurationOwners(configuration);
    this._configurationFailure = null;
    for (const section of ["resMan", "formats", "objectLoaders", "objectBuilders", "extensions",
      "resourceConstructors", "imageHandlers", "paths", "outputs", "settings", "callbackModules", "effects", "deviceResources"])
    {
      const entries = configuration[section] || {};
      if (section === "effects" && Object.keys(entries).length)
      {
        try
        {
          // Effects are committed together, once: the tree `/effect/` paths
          // resolve into is the tree Tr2EffectRes translates from.
          const { source = null, target = null, translator = null, permutations, shaderModel = "high" } = entries;
          if (source !== null && target !== null) Tr2EffectRes.CommitBackend({ source, target, translator, permutations });
          SetEffectPathDefaults({ platformName: source, shaderModel });
          this._configured.effects = { ...entries };
        }
        catch (error)
        {
          delete this._configured.effects;
          this._configurationFailure = { section, key: null, error };
          throw error;
        }
        continue;
      }
      if (section === "resMan" && Object.keys(entries).length)
      {
        try
        {
          resMan.Register({ ...entries });
          this._configured.resMan = { ...this._configured.resMan, ...entries };
        }
        catch (error)
        {
          for (const key of Object.keys(entries)) delete this._configured.resMan?.[key];
          this._configurationFailure = { section, key: null, error };
          throw error;
        }
        continue;
      }
      for (const [key, value] of Object.entries(entries))
      {
        try
        {
          if (section === "formats" && value.routes)
          {
            const format = new value.Format(value.options || {});
            format.SetWorkerEnabled(value.workers !== false);
            for (const { extension, ex = "", Res } of value.routes)
            {
              resMan.RegisterExtension(extension + ex, Res, { instance: format });
            }
          }
          else if (["formats", "objectLoaders", "extensions"].includes(section))
            resMan.Register({ [section]: { [key]: value } });
          else if (section === "objectBuilders") resMan.RegisterObjectBuilder(key, value);
          else if (section === "resourceConstructors")
            resMan.RegisterResourceConstructor(key, typeof value === "function" ? new value(resMan) : value);
          else if (section === "imageHandlers") ImageIO.registerImageHandler(value);
          else if (section === "paths")
          {
            if (!paths.IsFileSystemRegistered(value)) paths.RegisterFileSystem(value);
          }
          else if (section === "outputs")
          {
            if (!outputs.IsOutputRegistered(value)) outputs.RegisterOutput(value);
          }
          else if (section === "settings") settings.SetValue(key, FORCED_SETTINGS.has(key) ? FORCED_SETTINGS.get(key).value : value);
          else if (section === "callbackModules") BeCallbackMan.RegisterCallbackModule(key, value);
          // Trinity's sweep reads them on its next tick.
          else if (section === "deviceResources" && key === "idleRule") TriDevice.resourceIdleRule = value;
          else if (section === "deviceResources" && key === "sweepInterval") TriDevice.resourceSweepInterval = value;
          (this._configured[section] ??= {})[key] = value;
        }
        catch (error)
        {
          delete this._configured[section]?.[key];
          this._configurationFailure = { section, key, error };
          throw error;
        }
      }
    }
  }


  /**
   * Builds the device for the backend the host chose and starts Trinity with it:
   * sets the host's abstraction layer on the main render context, constructs the
   * `TriDevice`, creates the font manager (`Tr2FontManager::Initialize`) and calls
   * `trinity.Initialize`, which runs Carbon's InitializeTrinity for them.
   *
   * Ours: Carbon's host builds the device itself (Python's `trinity.TriDevice()`)
   * and Trinity starts when its module loads; here the composition does both, so
   * Trinity imports no device and every class can import `trinity`. The backend
   * is whatever the host built - the WebGPU layer from its own `GPUDevice`, WebGL2,
   * or `Tr2RenderContextALStub` for tests and tools - and nothing maps a name to
   * one or falls back to another.
   *
   * On WebGL2 it turns on the avatar's sRGB copies of its composed outputs
   * (`CjsAvatarDollPublisher.characterPublishSrgb`): WebGL2 has no texture views to sample
   * a composed target as sRGB through, as Carbon and WebGPU do. It writes the setting by
   * name through the settings registry, so core imports no character module; Initialize
   * loads the publisher, which registers it.
   *
   * @param {object} options Start-up options.
   * @param {object} options.renderContextAL The host's abstraction layer.
   * @param {"webgpu"|"webgl2"|"stub"|null} [options.backend] Which backend that layer is; settings
   *   categorised for the other one become unavailable. Null (a stub or tool) marks none.
   * @returns {TriDevice} The device, now `trinity.device`.
   * @throws {Error} When no abstraction layer is given, or Trinity is already initialized.
   * @throws {RangeError} Before Initialize, when `characterPublishSrgb` is not yet registered.
   */
  AttachTrinity({ renderContextAL = null, backend = null } = {})
  {
    if (!renderContextAL) throw new Error("no device backend chosen");
    if (trinity.device) throw new Error("trinity is already initialized");
    if (backend !== null && !Object.hasOwn(BACKEND_CATEGORIES, backend))
      throw new RangeError(`backend must be ${Object.keys(BACKEND_CATEGORIES).join(" or ")}, or null`);
    this._backend = backend;
    TriSettingsRegistrar.getSettings().SetValue("characterPublishSrgb", backend === "webgl2");
    // Forced settings hold before the renderer reads them at creation.
    this._ApplySettingsPolicy(false);
    Tr2RenderContext_GetMainThreadRenderContext().SetRenderContextAL(renderContextAL);
    const device = new TriDevice();
    trinity.Initialize({ device, fontManager: Tr2FontManager.initialize(), renderer: Tr2Renderer });
    this._startedTrinity = true;
    return device;
  }

  /**
   * The browser backend AcquireBackend acquired (CjsBrowserBackend), owned by
   * this library and released by Shutdown; null otherwise.
   */
  backend = null;

  /**
   * Selects and acquires one backend using the same preparation as Initialize,
   * and stages its effect policy. Initialize reuses this acquired backend.
   * Runs before Initialize, because effects are committed at startup. Attach
   * its abstraction layer with AttachTrinity after Initialize. Ours: Carbon's
   * client builds its device itself.
   *
   * @param {object} options Canvas and alphaMode; legacy preference maps to given/request.
   * @adapted Browser backend preparation replaces native client device creation.
   * @param {string} [options.shaderModel="depth"] The shader model `/effect/` paths resolve to.
   * @returns {Promise<CjsBrowserBackend>} The backend, also `this.backend`.
   * @throws {Error} After Initialize, or when a backend is already held.
   */
  async AcquireBackend({ shaderModel = "depth", ...options } = {})
  {
    if (this._previousServices || this._initialization) throw new Error("AcquireBackend runs before Initialize.");
    if (this.backend) throw new Error("This library already holds a backend.");
    if (this._acquisition) throw new Error("Backend acquisition is already in progress.");
    this._acquisition = Promise.resolve().then(async () =>
    {
      const prepared = await this._PrepareBackend({ ...options, shaderModel });
      this.backend = prepared.backend;
      this._backend = prepared.backend.name;
      this._configuration = prepared.configuration;
      this._backendDecision = prepared.report;
      return this.backend;
    });
    try { return await this._acquisition; }
    finally { this._acquisition = null; }
  }

  /** A pre-initialization acquisition that Initialize and Shutdown must join. */
  _acquisition = null;

  /** Disposable-probe evidence for this library session, cleared by Shutdown. */
  _backendProbeCache = new Map();

  /**
   * Prepares selection and a handler's configuration patch without publishing it.
   * Initialize uses the same selector before realizing the selected backend.
   * @param {object} options Canvas presence and optional per-backend probe.
   * @returns {Promise<object>} Decision and staged configuration; no acquired renderer.
   */
  _SelectBackend(options = {})
  {
    return SelectBackend({ ...options, configuration: this._configuration, cache: this._backendProbeCache });
  }

  /** Detached selection/realization report, or null before preparation. */
  _backendDecision = null;

  /** Releases only this library's texture LOAD evidence, without changing cache policy. */
  _releaseLoadCompression = null;

  /** Returns evidence and the realization result without exposing owned GPU resources. */
  GetBackendDecision()
  {
    return this._backendDecision === null ? null : structuredClone(this._backendDecision);
  }

  /**
   * Selects and realizes unpublished startup state without entering public mutation methods.
   * @adapted The browser composition root replaces the native client's platform/device startup.
   */
  async _PrepareBackend({ canvas = null, alphaMode = "opaque", shaderModel = "depth", preference } = {})
  {
    // Compatibility input for existing AcquireBackend/Tny callers; configuration
    // is canonical and cannot silently conflict with a second requested order.
    if (preference !== undefined && Object.keys(this._configuration.backends).length)
      throw new TypeError("Use backends configuration instead of combining it with preference.");
    const configuration = CopyConfiguration(this._configuration);
    if (preference !== undefined) configuration.backends = { given: preference, request: preference[0] ?? null };
    const prepared = await SelectBackend({ configuration, canvas, alphaMode, cache: this._backendProbeCache });
    const settings = TriSettingsRegistrar.getSettings();
    for (const [name, value] of Object.entries(prepared.configuration.settings))
    {
      const entry = settings.FindSetting(name);
      if (!entry) throw new RangeError(`Setting '${name}' is not registered`);
      if (typeof value !== entry.valueType) throw new TypeError(`Setting '${name}' requires ${entry.valueType}`);
    }
    const { CjsBrowserBackend } = await import("./platform/CjsBrowserBackend.js");
    const backend = await CjsBrowserBackend.create({ canvas, alphaMode, report: prepared.report });
    try
    {
      const defaults = backend.GetEffectConfiguration(shaderModel);
      const effects = { ...defaults, ...prepared.configuration.effects };
      if (backend.name !== Backend.GPU_FREE && effects.target !== defaults.target)
        throw new Error("Effect target does not match the selected backend.");
      prepared.configuration.effects = effects;
      prepared.report.realized = { backend: backend.name };
      if (backend.name === Backend.WEBGPU)
      {
        const device = backend.webgpu.GetDevice();
        prepared.report.realized.enabledFeatures = [...device.features].sort();
        prepared.report.realized.limits = snapshotWebIdl(device.limits);
        device.lost.then(() =>
        {
          prepared.report.committed = false;
          if (this.backend === backend)
          {
            this._backendProbeCache.clear();
            this._backendDecision.committed = false;
            if (this._releaseLoadCompression !== null)
            {
              this._releaseLoadCompression();
              this._releaseLoadCompression = null;
            }
          }
        });
      }
      prepared.report.committed = true;
      return { ...prepared, backend };
    }
    catch (error)
    {
      backend.Destroy();
      throw error;
    }
  }

  /**
   * Releases the owned backend and its texture LOAD evidence.
   * @adapted Browser startup owns device evidence separately from retained resource preferences.
   */
  _ReleaseBackend()
  {
    if (this._releaseLoadCompression !== null)
    {
      this._releaseLoadCompression();
      this._releaseLoadCompression = null;
    }
    if (!this.backend) return;
    const backend = this.backend;
    this.backend = null;
    this._backend = null;
    backend.Destroy();
  }

  /** Whether AttachTrinity started Trinity, so Shutdown stops it. */
  _startedTrinity = false;

  /** The acquired or explicitly attached backend; null before selection. */
  _backend = null;

  /** The audio manager AttachAudio received, or null. */
  _audio = null;

  /** The last failure enabling attached audio, until `audioEnabled` goes off; null when none. */
  _audioFailure = null;

  /** Gesture listeners installed by AttachAudio, removed by DetachAudio. */
  _audioGesture = null;

  /** Runs the settings policy on each Blue tick, registered at Initialize. */
  _settingsTicker = new CjsLibrarySettingsTicker(this);

  /** The OS the settings ticker is registered on, until Shutdown. */
  _settingsTickOs = null;

  /**
   * Whether a registered setting is available, and why not. The UI asks this
   * when it draws a setting: an unavailable one shows disabled with its reason.
   * Ours, with no Carbon counterpart. A value written while a setting is
   * unavailable is still stored; it only has no effect (or, for a forced
   * setting, the fixed value is what the engine receives).
   *
   * @param {string} name The setting's name.
   * @returns {{available: boolean, reason: string|null}} The availability.
   * @throws {RangeError} When the setting is not registered (CjsSettings.GetSettingInfo).
   */
  GetSettingAvailability(name)
  {
    const unavailable = reason => ({ available: false, reason });
    const forced = FORCED_SETTINGS.get(name);
    if (forced) return unavailable(forced.reason);
    if (name === "audioEnabled")
    {
      if (!HasWebAudio()) return unavailable("Web Audio is not supported in this browser");
      if (!this._audio) return unavailable("No audio engine is attached");
      return { available: true, reason: null };
    }
    const { backend } = TriSettingsRegistrar.getSettings().GetSettingInfo(name);
    if (this._backend && backend !== null && backend !== this._backend) return unavailable(`${BACKEND_CATEGORIES[backend]} only`);

    return { available: true, reason: null };
  }

  /**
   * Attaches the application's audio manager (a CjsAudioMan; core does not
   * import the audio layer, so it is not type-checked). `audioEnabled` becomes available in a browser
   * with Web Audio. While it is on, the manager is enabled at the first user
   * gesture once it has a library installed; when it goes off, it is disabled.
   * The library itself is the application's to supply. Ours, as AttachTrinity is.
   *
   * @param {object} manager The audio manager.
   * @returns {object} The manager.
   */
  AttachAudio(manager)
  {
    if (!manager) throw new TypeError("AttachAudio requires an audio manager");
    if (this._audio && this._audio !== manager) this.DetachAudio();
    this._audio = manager;
    this._audioFailure = null;
    const target = globalThis.addEventListener ? globalThis : null;
    if (target && !this._audioGesture)
    {
      // An AudioContext may start inside a gesture handler on every browser.
      const handler = () => this._ApplySettingsPolicy(true);
      for (const type of [ "pointerdown", "keydown" ]) target.addEventListener(type, handler, true);
      this._audioGesture = { target, handler };
    }
    this._ApplySettingsPolicy(false);
    return manager;
  }

  /** Disables and releases the attached audio manager; `audioEnabled` becomes unavailable. */
  DetachAudio()
  {
    if (this._audioGesture)
    {
      const { target, handler } = this._audioGesture;
      for (const type of [ "pointerdown", "keydown" ]) target.removeEventListener(type, handler, true);
      this._audioGesture = null;
    }
    if (this._audio && AudioIsEnabled(this._audio)) this._audio.Disable();
    this._audio = null;
    this._audioFailure = null;
  }

  /** The attached audio manager's state for display: attached, enabled, and the last enable failure. */
  GetAudioState()
  {
    return { attached: this._audio !== null, enabled: this._audio ? AudioIsEnabled(this._audio) : false,
      failure: this._audioFailure ? String(this._audioFailure.message ?? this._audioFailure) : null };
  }

  /**
   * Holds forced settings at their fixed values and starts or stops attached
   * audio to follow `audioEnabled`. Runs on each Blue tick and inside a user
   * gesture; `gesture` says which. Outside a gesture, audio starts only once the
   * page has had one (`navigator.userActivation.hasBeenActive`).
   *
   * @param {boolean} gesture Whether this runs inside a user gesture handler.
   */
  _ApplySettingsPolicy(gesture)
  {
    const settings = TriSettingsRegistrar.getSettings();
    for (const [ name, { value } ] of FORCED_SETTINGS)
      if (settings.FindSetting(name) && settings.GetValue(name) !== value) settings.SetValue(name, value);

    const audio = this._audio;
    if (!audio) return;
    const wanted = CjsLibrary.audioEnabled === true && this.GetSettingAvailability("audioEnabled").available;
    const enabled = AudioIsEnabled(audio);
    if (!wanted)
    {
      this._audioFailure = null;
      if (enabled) audio.Disable();
      return;
    }
    if (enabled || this._audioFailure || !audio.library) return;
    if (!gesture && globalThis.navigator?.userActivation?.hasBeenActive !== true) return;
    try
    {
      if (!audio.Enable()) this._audioFailure = new Error("Audio could not start (no audio device)");
    }
    catch (error)
    {
      this._audioFailure = error;
    }
  }

  /**
   * Whether a class is registered under a name. A thin door over Blue's class registry.
   *
   * @param {string} name Class name.
   * @returns {boolean} Whether it is registered.
   */
  HasClass(name)
  {
    return BeClasses.GetClassRegistration(name) !== null;
  }

  /**
   * The class registered under a name, or null. A thin door over `BlueClasses.GetClassRegistration`.
   *
   * @param {string} name Class name.
   * @returns {Function|null} The class.
   */
  GetClass(name)
  {
    const registration = BeClasses.GetClassRegistration(name);
    return registration === null ? null : registration.type;
  }

  /**
   * Registers a class under a name, replacing the one registered there, so everything Blue creates by that name
   * (`CreateInstance`) is the new class. A thin door over `BlueClasses.UnregisterClasses` and `RegisterClasses`.
   *
   * @param {string} name Class name.
   * @param {Function} type The class.
   * @returns {void}
   */
  SetClass(name, type)
  {
    BeClasses.UnregisterClasses([ { name } ]);
    BeClasses.RegisterClasses([ { name, type } ]);
  }

  /** Creates the 2D overlay canvas over a 3D canvas; it draws on Blue ticks. */
  CreateOverlay2D(options)
  {
    return new CjsOverlay2D(options);
  }
  /** In-flight initialization; concurrent calls share the first configuration. */
  _initialization = null;

  /** Exact prior service references and activation state, retained until shutdown. */
  _previousServices = null;

  /**
   * Claims the single application root and installs Blue's named providers.
   * A default SOF is constructed here, never by the global holder.
   * The default SOF reads its catalog lazily through the installed resource manager;
   * a supplied SOF retains its caller's configuration.
   * Repeated initialization returns this root until Shutdown; the first call
   * chooses its providers. All provider validation precedes publication.
   *
   * @implemented
   * @param {object} [options={}] Borrowed named providers plus canvas, alphaMode and shaderModel.
   * A missing canvas selects GPU_FREE without probing; Trinity attachment remains explicit.
   * @adapted Browser selection and device realization precede Blue service publication.
   * @returns {Promise<CjsLibrary>} The initialized root.
   */
  async Initialize(options = {})
  {
    if (this._acquisition) await this._acquisition;
    if (this._initialization) return this._initialization;
    if (this._previousServices) return this;
    if (!options || typeof options !== "object" || Array.isArray(options))
      throw new TypeError("Library initialization requires named providers.");
    if (activeLibrary && activeLibrary !== this)
      throw new Error("A CjsLibrary is already active.");
    activeLibrary = this;
    // Publish the in-flight operation before provider hooks can reenter startup.
    this._initialization = Promise.resolve().then(async () =>
    {
      const requested = this._configuration;
      let acquired = false;
      try
      {
        const { canvas = null, alphaMode = "opaque", shaderModel = "depth", preference, ...services } = options;
        // Register startup settings before validating the unpublished handler patch.
        await import("../character/avatar/CjsAvatarDollPublisher.js");
        if (!this.backend)
        {
          const prepared = await this._PrepareBackend({ canvas, alphaMode, shaderModel, preference });
          this.backend = prepared.backend;
          this._backend = prepared.backend.name;
          this._configuration = prepared.configuration;
          this._backendDecision = prepared.report;
          acquired = true;
        }
        else if (canvas !== null && this.backend.canvas !== canvas)
          throw new Error("Initialize cannot replace an already acquired backend canvas.");
        let createdSof = null;
        if (!Object.hasOwn(services, "sof"))
        {
          const { EveSOF } = await import("../sof/EveSOF.js");
          createdSof = services.sof = new EveSOF();
        }
        this._previousServices = installBlueServices(services);
        // The character factory registers its recipe format on the installed resMan; this root lists none.
        const { CjsAvatarFactory } = await import("../character/avatar/CjsAvatarFactory.js");
        CjsAvatarFactory.registerObjectBuilders(blue.resMan);
        const installedPolicy = installedResourcePolicies.get(blue.resMan) || null;
        if (this._configurationOwners?.resMan !== blue.resMan)
        {
          for (const section of ["resMan", "formats", "objectLoaders", "objectBuilders", "extensions", "resourceConstructors"])
            delete this._configured[section];
        }
        if (installedPolicy) Object.assign(this._configured, CopyConfiguration(installedPolicy));
        if (this._configurationOwners?.paths !== blue.paths) delete this._configured.paths;
        this._configurationOwners = { resMan: blue.resMan, paths: blue.paths, outputs: blue.outputs, settings: TriSettingsRegistrar.getSettings() };
        // Reattaching the same manager does not reboot its cache or consumers.
        const startup = installedPolicy
          ? LiveConfiguration(this._configuration, this._configurationOwners.settings)
          : this._configuration;
        // LOAD owners are class statics. Another completed application may have
        // configured them since this manager last ran. Restore this cache's
        // original policy, never its newly requested pending policy.
        if (installedPolicy) startup.settings = { ...startup.settings, ...installedPolicy.settings };
        this._ApplyConfiguration(startup);
        if (createdSof)
        {
          // The catalog's EveSOFData classes register on import; the SOF reads them, and the documents a
          // build inlines, through resMan itself.
          await import("../sof/index.js");
          await createdSof.Register({ paths: blue.paths, lazyData: true });
        }

        this._StartCallbackMan();
        blue.os.RegisterForTicks(this._settingsTicker, "CjsLibrarySettings");
        this._settingsTickOs = blue.os;
        this._ApplySettingsPolicy(false);
        if (!installedPolicy)
        {
          const installed = Object.fromEntries(
            Object.entries(this._configured).filter(([section]) => REBOOT_CONFIGURATION_SECTIONS.has(section))
          );
          const settings = this._configurationOwners.settings;
          installed.settings = Object.fromEntries(settings.GetNames()
            .filter(name => settings.GetSettingInfo(name).applies === SettingApplies.LOAD)
            .map(name => [name, settings.GetValue(name)]));
          installedResourcePolicies.set(blue.resMan, CopyConfiguration(installed));
        }
        const decision = this._backendDecision;
        const evidence = decision.candidates.find(entry => entry.name === decision.effective).evidence;
        if (decision.committed) this._releaseLoadCompression = TriTextureRes.configureLoadCompression(blue.resMan, {
          backend: decision.effective,
          features: decision.realized.enabledFeatures ?? [],
          formatProofs: evidence?.formatProofs ?? {}
        });
        if (decision.committed && decision.effective === Backend.WEBGL2)
        {
          const { canvas, _gl: gl } = this.backend;
          const release = this._releaseLoadCompression;
          const lost = () => {
            release();
            decision.committed = false;
            this._backendProbeCache.clear();
          };
          canvas.addEventListener("webglcontextlost", lost);
          this._releaseLoadCompression = () => {
            canvas.removeEventListener("webglcontextlost", lost);
            release();
          };
          if (gl.isContextLost()) lost();
        }
        return this;
      }
      catch (error)
      {
        if (activeLibrary === this) activeLibrary = null;
        this._configuration = requested;
        const failures = [error];
        if (this._callbackManTickOs)
        {
          try { this._callbackManTickOs.UnregisterForTicks(this._callbackManTicker, "BeCallbackMan"); }
          catch (cleanupError) { failures.push(cleanupError); }
          this._callbackManTickOs = null;
        }
        if (this._settingsTickOs)
        {
          try { this._settingsTickOs.UnregisterForTicks(this._settingsTicker, "CjsLibrarySettings"); }
          catch (cleanupError) { failures.push(cleanupError); }
          this._settingsTickOs = null;
        }
        if (acquired)
        {
          this._backendDecision.committed = false;
          try { this._ReleaseBackend(); }
          catch (cleanupError) { failures.push(cleanupError); }
        }
        if (this._previousServices)
        {
          const previous = this._previousServices;
          this._previousServices = null;
          try { installBlueServices(previous, previous.running); }
          catch (restoreError) { failures.push(restoreError); }
        }
        if (failures.length > 1) throw new AggregateError(failures, "Initialization and its cleanup failed.", { cause: error });
        throw error;
      }
    });
    try { return await this._initialization; }
    finally { this._initialization = null; }
  }

  /**
   * Restores the exact prior slots and tick activation without destroying borrowed
   * providers, then releases a backend AcquireBackend acquired.
   */
  async Shutdown()
  {
    if (this._acquisition) await this._acquisition;
    if (this._initialization) await this._initialization;
    this._backendProbeCache.clear();
    if (this._backendDecision) this._backendDecision.committed = false;
    if (!this._previousServices)
    {
      this._ReleaseBackend();
      return this;
    }
    if (this._startedTrinity)
    {
      // The font manager's tick first: trinity.Shutdown drops the reference.
      Tr2FontManager.shutdown();
      trinity.Shutdown();
      this._startedTrinity = false;
    }
    this._callbackManTickOs.UnregisterForTicks(this._callbackManTicker, "BeCallbackMan");
    this._callbackManTickOs = null;
    this._settingsTickOs?.UnregisterForTicks(this._settingsTicker, "CjsLibrarySettings");
    this._settingsTickOs = null;
    this.DetachAudio();
    this._backend = null;
    installBlueServices(this._previousServices, this._previousServices.running);
    this._previousServices = null;
    activeLibrary = null;
    // After Trinity stopped: the device no longer renders through it.
    this._ReleaseBackend();
    return this;
  }

  /** Ticks BeCallbackMan while it runs through Update; registered on the installed OS. */
  _callbackManTicker = new BlueCallbackManTicker(BeCallbackMan);

  /** The OS the ticker is registered on, until Shutdown. */
  _callbackManTickOs = null;

  /**
   * Configures and starts Blue's background callback manager, as Carbon's
   * startup does (ResourceLoading.cpp:85-91), and registers its ticker. Blue
   * decides between workers and Update mode; the ticker does nothing while
   * workers run.
   */
  _StartCallbackMan()
  {
    if (!callbackManStarted)
    {
      const { useWorkers, threadCount, workerModule } = this._configuration.callbackMan;
      if (workerModule !== undefined) BeCallbackMan.SetWorkerModule(workerModule);
      BeCallbackMan.SetThreadCount(threadCount);
      BeCallbackMan.Start(useWorkers);
      callbackManStarted = true;
    }
    this._configured.callbackMan = { ...this._configuration.callbackMan };
    this._callbackManTicker.mainThreadTimeSlice = this._configuration.callbackMan.mainThreadTimeSlice;
    blue.os.RegisterForTicks(this._callbackManTicker, "BeCallbackMan");
    this._callbackManTickOs = blue.os;
  }

  /**
   * Acquires a live DNA graph through SOF, or an object/resource through resMan.
   *
   * Application routing belongs to the composition root; Blue only holds the services.
   *
   * @adapted TEMPORARY: SOF emits values. Hydrate them here until the new type
   *   handlers replace CjsGraph.from, then direct SOF construction replaces the
   *   intermediate graph. Keep this bridge in one place; service values builds stay unchanged.
   * @param {string} value DNA or resource path.
   * @param {object} [options] Options forwarded to the selected service, except `awaitResources`.
   * @param {boolean} [options.awaitResources=false] Resolve only once every resource the result
   *   reaches has loaded or failed (`BlueResMan.Watch`, ccpwgl's `Tw2Library.Fetch(source, awaitResources)`).
   * @returns {Promise<object|null>} Constructed graph, loaded resource, or the SOF's null build result.
   */
  async Fetch(value, { awaitResources = false, ...options } = {})
  {
    const result = await this._Fetch(value, options);
    if (awaitResources && result) await blue.resMan.Watch(result);
    return result;
  }

  /** Routes one Fetch to the SOF or resMan. */
  async _Fetch(value, options)
  {
    if (typeof value === "string" && !/^[a-z][a-z0-9+.-]*:[/\\]/i.test(value)
      && value.split(":").length >= 3)
    {
      if (!blue.sof) throw new Error("SOF is not configured");
      // SOF output declares audio emitters (TriObserverLocal/AudEmitter); their
      // classes register on import, and hydration resolves them by name.
      await (sofAudioClasses ??= import("../audio/trinity/index.js"));
      const values = await blue.sof.BuildFromDNA(value, options);
      return values === null ? null : CjsGraph.from(null, values);
    }

    return blue.resMan.Fetch(value, options);
  }
}

/** Whether this realm has a Web Audio context constructor. */
function HasWebAudio()
{
  return typeof (globalThis.AudioContext ?? globalThis.webkitAudioContext) === "function";
}

/** Whether an attached audio manager's engine is enabled (CjsAudioMan: its system's manager). */
function AudioIsEnabled(audio)
{
  return audio.system?.manager?.enabled === true;
}

meta.define(CjsLibrary, {
  name: "CjsLibrary"
});


/** Keeps live owner settings; reader registrations and LOAD policy wait for reboot. */
function LiveConfiguration(configuration, settings)
{
  const result = Object.fromEntries(Object.entries(configuration)
    .filter(([section]) => !REBOOT_CONFIGURATION_SECTIONS.has(section)));
  if (result.settings)
    result.settings = Object.fromEntries(Object.entries(result.settings)
      .filter(([name]) => settings.GetSettingInfo(name).applies !== SettingApplies.LOAD));
  return result;
}
