# Core configuration

Status: Stable  
Scope: `@carbonenginejs/runtime/core`  
Audience: Runtime integrators  
Summary: Compose existing resource registrations and settings through CjsLibrary.

There is one library, the exported `cjs`; a second `CjsLibrary` throws. It holds each
domain's root: `cjs.blue` (the global `blue`), `cjs.trinity` (the global `trinity`),
`cjs.backend` (`CjsLibraryBackend`), `cjs.sof` (`CjsLibrarySOF`, the SOF's door),
`cjs.audio` (`CjsAudioMan`) and `cjs.character` (`CjsAvatarFactory`). Importing it and constructing it start nothing. A host decides
the options it passes to `cjs.Initialize`, when it calls it, and when it calls
`cjs.Tick()` from its own frame loop.

`DefaultConfiguration` is explicit JavaScript data containing classes and reader
functions. Keep the defaults as one literal object with every entry written out,
not generated maps, spreads or registration helper calls. `Initialize({ settings, paths, backends, ... })` takes configuration sections directly
beside `canvas`, `alphaMode`, `shaderModel` and `preference`. `AcquireBackend` accepts
the same flat options. Each supplied section's entries overlay the defaults' (no deep
merge), are validated, and are not retained as a configuration copy. It picks and realizes the backend
(`cjs.backend`, whose decision handler may patch the configuration), writes the
settings into `blue.settings` (forced values held), runs the registrations on
Blue's owners, commits the effect and texture-load policies, starts Blue, starts
Trinity on the backend's device, then the SOF, audio and character roots. After it,
settings change through `cjs.blue.settings` and file systems through
`cjs.blue.paths`; there is no configuration readback. `Shutdown` ends Trinity, the
backend and the audio; Blue's services stay alive.

`fileSources` is a flat startup section, for example:

```js
await cjs.Initialize({ fileSources: { res: [
  { root: "https://files.example/overrides/" },
  { root: "https://files.example/stored/", indices: ["https://indices.example/resfileindex.txt"] }
] } });
```

Each entry registers one filesystem, in array order. Roots and index locations
are complete HTTP(S) URLs. A source without `indices` reads by logical path and
reports no files through `FileExists`. An indexed source reads each index in
order, with later entries replacing earlier entries for the same path, and reads
bytes at its root plus the stored name. Published index paths remain `res:/`;
the filesystem maps a configured protocol to that vocabulary. Index loading
finishes before Blue and the domain roots start. `AcquireBackend` validates the
same option but does not load indices or register filesystems.

The host supplies already-composed indices. Library does not rebuild overlays,
resource groups or appfileindex, and `fileSources` has no byte-storage option.
Existing host filesystems and their storage setup stay on `blue.paths`.
Startup failure propagates without rolling back earlier registrations.

The library's SOF door reads its catalogue lazily by default: its start reads
generic.black, and each DNA fetches only the records it needs, through resMan.
`Fetch` routes DNA to `cjs.sof` and everything else to resMan; `awaitResources`
waits through resMan's `Watch`. A host must pump Blue while awaiting resources;
Fetch does not create another loop.

Supported entry shapes are the existing owner inputs: `formats` classes or
`{ Format, defaults }`, `resourceTypes` classes or `{ Constructor, ...options }`,
`extensions` classes or `{ Handler, Format, defaults, ...options }`, function-valued
`objectLoaders`/`objectBuilders`, and `resourceConstructors` classes (constructed
with the chosen manager) or prepared instances. `imageHandlers` contains codec
classes; `paths` contains prepared filesystem instances; `resMan` contains
existing Register options; `settings` contains named Trinity values; `backends`
contains per-backend request objects. `effects` names the effect tree shipped
containers come from (`source`), the backend they are prepared for (`target`),
the translator between them, the `shaderModel` and the `permutations` mode; it
is applied once at startup through `Tr2EffectRes.CommitBackend` and
`SetEffectPathDefaults`, and changing it needs a new page, because a resource
holds one container per path. `callbackModules` maps callback names to the
module URLs `BeCallbackMan` imports them from (by default the BC encoder's and
the image decoder's), registered before it starts. `callbackMan` sets how
`BeCallbackMan` starts: `useWorkers`, `threadCount` and `workerModule` (a
bundled worker entry in place of the default) apply once per page, when it
first starts; `mainThreadTimeSlice` (seconds per tick when it runs without
workers) applies at each `Initialize`. No
provider factory or lifecycle is added.

Validation happens before anything is applied. Owners can still fail, including
after mutation: the original error propagates and nothing is rolled back.

An existing extension route captures its loader; existing resource handles keep
their captured route. Provider instances, including plain source/loader objects,
remain exact borrowed references.
