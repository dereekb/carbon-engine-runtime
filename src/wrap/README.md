# Application wrappers (Tny)

A user interface talks only to these wrappers; they delegate to the native
owners and add no engine behaviour.

**Start.** `await new Tny().Initialize({ canvas, resources })`: the library
acquires WebGPU or WebGL2, Trinity attaches, a scene driver and `EveCamera`
are installed, and one frame loop pumps Blue. `Close()` undoes it.

**Environment.** `tny.LoadScene(path)` swaps the scene and carries the shown
objects across. `scene.SetPostProcess(nameOrPath | null)` sets the default post
process from a shipped environment template, or restores the authored one.
`scene.SetValues({ ballpark })` hands it the host's Destiny park, so the world
moves past the ego ball.

**Objects.** `TnySpaceObject`, `TnyMobile`, `TnyShip` and `TnyStationary`
mirror the native classes. `X.fetch({ dna | resPath | typeID [, skinID],
awaitResources, name, values })` acquires through `CjsLibrary.Fetch` and starts
the controllers; `scene.Fetch(options)` picks the most specific wrapper and
adds it. `AddObject`/`RemoveObject` use the scene's native list.

A `typeID`, with an optional `skinID`, resolves to its DNA through the client's
API service (`Tny.instance.GetApiService().FindByType`); without a service it
rejects. A `dna` is looked up with `FindByDna` when a service is registered. A
`resPath` is built as it is. `TnySpaceObject.resolve(options)` does this
resolution alone and returns `{ dna, resPath, record }`.

**Identity.** `identity` is filled once, at load: `typeID`, `typeName` and
`graphicID` from the service's record, `hull`, `faction` and `race` from the
SOF's parse of the DNA, and `dna` as built. Without a record, or when the DNA's
type is not known, the type stays at its unknown defaults. A ship's
`identity.skin` (`TnySkinIdentity`) is filled when the record names a skin: its
`skinID`, its `name`, and its `material`, the arguments of the DNA's material
clause (`material?` or `mesh?`). `fromWrapped(object, { name, dna, record,
values })` takes the same facts for an object built elsewhere.

**Saved values.** The `values` option is set through `SetValues` after
discovery and before the controllers start, so controller variables apply
immediately. `dna` and `identity` in it are ignored: they come from the load.
Only scalar members load for now. `GetValues` output carries the list members
(`externalParameters`, `controllerVariables`, and `slots` on mobiles), which cannot
be matched to the discovered items yet, so it cannot be loaded as is: a list
member throws a `TypeError`.

**Skin change.** `scene.ChangeSkin(ship, { typeID, skinID } | { dna },
onCompleted, onError)` replaces a ship in the scene with one built fresh from
the source; it returns nothing. The new ship loads in the scene, hidden, and
once its geometry is good it takes the old ship's controller variables, banner
paths (external parameters, by name), the scalar rows in
`TnyScene.skinChangeValues`, its name, and its mounted weapons. In space the
new ship shares the old one's motion and both play a copy of
`res:/fisfx/skinchange/skin_change.black` (`skin_change_skinned.black` for an
animated hull) until its longest curve has run; in a hangar bay the docker
dissolves the old ship and fades the new one in. Then the old ship is ended
and its wrapper destructed, the new ship is cloaked if the old one was, and
`onCompleted` receives the new wrapper, with its own identity. A failure
calls `onError` and ends the new ship; one before the transition leaves the
old ship as it was. A second change of a ship whose change is still running
is refused through `onError`.

**Camera.** `tny.controls` (`TnyCameraControls` over the driver's camera),
`tny.Focus(object, { animate, from })` and `tny.SetInteractive(on)`. The
camera follows a focused object. Wheel and keys need the canvas focusable
(`tabindex`).

**Values.** A wrapper declares what its object exposes. `GetTypeInfo()` has
Carbon's shape, made for this instance (class `TnyShip_<id>`, its Tny layers and
capabilities as interfaces, supported members with flags, ranges and
choices). `GetValues()` returns every saved member. Identity uses -1 IDs and
empty strings; object references can be null. Existing unsupported writes can
still set scalar nulls; ball detach sets speed back to 0. `SetValues(values)` pushes changes to
the native owners and calls `_onModified(name)`. `externalParameters` lists
the object's path external parameters, one item per name with its
`resFilePath`; an item's change sets every native parameter of that name,
and `_onModified` is not called for it. `controllerVariables` lists the
variables the object's public controllers declare (its own, its overlays' and
its container children's), one item per name with the first declaration's
`variableType` and `value`, leaving out the seven EveSpaceObject2 sets itself
(EveSpaceObject2.cpp:224-230); discovery sets nothing, and an item's change
calls the object's `SetControllerVariable`, without `_onModified`. Ships add speed (driving a
Destiny ball given with `SetBall`), `mass` and `agility` (applied to that
ball), `killCount` and booster members. Impact-animation rows are absent;
their replacement surface is pending.
`controllers` and `overlays` show what those owners expose.

**Hangars.** `TnyHangar.fetch({ dna, scene })` builds a hangar (`TnyHangar.defaults`
lists the known ones) and its bays: layout placements, a capital
`ship_placement`, or the origin. `SetShip(ship, { bay, entry })` hands the ship
to the content's docker (or `me_generic_hangar_vfx_01a`); `Undock`, `GetShip`,
`GetBays`, `GetCameraPoint`, `controllers`. `TnyHangar.fetchInto(scene, { dna })`
builds the same hangar into a scene the caller already draws, leaving its
values alone. A ship built elsewhere enters with
`SetShip(TnyShip.fromWrapped(ship, { dna }), { entry: "docked" })`. `Destruct()`
takes out only what the hangar added (its object, effects and the ships it
brought in) and gives each seated ship its own curves back.

**Weapons.** `slots` lists `TnySlot`s from the hull's weapon locators; writing
a slot's `resPath` mounts or unmounts, and `SetTarget`, `Fire`, `Idle`,
`Reload` and `Deactivate` act.

**Settings.** `tny.GetSettings()`, `GetSetting(name)`, `SetSetting(name, value)`
with the library's availability.
