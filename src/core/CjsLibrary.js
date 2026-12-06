import { blue } from "../blue/index.js";
import { BeClasses } from "../blue/exposure/classes/registry.js";
import { meta, SettingCategory } from "#schema";
import { CjsOverlay2D } from "./overlay/CjsOverlay2D.js";

import { CopyConfiguration, ValidateConfiguration } from "./configurationValues.js";
import { snapshotWebIdl } from "./platform/browserHelpers.js";
import { Backend } from "../global/blueexposure/meta.js";
import { CjsLibraryBackend } from "./CjsLibraryBackend.js";
import { DefaultConfiguration } from "./configuration.js";
import { ImageIO } from "../resource/imageio/ImageIO.js";
import { TriSettingsRegistrar } from "../trinity/core/TriSettingsRegistrar.js";
import { TriTextureRes } from "../trinity/resources/texture/TriTextureRes.js";
import { Tr2EffectRes } from "../trinity/shader/Tr2EffectRes.js";
import { trinity, TriDevice, CjsTriDeviceResources, Tr2FontManager, Tr2Renderer, Tr2RenderContext_GetMainThreadRenderContext } from "../trinity/index.js";
import { SetEffectPathDefaults } from "#utils/effectPath";
import { CjsLibrarySettingsTicker } from "./CjsLibrarySettingsTicker.js";
import { FORCED_SETTINGS } from "./data/forcedSettings.js";

let activeLibrary = null;

/** The device backends, as AttachTrinity's `backend` and a setting's `backend` name them, with their labels. */
const BACKEND_CATEGORIES = Object.freeze({ webgpu: "WebGPU", webgl2: "WebGL2", stub: "GPU-free" });


/** Reader/factory policy is installed at startup; changing it requires reboot. */
const REBOOT_CONFIGURATION_SECTIONS = new Set([
  "formats", "objectLoaders", "objectBuilders", "extensions",
  "resourceConstructors", "imageHandlers", "callbackMan", "effects"
]);


/**
 * Application composition root: selects and realizes a backend before applying
 * startup configuration to Blue's existing owners. Construction is inert.
 * Blue initializes its children after policy and registrations are ready.
 * Trinity attachment, playback and the host loop remain explicit.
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
   * Published only after the awaited Blue children finish initialization.
   *
   * @implemented
   * @returns {CjsLibrary|null} The shared, initialized library.
   */
  static get instance()
  {
    return activeLibrary;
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
   * supplied live entries to their existing owners. Settings apply immediately through CjsSettings,
   * which holds unregistered names. Reader and factory policies
   * are recorded for reboot, without invalidating or reloading cached resources.
   * Global append-only registrations
   * cannot be replaced or reset through this API. A failure is rethrown unchanged;
   * prior successful calls remain recorded and are not rolled back.
   * @adapted Settings validation and preregistration holding belong to their value owner.
   */
  SetConfiguration(configuration)
  {
    ValidateConfiguration(configuration);
    if (this._acquisition) throw new Error("Configuration cannot change during initialization or backend acquisition.");
    const patch = CopyConfiguration(configuration);
    const immediate = this._initialized
      ? LiveConfiguration(patch)
      : patch;
    if (this._initialized) this._ValidateConfigurationOwners(immediate);
    for (const [section, entries] of Object.entries(patch))
      this._configuration[section] = { ...this._configuration[section], ...entries };
    if (this._initialized) this._ApplyConfiguration(immediate);
    return this;
  }

  /**
   * Returns requested data and successful owner submissions, plus the last failure.
   * Reader/factory policy changes remain in requested, while configured retains
   * the policy installed at startup. Applying those changes requires reboot;
   * this API never purges or reloads resources implicitly.
   * Settings write immediately; LOAD/CREATE describe when owners read them. CREATE settings affect later
   * device creation. Backend decisions and realized support are read separately
   * through GetBackendDecision; changing requests does not recreate a live device. Shutdown does not undo global registry mutations.
   */
  GetConfiguration()
  {
    return { requested: CopyConfiguration(this._configuration), configured: CopyConfiguration(this._configured),
      initialized: this._initialized, owners: this._configurationOwners ? { ...this._configurationOwners } : null,
      failure: this._configurationFailure ? { ...this._configurationFailure } : null };
  }

  /**
   * Checks the remaining registration constraints before entries are applied.
   * @adapted Resource routes and append-only registrations retain their existing owner constraints.
   */
  _ValidateConfigurationOwners(configuration)
  {
    const { resMan } = this._configurationOwners;
    for (const [extension, loader] of Object.entries(configuration.objectLoaders || {}))
    {
      const route = resMan.GetExtensionRoute(extension);
      if (route?.loader && route.loader !== loader && !Object.hasOwn(configuration.extensions || {}, extension))
        throw new Error(`objectLoaders.${extension}: submit the corresponding extension route in the same patch; its loader is captured.`);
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
          else if (section === "callbackModules") blue.callbackMan.RegisterCallbackModule(key, value);
          // The device-resource lifecycle reads them on its next tick.
          else if (section === "deviceResources" && key === "idleRule") CjsTriDeviceResources.resourceIdleRule = value;
          else if (section === "deviceResources" && key === "sweepInterval") CjsTriDeviceResources.resourceSweepInterval = value;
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
   * name through the settings registry, which holds the value until the consumer imports
   * the publisher and registers its setting.
   *
   * @param {object} options Start-up options.
   * @param {object} options.renderContextAL The host's abstraction layer.
   * @param {"webgpu"|"webgl2"|"stub"|null} [options.backend] Which backend that layer is; settings
   *   categorised for the other one become unavailable. Null (a stub or tool) marks none.
   * @returns {TriDevice} The device, now `trinity.device`.
   * @throws {Error} When no abstraction layer is given, or Trinity is already initialized.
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
   * @adapted Browser backend preparation replaces native client device creation.
   * @param {object} options Canvas and alphaMode; legacy preference maps to given/request.
   * @param {string} [options.shaderModel="depth"] The shader model `/effect/` paths resolve to.
   * @returns {Promise<CjsBrowserBackend>} The backend, also `this.backend`.
   * @throws {Error} After Initialize, or when a backend is already held.
   */
  async AcquireBackend({ shaderModel = "depth", ...options } = {})
  {
    if (this._initialized) throw new Error("AcquireBackend runs before Initialize.");
    if (this.backend) throw new Error("This library already holds a backend.");
    if (this._acquisition) throw new Error("Backend acquisition is already in progress.");
    this._acquisition = Promise.resolve().then(async () =>
    {
      const prepared = await this._PrepareBackend({ ...options, shaderModel });
      this.backend = prepared.backend;
      this._backend = prepared.backend.name;
      this._configuration = prepared.configuration;
      return this.backend;
    });
    try { return await this._acquisition; }
    finally { this._acquisition = null; }
  }

  /** A pre-initialization acquisition that Initialize and Shutdown must join. */
  _acquisition = null;

  /** Selection, diagnostic readback and session evidence have one owner. */
  _backendOwner = new CjsLibraryBackend();

  /**
   * Prepares selection and a handler's configuration patch without publishing it.
   * Initialize uses the same selector before realizing the selected backend.
   * @adapted Browser selection and its session evidence belong to the backend owner.
   * @param {object} options Canvas presence and optional per-backend probe.
   * @returns {Promise<object>} Decision and staged configuration; no acquired renderer.
   */
  _SelectBackend(options = {})
  {
    return this._backendOwner.Select({ ...options, configuration: this._configuration });
  }

  /** Releases only this library's texture LOAD evidence, without changing cache policy. */
  _releaseLoadCompression = null;

  /**
   * Returns evidence and the realization result without exposing owned GPU resources.
   * @adapted Browser decision readback is detached by the backend owner.
   */
  GetBackendDecision()
  {
    return this._backendOwner.GetDecision();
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
    const prepared = await this._backendOwner.Select({ configuration, canvas, alphaMode });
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
            this._backendOwner.Invalidate();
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

  /** Whether this library's awaited Blue startup completed. */
  _initialized = false;

  /**
   * Configures the existing owners, then awaits Blue's child initialization.
   * A missing SOF is created with the existing lazy catalog configuration;
   * supplied domain services retain their caller configuration.
   * @adapted Browser policy and registrations precede Carbon-shaped Blue startup.
   * @param {object} [options={}] Backend options and optional sof, characterLibrary and audio.
   * @returns {Promise<CjsLibrary>} This library after all selected children initialize.
   */
  async Initialize({ sof, characterLibrary = null, audio, ...options } = {})
  {
    if (this._acquisition) await this._acquisition;
    if (!this.backend) await this.AcquireBackend(options);
    else if (options.canvas != null && this.backend.canvas !== options.canvas)
      throw new Error("Initialize cannot replace an already acquired backend canvas.");

    if (sof === undefined) sof = await this._CreateSof();
    await this._RegisterOwners();
    this._ConfigureCallbackMan();
    this._ConfigureTextureLoads();
    await blue.Initialize({ sof, characterLibrary, audio });

    blue.os.RegisterForTicks(this._settingsTicker, "CjsLibrarySettings");
    this._settingsTickOs = blue.os;
    this._ApplySettingsPolicy(false);
    this._initialized = true;
    activeLibrary = this;
    return this;
  }

  /**
   * Creates the Library's default SOF with its existing lazy catalog policy.
   * @adapted Domain classes register here; Blue receives the configured service.
   * @returns {Promise<object>} The configured SOF, not yet initialized.
   */
  async _CreateSof()
  {
    const { EveSOF } = await import("../sof/index.js");
    const sof = new EveSOF();
    await sof.Register({ lazyData: true });
    return sof;
  }

  /**
   * Applies application registrations and values to Blue's existing owners.
   * @adapted The JavaScript application selects resource formats before Blue starts loading.
   * @returns {Promise<void>}
   */
  async _RegisterOwners()
  {
    const { CjsAvatarFactory } = await import("../character/avatar/CjsAvatarFactory.js");
    CjsAvatarFactory.registerObjectBuilders(blue.resMan);
    blue.settings = TriSettingsRegistrar.getSettings();
    this._configurationOwners = { resMan: blue.resMan, paths: blue.paths, outputs: blue.outputs, settings: blue.settings };
    this._ApplyConfiguration(this._configuration);
  }

  /**
   * Passes callback configuration to its settings owner before Blue starts it.
   * @adapted Browser worker configuration replaces native startup arguments.
   * @returns {void}
   */
  _ConfigureCallbackMan()
  {
    const { useWorkers, threadCount, mainThreadTimeSlice, workerModule } = this._configuration.callbackMan;
    blue.settings.SetValue("callbackManUseWorkers", useWorkers);
    blue.settings.SetValue("callbackManThreadCount", threadCount);
    blue.settings.SetValue("callbackManMainThreadTimeSlice", mainThreadTimeSlice);
    if (workerModule !== undefined) blue.callbackMan.SetWorkerModule(workerModule);
    this._configured.callbackMan = { ...this._configuration.callbackMan };
  }

  /**
   * Installs the selected device's existing texture policy before any child loads.
   * @adapted Browser texture-load evidence remains scoped to the acquired device.
   * @returns {void}
   */
  _ConfigureTextureLoads()
  {
    const decision = this._backendOwner.GetDecision();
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
      const lost = () =>
      {
        release();
        this._backendOwner.Invalidate();
      };
      canvas.addEventListener("webglcontextlost", lost);
      this._releaseLoadCompression = () =>
      {
        canvas.removeEventListener("webglcontextlost", lost);
        release();
      };
      if (gl.isContextLost()) lost();
    }
  }

  /**
   * Releases this library's attachments and backend; Blue services remain alive.
   * @adapted Application cleanup delegates font/device shutdown to Trinity and leaves process-wide Blue owners alive.
   * @returns {Promise<CjsLibrary>} This library after application cleanup.
   */
  async Shutdown()
  {
    if (this._acquisition) await this._acquisition;
    this._backendOwner.Invalidate();
    if (this._startedTrinity)
    {
      trinity.Shutdown();
      this._startedTrinity = false;
    }
    this._settingsTickOs?.UnregisterForTicks(this._settingsTicker, "CjsLibrarySettings");
    this._settingsTickOs = null;
    this.DetachAudio();
    this._initialized = false;
    if (activeLibrary === this) activeLibrary = null;
    this._ReleaseBackend();
    return this;
  }

  /**
   * One frame: Blue's tick.
   * @returns {void}
   */
  Tick()
  {
    blue.Tick();
  }

  /**
   * Delegates acquisition and resource readiness to Blue.
   *
   * @param {string} value DNA or resource path.
   * @param {object} [options] Options forwarded to the selected service, except `awaitResources`.
   * @param {boolean} [options.awaitResources=false] Resolve only once every resource the result
   *   reaches has loaded or failed (`BlueResMan.Watch`, ccpwgl's `Tw2Library.Fetch(source, awaitResources)`).
   * @returns {Promise<object|null>} Constructed graph, loaded resource, or the SOF's null build result.
   */
  async Fetch(value, options)
  {
    return blue.Fetch(value, options);
  }
}

/** Whether this realm has a Web Audio context constructor. */
function HasWebAudio()
{
  return typeof (globalThis.AudioContext ?? globalThis.webkitAudioContext) === "function";
}

/**
 * Whether an attached audio manager's engine is enabled (CjsAudioMan: its system's manager). A CjsAudioMan has no
 * system until a library is installed.
 */
function AudioIsEnabled(audio)
{
  return audio.system?.manager.enabled === true;
}

meta.define(CjsLibrary, {
  name: "CjsLibrary"
});


/** Keeps settings live while reader and factory registrations wait for reboot. */
function LiveConfiguration(configuration)
{
  return Object.fromEntries(Object.entries(configuration)
    .filter(([section]) => !REBOOT_CONFIGURATION_SECTIONS.has(section)));
}
